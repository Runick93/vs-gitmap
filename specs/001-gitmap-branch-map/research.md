# Research: GitMap para VS Code

**Feature**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Date**: 2026-12-01

Cada decisión sigue el formato Decisión / Justificación / Alternativas. Las afirmaciones que dependen de comportamientos de VS Code o de `git` que no se pudieron comprobar al escribir el plan se marcan **[a validar]** y se cubren con una verificación en [quickstart.md](quickstart.md). No quedan marcadores `NEEDS CLARIFICATION` sin resolver: los vacíos de la spec que el plan debía cerrar están en R16 con su valor por defecto.

## R1. División de procesos e hilos

- **Decisión**: tres destinos de compilación: `extension` (Node, *extension host*), `worker` (`worker_threads` de Node, lanzado por la extensión) y `webview` (navegador). El worker lanza `git`, parsea su salida en flujo y calcula el layout; la extensión solo orquesta, y el webview solo dibuja.
- **Justificación**: el *extension host* es un proceso compartido por todas las extensiones; un cálculo largo allí degrada a las demás (Principio IV). `git` ya corre en un proceso aparte, pero parsear y ordenar cientos de miles de commits no debe hacerlo el hilo principal.
- **Alternativas**: calcular en el hilo principal de la extensión (más simple; se rechaza por el riesgo con repositorios grandes); calcular en el webview (bloquearía el dibujo y obligaría a enviar los datos crudos).

## R2. Ejecución de `git` y endurecimiento

- **Decisión**: un único módulo `src/git/runner.ts` ejecuta `git` con `child_process.spawn` (sin shell), `cwd` en el repositorio, y rechaza cualquier subcomando fuera de la lista de [git-commands.md](contracts/git-commands.md). Prefijo de cada invocación: `--no-pager --no-optional-locks -c core.fsmonitor=false -c core.quotepath=off -c log.showSignature=false -c gc.auto=0 -c maintenance.auto=false -c color.ui=never`. Entorno: `GIT_OPTIONAL_LOCKS=0`, `GIT_TERMINAL_PROMPT=0`, `GIT_PAGER=cat` y sin `GIT_EXTERNAL_DIFF`. Los diffs usan `--no-ext-diff --no-textconv`. El contenido se lee con `git cat-file blob <oid>` (no aplica filtros ni `textconv`).
- **Ubicación de `git`**: `gitmap.gitPath`, luego `git.path` de la extensión Git integrada (lista de rutas), luego `git` en el `PATH`.
- **Versión mínima**: `git --version` al abrir un mapa; menor que 2.30 se muestra "Sin datos" con la versión requerida y la instalada (spec FR-006). `reftable` se admite si el `git` instalado lo soporta (2.45 o superior); en una versión anterior `git` falla con un error de extensión de repositorio desconocida, que se traduce a "Sin datos" con la explicación del formato. **[a validar]**: el mensaje exacto de error de `git` para `extensions.refStorage` desconocida en 2.30 a 2.44.
- **Propiedad del directorio (*dubious ownership*)**: no se toca `safe.directory` (equivaldría a escribir configuración global); el error se muestra como "Sin datos" con la explicación.
- **Justificación**: cubre los Principios I y III y el RF-12 con una frontera única y comprobable (lint más prueba unitaria de la lista).
- **Alternativas**: biblioteca Git en JavaScript (se rechaza: dependencia de ejecución, menos rendimiento y menos fidelidad con `reftable`, worktrees y submódulos); usar la API de la extensión Git integrada para leer (se rechaza: cubre poco del historial completo, depende de otra extensión y su ejecución de `git` no está bajo nuestro control de endurecimiento).

## R3. Lectura del historial en flujo

- **Decisión**: `git log --topo-order -z --branches HEAD --format=%H%x1f%P%x1f%ct%x1f%s`. Cada registro se separa con NUL y cada campo con `0x1f`. Se lee `stdout` en bloques y se parsea de forma incremental en el worker. Las referencias salen de `git for-each-ref refs/heads refs/tags --format=%(refname)%00%(objectname)%00%(*objectname)` (el tercer campo resuelve tags anotados) y `HEAD` de `git rev-parse HEAD` y `git symbolic-ref -q HEAD`. Para una rama sin commits (repositorio nuevo) `git` devuelve error o salida vacía, y se muestra "Sin datos".
- **Detalle bajo demanda**: al seleccionar un commit se ejecuta `git show -s --no-show-signature --format=%H%x1f%an%x1f%ae%x1f%ct%x1f%P%x1f%B` (`%P` para mostrar el hash corto de cada padre, esté o no en el mapa), y se extraen los coautores con un patrón sobre las líneas `Co-authored-by:` del cuerpo (spec FR-026). La franja muestra de inmediato lo que el mapa ya conoce (hash, título, padres, ramas, tags) y completa el resto al terminar de leer.
- **Justificación**: con `--topo-order` los padres van siempre después de los hijos y el orden es estable, lo que simplifica el layout. Leer el cuerpo y el autor solo a demanda mantiene el mensaje al webview pequeño.
- **Alternativas**: `git rev-list` más `cat-file --batch` (más llamadas); `--date-order` (no garantiza padres antes de hijos entre ramas con fechas desordenadas; la spec exige orden topológico).

## R4. Algoritmo de carriles y colores (spec FR-015)

- **Decisión**: el layout se calcula en tres pasos, en `src/graph`:
  1. **Líneas**: se asigna cada commit a una línea (tramo de primer padre) recorriendo las ramas en orden de prioridad: `main` (o `master`), luego `develop` y luego las demás en orden alfabético; si no existe ninguna de las tres, encabeza la rama prioritaria (la de `HEAD` o, con `HEAD` suelto, la de la punta más reciente). Un commit alcanzable desde varias ramas queda en la de mayor prioridad. Los tramos que un merge de `develop` identifica como suyos (título `Merge pull request #N from .../develop`, `Merge branch 'develop'...` o `Merge remote-tracking branch '.../develop'...`, segundo padre, siguiendo el primer padre hasta un commit ya asignado) toman la prioridad de `develop`; si dos se solapan, entra el más reciente. Los commits sin rama que los reclame forman líneas sin nombre.
  2. **Carriles**: tienen carril propio `main`, `master`, `develop`, la rama prioritaria cuando no es ninguna de ellas y el `HEAD` suelto. El resto de las líneas se reparte en filas compartidas con un algoritmo de intervalos (greedy por posición de inicio): una fila se reutiliza cuando los tramos no se solapan.
  3. **Coordenadas**: `x` es el rango del commit en el orden topológico (los antiguos a la izquierda), `y` es el carril. Cuando la punta de `develop` está en la línea de `main`, se agrega un nodo "fantasma" en el carril de `develop` con `ghostOf` apuntando al commit real, sin cambiar la cantidad de commits.
- **Color lógico**: se decide por el nombre: `main` y `master` azul, `develop` verde, `feature/` amarillo, `hotfix/` y `fix/` rojo, violetas y rosas distintos para las demás y el `HEAD` suelto, y gris para las líneas sin rama (ramas muertas). El color real sale de la paleta del tipo de tema (R5).
- **Justificación**: el layout es una función pura de (commits, referencias, `HEAD`), por lo que se prueba con Vitest sin VS Code y es determinista (los desempates son explícitos).
- **Alternativas**: asignar por fecha en lugar de por orden topológico (contradice FR-014); calcular carriles al vuelo en el webview (acopla el layout al dibujo y complica ocultar ramas sin mover nada).

## R5. Dibujo del mapa en el webview

- **Decisión**: un `canvas` 2D con `devicePixelRatio`, ciclo de dibujo por `requestAnimationFrame` con bandera de "sucio" (solo se redibuja al cambiar vista, selección, tema o ramas ocultas). El recorte por viewport busca por `x` con búsqueda binaria sobre el rango de commits y filtra por `y`; las aristas se dibujan si alguno de sus extremos o su tramo intersecta la vista. **Nivel de detalle**: los textos (hashes, notas, etiquetas) se omiten cuando su tamaño dibujado es menor que un umbral legible (valor inicial: 6 px); los nodos y aristas se dibujan siempre. La detección de clicks usa una grilla espacial con celdas del tamaño de un nodo. El anillo de selección gira con `requestAnimationFrame` solo mientras la selección está a la vista, el mapa es visible y no hay reducción de movimiento (`prefers-reduced-motion` o `workbench.reduceMotion`, que la extensión envía al webview).
- **Tema**: los colores de interfaz salen de las variables `--vscode-*`; las paletas de ramas tienen tres variantes (claro, oscuro, alto contraste) elegidas por la clase de `body` (`vscode-light`, `vscode-dark`, `vscode-high-contrast`, `vscode-high-contrast-light`), y se vuelven a leer cuando cambia esa clase (`MutationObserver`). El contraste de texto de 4,5:1 se valida con una prueba unitaria sobre las paletas.
- **Justificación**: Canvas 2D basta para 5.000 a decenas de miles de nodos con recorte, y evita dependencias. El umbral de texto es un supuesto del plan (R16).
- **Alternativas**: SVG o DOM (no escala a 5.000 nodos con zoom fluido); WebGL (complejidad sin necesidad para este volumen).

## R6. Transferencia de datos al webview

- **Decisión**: el worker devuelve el layout en forma columnar (arreglos paralelos: hash, posición `x`, carril, índice de línea, índices de padres, banderas) y la extensión lo envía con `webview.postMessage` en bloques de hasta 5.000 commits, con los mensajes `snapshot` y `snapshotEnd` de [webview-protocol.md](contracts/webview-protocol.md). El webview reconstruye arreglos tipados.
- **Justificación**: formato compacto, simple y suficiente para 5.000 commits. **[a validar]**: si SC-001 no se cumple con repositorios grandes, evaluar enviar `ArrayBuffer` (VS Code admite mensajes con buffers, a confirmar en 1.90) sin cambiar el contrato lógico.
- **Alternativas**: un solo mensaje JSON con objetos por commit (más pesado); compartir memoria (no hay mecanismo disponible entre el host y el webview).

## R7. Estado, sesión y persistencia

- **Decisión**: el estado de vista (zoom, paneo, commit seleccionado, ramas ocultas, texto de búsqueda y ruta del repositorio) se guarda con `vscode.setState` en el webview y se recibe de nuevo en `WebviewPanelSerializer.deserializeWebviewPanel`. Los paneles no usan `retainContextWhenHidden`: al ocultarse se destruye el contenido y al mostrarse se restaura desde el estado y los datos en caché de la extensión. La lista de repositorios agregados (`gitmap.addedRepos`) y el alto de la franja (`gitmap.stripHeight`) van en `globalState`.
- **Un entorno, una lista**: el `globalState` de una extensión de workspace vive en el equipo donde corre el *extension host*; por eso la lista es por entorno y compartida entre las ventanas del mismo entorno, como pide la spec (clarificaciones 1 y 5).
- **Restauración**: si al restaurar un mapa su carpeta ya no existe o dejó de contener `.git`, se muestra "Sin datos" sin afectar a los demás (spec FR-011). Las reglas para un mapa cuyo repositorio ya no está en la lista se resuelven en R16.
- **Justificación**: es el mecanismo estándar y no escribe en el repositorio. **[a validar]**: que `getState` conserve el estado al reiniciar VS Code con el panel serializado.
- **Alternativas**: `retainContextWhenHidden` (memoria alta con varios mapas); guardar en archivos de `.vscode` o del repositorio (prohibido por el Principio I).

## R8. Descubrimiento e identidad de repositorios

- **Decisión**: el descubrimiento junta (a) carpetas del workspace con `.git` (comprobado con `vscode.workspace.fs.stat`, solo lectura) y (b) los repositorios de la API de la extensión Git integrada (`vscode.git`, `getAPI(1)`), si está activa; ambas listas se unen y se eliminan duplicados. La validación de RF-04 acepta `.git` directorio o archivo. La clave de identidad (`path-key.ts`) es `fs.realpath.native` de la ruta, con barras finales eliminadas y en minúsculas en Windows y macOS.
- **Justificación**: cumple FR-004, FR-005 y FR-007 sin depender de la extensión Git integrada; si está desactivada, se omite sin error (CHK046 de `pre-plan.md`).
- **Riesgo**: dos directorios que difieren solo por mayúsculas en un volumen de macOS sensible a mayúsculas se tratarían como el mismo repositorio; es poco frecuente y se documenta como limitación.
- **Alternativas**: depender de `vscode.git` (rechazado: acopla el producto a otra extensión); usar `git rev-parse --show-toplevel` para la identidad (agrega un proceso por consulta).

## R9. Vigilancia de cambios

- **Decisión**: `vscode.workspace.createFileSystemWatcher(new RelativePattern(gitDirUri, '{HEAD,packed-refs,refs/**,reftable/**}'))`, más el directorio común y los `worktrees/*/HEAD` cuando el repositorio es un *worktree*; se ignora el ruido de `*.lock`, pero un `.lock` presente pospone la lectura hasta que desaparezca (con tope). Las notificaciones se agrupan con *debounce* de cola de 250 ms y un máximo de espera de 600 ms, para cumplir el objetivo de 1 s (SC-012). Los mapas ocultos se marcan como desactualizados y se releen al mostrarse. Si la extensión Git integrada está activa, su evento de cambio de estado sirve como señal adicional.
- **Justificación**: VS Code excluye por defecto `.git/objects` de su vigilancia y esta forma solo observa referencias. **[a validar]**: que los eventos de un `git commit` y de un `git checkout` lleguen en WSL y SSH; si no llegan, el respaldo es `fs.watch` sobre las mismas rutas.
- **Alternativas**: sondeo periódico (gasto constante); `fs.watch` recursivo (comportamiento distinto por plataforma).

## R10. Vista de cambios y diff nativo

- **Decisión**: la vista "Cambios del commit" es un `TreeView` alimentado por `git diff-tree -r -M -z --raw` (estado, oids y rutas) y `git diff-tree -r -M -z --numstat` (los binarios aparecen con `-` en ambas columnas y se descartan). Para un commit inicial se usa `--root`. Cada archivo abre `vscode.diff(left, right, "<archivo> (<hash corto>)", { preview: true, viewColumn: ViewColumn.Beside })` con URIs del esquema `gitmap-blob`, donde la ruta termina con el nombre real del archivo (para que VS Code detecte el lenguaje) y la consulta lleva el repositorio y el `oid`. El `TextDocumentContentProvider` lee el contenido con `git cat-file blob <oid>` y lo decodifica con `TextDecoder('utf-8')` no estricto; para archivos agregados o eliminados el lado vacío devuelve texto vacío. Las letras y colores `A`, `M`, `D`, `R` salen de un `FileDecorationProvider` con colores `gitDecoration.*` de VS Code. **[a validar]**: los identificadores exactos de color para renombrado y agregado en 1.90.
- **Merge**: el padre comparado se elige con un `QuickPick` desde el título de la vista; por defecto el primero; se muestra en la descripción de la vista.
- **Justificación**: el editor nativo aporta coloreado de sintaxis, modo lado a lado o en línea, resaltado dentro de la línea, tamaño de letra y navegación entre cambios (spec FR-027), y los documentos virtuales no se guardan en disco (CHK031).
- **Alternativas**: `vscode.changes` o el editor de varios archivos (no es una API pública documentada); visualizador propio (fuera de alcance por decisión del PRD).

## R11. Accesibilidad de un `canvas`

- **Decisión**: el `canvas` tiene `tabindex="0"` y un nombre accesible, y el manejo de teclado (flechas, `Enter`, `+`, `−`, `Ctrl+0`, `Ctrl+F`) vive en el webview. Una región `aria-live="polite"` oculta visualmente anuncia hash corto, título y rama de cada selección, y los estados de carga ("Cargando…", "Actualizando…", "Actualizado", "Sin datos"). Barra, leyenda (botones con `aria-pressed`), campo de búsqueda, control flotante y franja son elementos DOM reales alcanzables con `Tab`. El orden de foco y el destino del foco al abrir cambios se resuelven en R16.
- **Atajos**: además del manejo en el webview, `package.json` registra enlaces de teclado con la condición `activeWebviewPanelId == 'gitmap.map'` para las teclas que el workbench pudiera interceptar (`Ctrl+0`, `Ctrl+F`). **[a validar]**: qué teclas llegan realmente al webview con el foco en el `canvas`.
- **Justificación**: es el patrón estándar para gráficos en `canvas` y cumple el Principio VI y la spec FR-044 sin duplicar el grafo en el DOM.

## R12. Textos y localización

- **Decisión**: los textos de runtime usan `vscode.l10n.t()` con el texto en inglés como clave, y el español va en `l10n/bundle.l10n.es.json` (generado con `@vscode/l10n-dev`). Los textos del manifiesto van en `package.nls.json` y `package.nls.es.json`. Los textos del webview los resuelve la extensión y los envía en el mensaje `init`, de modo que hay una sola fuente. "Sin datos" en español y "No Data" en inglés (spec, clarificación 2026-12-01).
- **Justificación**: es el mecanismo previsto por VS Code y evita un sistema paralelo. Las fechas se formatean con `Intl.DateTimeFormat(vscode.env.language)`.

## R13. Seguridad: Modo restringido y CSP

- **Decisión**: `capabilities.untrustedWorkspaces.supported: false` en el manifiesto. Los webviews usan `Content-Security-Policy` con `default-src 'none'`, scripts con `nonce`, estilos y fuentes desde `webview.cspSource` y `img-src` con `data:`; los estilos dinámicos se aplican desde código y no con atributos en el HTML. `localResourceRoots` se limita a `dist/webview`. No hay `enableScripts` más allá del propio bundle ni `enableCommandUris`.
- **Qué ve el usuario en Modo restringido**: VS Code muestra su propio aviso de extensión no disponible; la extensión no agrega mensajes propios (valor por defecto en R16).

## R14. Empaquetado y compilación

- **Decisión**: `esbuild` compila tres entradas: `src/extension.ts` a CommonJS con `vscode` como externo, `src/graph/worker.ts` a CommonJS y `src/webview/main.ts` a IIFE de navegador con `styles.css`. `vsce package` genera el `.vsix`, con `.vscodeignore` que excluye fuentes, pruebas y mapas de fuente. El manifiesto declara `engines.vscode: ^1.90.0`, `extensionKind: ["workspace"]` y `main: ./dist/extension.js`. La activación es diferida (vista, comandos y `onWebviewPanel:gitmap.map`).
- **Justificación**: cumple RNF-01 y RNF-11 con un paquete pequeño y sin dependencias de ejecución.

## R15. Estrategia de pruebas

- **Unitarias (Vitest)**: parsers de `git` con salidas reales grabadas; `graph` (carriles, prioridades, `develop`, nodos repetidos, filas compartidas, colores por tipo) con repositorios sintéticos; lógica pura del webview (zoom con foco, límites 10 % y 400 %, ajuste, búsqueda por prefijo, navegación por teclado, ocultar ramas, recorte, contraste de paletas); la lista cerrada de subcomandos.
- **Integración (`@vscode/test-cli`)**: abrir y validar carpetas; duplicados; "Sin datos" (vacío, dañado, sin `git`, `git` viejo simulado con `gitmap.gitPath`); lista por entorno; sesión y restauración; vista de cambios, estados y selector de padre; cierre de mapa al quitar de la lista; actualización por cambios externos (SC-012).
- **Solo lectura (AC-16)**: una instantánea recursiva de `.git` y del árbol de trabajo (rutas, tamaños, fechas y contenido) antes y después de una sesión completa, más `git status` sin cambios; se ejecuta en cada prueba de integración que abre un repositorio.
- **Rendimiento**: AC-44 (apertura hasta el primer dibujo, 20 repeticiones, p95), AC-46 (acción hasta diff visible, 20 repeticiones) en integración; AC-45 en un arnés de navegador (Playwright) que carga el bundle del webview con un repositorio generado y mide cuadros durante 10 s de zoom y paneo. Los repositorios se generan con `git fast-import`. Las pruebas de rendimiento se ejecutan aparte de la suite normal.
- **Orden**: según el Principio IX, las pruebas de cada historia se escriben antes de su implementación (lo asegura `/speckit-tasks`).

## R16. Valores por defecto del plan para los vacíos de `pre-plan.md`

Estos puntos no estaban definidos en la spec y el plan los cierra con un valor por defecto. Son supuestos del plan, no requisitos: conviene confirmarlos en una nueva pasada de `/speckit-clarify` (Principio VIII).

| Vacío (ítem) | Valor por defecto del plan | Por qué |
|---|---|---|
| Archivos que no son UTF-8 (CHK006) | Decodificación UTF-8 tolerante (caracteres de reemplazo); sin detección de otras codificaciones | Es lo que dice el PRD en sus riesgos |
| Tamaño máximo de un diff (CHK007) | GitMap no impone límite; rige el del editor de VS Code | Evita inventar un requisito |
| Submódulos, enlaces simbólicos y cambios de permisos (CHK008) | Los submódulos (modo `160000`) no se listan; los enlaces simbólicos se listan como texto; un cambio solo de permisos no se lista | `git` los distingue por modo y no tienen diff de texto útil |
| Fallo de lectura y recuperación (CHK003) | Se conserva el último mapa válido con el estado "Actualizando…" y luego un aviso; el siguiente evento de cambio o "Refrescar" reintenta | Evita perder información por un fallo transitorio |
| Carpeta eliminada con VS Code en uso (CHK004) | El mapa pasa a "Sin datos" al refrescar o cuando el vigilante detecta la ausencia; la entrada de la lista se conserva | Coherente con la restauración de sesión |
| Mapa de un repositorio que ya no está en la lista (CHK025) | Se restaura igual; la lista y los mapas son independientes salvo "Quitar de la lista", que cierra el mapa | La spec solo vincula ambos en ese caso |
| *Worktrees* del mismo historial (CHK005) | Se listan como repositorios distintos (rutas distintas) | Son carpetas distintas con su propia `HEAD` |
| Zona horaria y formato de fecha (CHK014) | Zona horaria del equipo y formato `Intl` del idioma de VS Code; fecha y hora, sin segundos | Es lo esperable en un editor |
| "Desplazamiento más cercano" con flechas (CHK013) | `→`: primer hijo por posición; `↑` y `↓`: el commit de menor distancia horizontal en el carril contiguo, y a igual distancia el más reciente | Resultado repetible |
| Orden de foco al abrir cambios (CHK036) | El foco pasa a la vista "Cambios del commit" al abrirla con teclado y vuelve al mapa con `Escape` en el diff; con mouse no se mueve el foco | Respeta la preferencia de no robar el foco |
| Anuncio de estados a lectores de pantalla (CHK037) | Los cuatro estados del pie se anuncian en la región `aria-live` | Cubre el Principio VI |
| Equivalente accesible del título al pasar el cursor (CHK038) | El título se anuncia con la selección por teclado | Misma fuente que el *tooltip* |
| Nivel de detalle por zoom | Los textos se ocultan por debajo de 6 px de tamaño dibujado | Supuesto de legibilidad (R5) |
| Equipo de referencia de rendimiento (CHK040) | El de la máquina de desarrollo documentada en [quickstart.md](quickstart.md), con SSD local | Los umbrales son relativos al equipo de medición |
| Qué incluye el límite de 300 ms (CHK044) | Desde la acción hasta que el diff es visible, incluida la lectura de `git` | Es lo más cercano a la experiencia |

Confirmados después en la spec (clarificaciones de la tercera sesión del 2026-12-01): el tamaño máximo de un diff (sin límite propio), los submódulos y cambios solo de permisos (se omiten; los enlaces simbólicos se listan como texto), la "rama prioritaria" (la de `HEAD` o, con `HEAD` suelto, la de la punta más reciente), el criterio de colores distinguibles (contraste de 3:1 contra el fondo y sin valores repetidos) y las etiquetas largas (no se recortan). Siguen siendo supuestos del plan: la decodificación UTF-8 tolerante, la conservación del último mapa válido, las reglas de las flechas y el umbral de 6 px del nivel de detalle.

## R17. Comandos, menús y atajos

- **Decisión**: los comandos y menús están en [vscode-contributions.md](contracts/vscode-contributions.md): vista "Repositorios" con estado vacío por `viewsWelcome`, `explorer/context` para "GitMap: Abrir mapa aquí" y `scm/title` para "GitMap: Abrir mapa" (condicionado al proveedor `git`). "Abrir carpeta" no tiene atajo por defecto; `Ctrl+0` y `Ctrl+F` se enlazan solo con el foco en un mapa.
- **Justificación**: sigue las convenciones de contribución de VS Code y es reasignable por el usuario.

## R18. Referencia visual: maqueta y app de escritorio

- **Fuentes**: la maqueta `docs/design/GitMap-Linear-v5.html` y sus capturas (`maqueta-mapa.png`, `maqueta-panel.png`), y la app de escritorio en Rust ya compilada (revisada ejecutándola con un repositorio real de 94 commits y 16 ramas locales). Ante diferencias con el PRD, vale el PRD.
- **Se adopta como referencia del mapa y la franja** (valores de la maqueta, a 100 % de zoom y tema oscuro):
  - Medidas base: separación horizontal de 84,4 px entre commits y vertical de 71 px entre carriles; radio del nodo 6 px (7 px en las puntas de rama y 8 px en los nodos huecos de merge); grosor de arista 2,3 px; radio de acierto del click 15 px; anillo de selección de radio 13 px y 1,7 px de trazo.
  - Guías de carril punteadas (2 px de trazo y 4 px de hueco) en un gris casi del color del fondo; nombre del carril propio al final, grande y en tipografía monoespaciada, con la guía punteada que continúa más allá del último commit.
  - Colores de la variante oscura: azul `#60a5fa` (`main`), verde `#7fb469` (`develop`), amarillo `#ffc21c` (`feature/...`), verde azulado `#24d2a0` (integraciones y nota "merge"), gris `#929299` (tags y anotaciones) y fondo del mapa `#080809`. Las variantes clara y de alto contraste se derivan con las reglas de contraste de R5.
  - Etiquetas de rama, tag, `HEAD`, "merge <rama>" y "revert" como cajas redondeadas (radio 5 px, alto 19 px) de borde del color del carril; el hash corto en negrita sobre el nodo en los carriles superiores y debajo en el carril inferior. Tipografía monoespaciada del editor (`--vscode-editor-font-family`) para hashes, etiquetas y leyenda.
  - Leyenda arriba a la izquierda, sobre el mapa, con un punto de color y el nombre de cada rama en una pastilla; en la app real las pastillas se reparten en varias líneas cuando los nombres son largos y no se recortan.
  - Control flotante inferior centrado (`−`, porcentaje, `+`, restablecer), pista de uso abajo a la izquierda y campo "Buscar hash" junto a "Refrescar".
  - Franja (app real): arriba, pastilla de rama con ícono, tipo ("Commit", "Merge" o "Revert"), pastilla del hash corto con ícono de copiar y botón principal "Ver diff"; debajo, el mensaje con viñetas a la izquierda (con barra de desplazamiento) y una tabla a la derecha con "Hash completo", "Autor", "Fecha", "Padre" y "Ramas". La fecha se muestra como "29 ago 2026, 22:48" (formato del idioma, sin segundos), lo que confirma el valor por defecto de R16.
- **No se adopta** (por decisión del PRD o de plataforma): barra lateral propia, encabezado "Repositorios / <nombre>", "Apariencia", panel inspector con diff propio (lo reemplaza la vista "Cambios del commit" y el editor nativo), `Ctrl O`, minimapa (oculto en la maqueta) y el anillo de selección continuo (el PRD pide punteado y giratorio, y la app real lo implementa así). En la extensión el botón se llama "Ver cambios" y no "Ver diff".
- **Diferencias abiertas entre maqueta, app real y PRD**:
  - Los botones "Anterior" y "Siguiente" de la franja existen en la maqueta, pero no en la app real ni en el PRD: no se implementan.
  - La anotación sobre la arista de `develop` ("develop (merge --no-ff)") aparece solo en la maqueta y no está en el PRD: no se implementa.
  - La colocación de etiquetas y hashes con más de tres carriles no está definida en la maqueta (solo tiene tres): regla propuesta de R5, hash sobre el nodo salvo en el carril más bajo, sujeta a ajuste al ver mapas reales.
  - A 10 % de zoom la app real muestra solo marcas pequeñas, lo que confirma el nivel de detalle por zoom de R5.
