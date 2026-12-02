# Feature Specification: GitMap para VS Code — Mapa interactivo de ramas Git locales

**Feature Branch**: `001-gitmap-branch-map`

**Created**: 2026-12-01

**Status**: Draft

**Input**: User description: "Creá la especificación a partir de docs/PRD.md. Cubrí todos los requisitos funcionales (RF-01 a RF-46), no funcionales (RNF-01 a RNF-11) y criterios de aceptación (AC-01 a AC-70), respetá las decisiones de plataforma del PRD y no agregues nada de Fuera de alcance."

**Fuente de verdad**: `docs/PRD.md`. Cada requisito de esta especificación indica entre paréntesis el RF/RNF del PRD del que proviene y cada escenario indica el AC que cubre. Ante una contradicción, vale el PRD.

## Contexto y decisiones de plataforma

El producto es una extensión de VS Code de solo lectura que dibuja el mapa horizontal de ramas locales de un repositorio Git, permite explorarlo con zoom y paneo, e inspeccionar cada commit. Estas decisiones del PRD son parte del alcance y no se reabren aquí:

- Cada repositorio abierto es un editor (una pestaña de VS Code); no hay barra de pestañas propia ni límite fijo de pestañas.
- La lista de repositorios vive en una vista propia de la barra de actividad ("GitMap › Repositorios").
- Los cambios de cada commit se listan en una vista propia ("GitMap › Cambios del commit") y se abren en el editor de diferencias nativo de VS Code. No hay un visualizador de diff propio.
- La interfaz adopta el tema activo de VS Code; no hay selector de tema ni de color de acento propio.
- La lectura del repositorio usa el `git` instalado por el usuario, solo con operaciones de lectura.
- La persistencia usa el almacenamiento de VS Code, nunca archivos dentro de los repositorios.

En todo el documento, `Ctrl` equivale a `Cmd` en macOS y todos los atajos son reasignables.

## Clarifications

### Session 2026-12-01

- Q: ¿Qué debe mostrar la vista "Cambios del commit" cuando el editor activo deja de ser un mapa (por ejemplo, tras abrir un diff)? → A: Mantiene el commit seleccionado del último mapa que estuvo activo, aunque el editor activo sea un diff u otro archivo.
- Q: ¿Qué fecha y hora se muestra en la franja del commit? → A: La de quien aplicó el commit (committer), no la de autoría.
- Q: ¿En cuánto tiempo máximo debe reflejarse un cambio externo en un mapa a la vista? → A: Hasta 1 segundo tras terminar el cambio.
- Q: ¿Qué pasa con el mapa abierto de un repositorio al usar "Quitar de la lista"? → A: Se cierra junto con la entrada de la lista.
- Q: ¿Los repositorios agregados manualmente se guardan para toda la instalación o por workspace? → A: Globales: la lista de agregados es la misma en todas las ventanas y workspaces.
- Q: En una ventana remota, ¿qué repositorios agregados debe mostrar la lista? (refina la respuesta anterior) → A: Cada entorno (el local y cada remoto) tiene su propia lista; las ventanas del mismo entorno la comparten.
- Q: ¿Qué pasa con un `git` anterior al mínimo o un VS Code menor a 1.90? → A: Las versiones mínimas (`git` 2.30, VS Code 1.90) son requisitos firmes; con un `git` anterior el mapa muestra "Sin datos" indicando la versión requerida y la instalada.
- Q: ¿Cómo se muestra "No Data" en la interfaz en español, dado que todos los textos se traducen? → A: Se traduce: "Sin datos" en español y "No Data" en inglés; esta spec usa "Sin datos" como texto de la versión en español.
- Q: ¿Qué significa "commit más reciente" (centrado sin `HEAD` válido y orden de la búsqueda)? → A: El de fecha de committer más reciente; con empate, el que está más a la derecha en el mapa.
- Q: ¿Debe haber alternativas por teclado para el paneo del mapa y para el alto de la franja? → A: No: ambos quedan solo con mouse; la navegación con flechas mantiene la selección a la vista.
- Q: Sin ramas `main`, `master` ni `develop`, ¿cuál es la "rama prioritaria" que recibe carril propio? → A: La rama de `HEAD`; si `HEAD` está suelto, la rama local cuya punta tiene la fecha de committer más reciente.
- Q: ¿Qué criterio mínimo hace "distinguibles" a los colores de las ramas en los tres tipos de tema? → A: Contraste de al menos 3:1 contra el fondo del editor y ningún valor repetido entre tipos de rama distintos.
- Q: ¿Cómo se muestran en el mapa los nombres de rama o tag muy largos? → A: No se recortan: la etiqueta ocupa el ancho completo del nombre, aunque se superponga con otras.
- Q: En "Cambios del commit", ¿qué pasa con los cambios de submódulos y con los que solo modifican permisos? → A: Se omiten de la lista; los enlaces simbólicos se listan como texto.
- Q: ¿GitMap impone un tamaño máximo a los archivos que abre en el editor de diferencias? → A: No: rige el límite del editor de diferencias de VS Code.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Abrir un repositorio local y ver su mapa (Priority: P1)

Una persona que trabaja en VS Code instala la extensión, abre un repositorio Git local y obtiene, en una pestaña del editor, el mapa de ramas de ese repositorio, sin registro, sin conexión y sin configuración previa.

**Why this priority**: es la entrada al producto; sin ella no existe ninguna otra funcionalidad.

**Independent Test**: instalar la extensión sin conexión, elegir una carpeta con historial desde "Abrir carpeta" y comprobar que se abre una pestaña con el mapa; repetir con carpetas inválidas, duplicadas, vacías y dañadas.

**Acceptance Scenarios**:

1. **Given** la extensión instalada en una PC sin conexión a internet, **When** la persona abre la vista "GitMap", **Then** accede a la interfaz sin pantallas de registro ni inicio de sesión. (AC-01)
2. **Given** una ventana sin carpeta abierta y sin repositorios agregados, **When** abre la vista "Repositorios", **Then** ve el estado vacío con "Tu historial, en perspectiva.", "Abrí un repositorio Git local para empezar." y el botón "Abrir carpeta". (AC-02)
3. **Given** una carpeta que contiene directamente `.git` válido con commits, **When** pulsa "Abrir carpeta" y la selecciona, **Then** queda en la lista y se abre una pestaña con su mapa. (AC-03)
4. **Given** una carpeta sin `.git` (común o subcarpeta de un repositorio), **When** intenta abrirla, **Then** se rechaza con un mensaje que explica que solo se admiten carpetas versionadas, y no se agrega nada a la lista ni se abre ningún mapa. (AC-04)
5. **Given** la raíz de un *worktree* o submódulo, cuyo `.git` es un archivo, **When** la selecciona, **Then** se abre su mapa normalmente. (AC-05)
6. **Given** un repositorio con su mapa abierto desde `C:\Repos\Proyecto`, **When** intenta abrir `c:\repos\proyecto\`, **Then** no se crea un segundo mapa ni una segunda entrada y se enfoca la pestaña existente. (AC-06)
7. **Given** un repositorio recién inicializado sin commits, **When** abre su mapa, **Then** se muestra "Sin datos". (AC-07)
8. **Given** un repositorio cuyo `.git` está dañado, **When** abre su mapa, **Then** se muestra "Sin datos" con el motivo y la extensión sigue funcionando. (AC-08)
9. **Given** un equipo donde `git` no está accesible, **When** abre un mapa, **Then** se muestra "Sin datos" indicando que no se encontró `git` y ofreciendo abrir el ajuste de ruta de `git`. (AC-09)
10. **Given** un equipo con un `git` anterior a 2.30, **When** abre un mapa, **Then** se muestra "Sin datos" indicando la versión requerida y la instalada, y se ofrece abrir el ajuste de ruta de `git`. (AC-71)

---

### User Story 2 - Leer un historial fiel y completo en el mapa (Priority: P1)

La persona ve todos los commits alcanzables desde sus ramas locales, ordenados de izquierda (antiguos) a derecha (recientes), con nodos, aristas hacia los padres, etiquetas de ramas, tags y `HEAD`.

**Why this priority**: el mapa es el valor central del producto y debe representar el historial sin omisiones.

**Independent Test**: abrir repositorios de prueba (lineal, con ramas remotas, con merges, con tags, de más de 10.000 commits) y comparar el mapa con el historial real.

**Acceptance Scenarios**:

1. **Given** un repositorio con ramas locales `main` y `dev` y remotas `origin/main` y `origin/feature`, **When** abre su mapa, **Then** se grafican solo las 2 ramas locales. (AC-17)
2. **Given** un repositorio con más de 10.000 commits, **When** abre su mapa, **Then** se carga el historial completo sin truncarlo por un límite fijo. (AC-18)
3. **Given** una cadena lineal A → B → C (C más reciente), **When** se grafica, **Then** A queda a la izquierda, B en el centro y C a la derecha. (AC-19)
4. **Given** un merge de `feature` sobre `main`, **When** se grafica, **Then** el nodo del merge muestra aristas hacia ambos padres. (AC-25)
5. **Given** ramas locales `main` y `dev`, un tag `v1.0` y `HEAD` en `dev`, **When** se grafica, **Then** cada etiqueta aparece junto a su commit y `HEAD` se distingue visualmente. (AC-26)
6. **Given** un repositorio abierto, **When** la persona mira el editor, **Then** ve la pestaña "GitMap · <nombre>", la barra con "Refrescar", "Ajustar vista" y el campo de búsqueda, el mapa, la franja del commit (en el editor o en el panel, FR-047) y el pie de estado. (AC-47)

---

### User Story 3 - Distinguir líneas de desarrollo sin solapamientos (Priority: P1)

Cada línea de desarrollo se dibuja en un carril propio o compartido según reglas fijas, con un color que depende del nombre de la rama y una leyenda que lo explica.

**Why this priority**: resolver el solapamiento y la falta de claridad es la razón de ser del producto.

**Independent Test**: abrir repositorios con tres ramas paralelas, ramas `feature/...` sucesivas, una rama que sale de `develop` y un merge de Pull Request de `develop` en `main`, y verificar carriles, colores y leyenda.

**Acceptance Scenarios**:

1. **Given** 3 ramas locales paralelas activas, **When** se grafica, **Then** cada una está en un carril separado con el color de su nombre y sin solapamiento. (AC-20)
2. **Given** dos ramas `feature/...` integradas que no estuvieron abiertas a la vez, **When** se grafica, **Then** comparten una fila, cada una con su color y etiqueta, y `main` y `develop` conservan su carril propio. (AC-21)
3. **Given** `claude/x` que sale de `develop` y suma commits propios, **When** se grafica, **Then** los commits de `develop` quedan en su carril y los propios de `claude/x` en una fila compartida. (AC-22)
4. **Given** `develop` integrada en `main` con un merge de Pull Request y luego avanzada hasta `main`, **When** se grafica, **Then** `develop` tiene carril y leyenda verdes, el tramo integrado está en su carril y el commit compartido se repite ahí como nodo hueco. (AC-23)
5. **Given** un mapa abierto, **When** cambia entre un tema claro, uno oscuro y uno de alto contraste, **Then** el mapa se adapta sin recargar, los colores de las ramas siguen distinguibles y el texto legible. (AC-24)
6. **Given** `main` integrada en `feature` y un commit de revert, **When** se grafica, **Then** la vista "Ramas" nombra ambas ramas y "merge", cada commit muestra su hash corto, el merge lleva "merge main", el revert "revert", y al pasar el cursor sobre un nodo se ve su título. (AC-49)

---

### User Story 4 - Navegar el mapa con zoom y paneo (Priority: P1)

La persona recorre el mapa con fluidez: acerca y aleja con la rueda sobre el cursor, lo desplaza con click derecho y arrastre, ajusta la vista completa y restablece el zoom centrado en `HEAD`.

**Why this priority**: sin una navegación fluida el mapa no es utilizable en repositorios reales.

**Independent Test**: en un repositorio de varios cientos de commits, hacer zoom, paneo, ajustar y restablecer, y comprobar los límites y el foco del zoom.

**Acceptance Scenarios**:

1. **Given** un mapa abierto, **When** gira la rueda con el cursor sobre un nodo, **Then** la vista se acerca o aleja manteniendo ese nodo bajo el cursor. (AC-29)
2. **Given** un mapa abierto, **When** gira la rueda continuamente, **Then** el zoom se detiene en 10 % y en 400 % sin que desaparezca el grafo. (AC-30)
3. **Given** un mapa abierto, **When** mantiene el click derecho y arrastra, **Then** el mapa se desplaza con el cursor y no aparece ningún menú contextual. (AC-31)
4. **Given** un mapa desplazado y con zoom distinto de 100 %, **When** pulsa restablecer o presiona `Ctrl+0` con el foco en el mapa, **Then** el zoom vuelve a 100 % y la vista se centra en `HEAD`. (AC-32)
5. **Given** un mapa desplazado y con zoom, **When** pulsa "Ajustar vista", **Then** ve el mapa completo entre 10 % y 100 %; y los botones acercar y alejar cambian el zoom en pasos de 1,25 veces reflejados en el porcentaje. (AC-48)
6. **Given** un mapa abierto, **When** mira su área, **Then** ve la pista "Rueda: zoom · Click derecho + arrastrar: paneo · Click: inspeccionar commit". (AC-53)

---

### User Story 5 - Inspeccionar un commit en la franja de detalle (Priority: P1)

Al seleccionar un nodo, la franja bajo el mapa muestra los datos del commit (hash, rama, tipo, mensaje, coautores, autor, fecha, ramas y tags, padres) y permite copiar el hash.

**Why this priority**: es el segundo valor central: entender qué es cada commit en pocos clics.

**Independent Test**: seleccionar commits normales, de merge y revert, con cuerpo con viñetas y coautor, y verificar el contenido, el copiado de hash y el ajuste del alto de la franja.

**Acceptance Scenarios**:

1. **Given** un mapa con commits, **When** hace click izquierdo sobre un nodo, **Then** queda seleccionado y la franja muestra su detalle; y si hace click sobre el fondo vacío, ningún commit queda seleccionado. (AC-33)
2. **Given** un commit que agrega un archivo, modifica otro y tiene el tag `v1.0`, **When** lo selecciona, **Then** la franja muestra hash corto y completo, mensaje completo, autor, fecha/hora, ramas/tags y el hash de su padre, y la vista "Cambios del commit" muestra los 2 archivos con estados `A` y `M`. (AC-35)
3. **Given** un commit seleccionado, **When** pulsa la ficha del hash, **Then** el hash completo queda en el portapapeles y la ficha dice "Hash copiado". (AC-36)
4. **Given** un commit con viñetas y una línea `Co-authored-by:`, **When** lo selecciona, **Then** la franja muestra las viñetas y el coautor aparte, sin la línea en el cuerpo. (AC-37)
5. **Given** un commit seleccionado en la línea de una rama, **When** mira la franja, **Then** ve el nombre de la rama, el tipo, el hash corto, el título, el autor, la fecha y su padre; y en un commit de una línea sin rama no se muestra ninguna rama. (AC-50)
6. **Given** un repositorio con 3 ramas locales y 13 commits ya cargado, **When** mira el pie, **Then** ve "Actualizado", 3 ramas locales, 13 commits y "Solo lectura". (AC-51)
7. **Given** la franja a la vista, **When** arrastra su borde superior, **Then** cambia de alto sin bajar de 210 ni dejar al mapa con menos de 200. (AC-61)
8. **Given** que cambió el alto de la franja, **When** reinicia VS Code y abre un mapa de cualquier repositorio, **Then** la franja tiene ese alto. (AC-62)
9. **Given** un commit con un mensaje que no entra en la franja, **When** lo desplaza, **Then** se mueve el mensaje y los demás datos quedan donde estaban. (AC-63)

---

### User Story 6 - Ver los cambios de un commit en el editor de diferencias (Priority: P2)

La persona abre los cambios del commit seleccionado: ve la lista de archivos de texto cambiados y abre cada diff en el editor de diferencias nativo de VS Code, con el mapa todavía a la vista.

**Why this priority**: completa el análisis de un commit, pero el mapa y la franja ya entregan valor por sí solos.

**Independent Test**: abrir los cambios de commits normales, iniciales, de merge, con binarios y con 5.000 líneas, y verificar lista, estados y diffs.

**Acceptance Scenarios**:

1. **Given** un commit seleccionado, **When** hace doble click en su nodo, pulsa `Enter` o "Ver cambios", **Then** se revela "Cambios del commit" con su lista, se abre el diff del primer archivo en un grupo de editores al costado, el mapa conserva zoom, posición y selección, y al seleccionar otro commit la lista se actualiza. (AC-34)
2. **Given** la lista con archivos de texto modificados, **When** selecciona uno, **Then** el editor de diferencias muestra la versión del padre a la izquierda y la del commit a la derecha, en solo lectura, con líneas agregadas y eliminadas resaltadas, colores de sintaxis del tema y la posibilidad de alternar entre "lado a lado" y "en línea". (AC-38)
3. **Given** el commit inicial con 2 archivos de texto, **When** abre sus cambios, **Then** la vista indica "Commit inicial" y muestra todas las líneas como agregadas. (AC-39)
4. **Given** un commit de merge con 2 padres, **When** abre sus cambios, **Then** ve un selector de padre con el primero por defecto y, al elegir el segundo, la lista y el diff se actualizan contra ese padre. (AC-40)
5. **Given** un commit que modifica un `.rs` y un `.png`, **When** abre sus cambios, **Then** solo aparece el `.rs`. (AC-41)
6. **Given** un commit que modifica solo binarios, **When** abre sus cambios, **Then** la lista queda vacía y se indica que no hay cambios de texto para mostrar. (AC-42)

---

### User Story 7 - Gestionar repositorios y recuperar la sesión (Priority: P2)

La persona ve en una vista los repositorios del workspace y los que agregó, abre varios mapas a la vez, alterna entre ellos sin perder su vista, los cierra y los recupera tras reiniciar VS Code.

**Why this priority**: habilita el uso diario con varios repositorios, pero depende de que el mapa individual ya funcione.

**Independent Test**: abrir un workspace con dos repositorios y agregar uno externo; alternar, cerrar, reiniciar VS Code y eliminar una carpeta.

**Acceptance Scenarios**:

1. **Given** un workspace con dos carpetas raíz que son repositorios, **When** abre la vista "Repositorios", **Then** ve ambos sin pulsar "Abrir carpeta" y al activar uno se abre su mapa. (AC-10)
2. **Given** dos repositorios en `C:\Trabajo\app` y `C:\Personal\app`, **When** mira la lista, **Then** ambos muestran `app` y la ruta completa aparece al pasar el cursor. (AC-11)
3. **Given** dos mapas A y B, **When** hace zoom y paneo en A, cambia a B y vuelve a A, **Then** A conserva paneo, zoom y commit seleccionado. (AC-12)
4. **Given** 3 mapas abiertos, **When** cierra uno con su pestaña, **Then** quedan 2; con "Cerrar todos los mapas" se cierran todos y los repositorios siguen en la lista; y al quitar de la lista un repositorio agregado se cierra también su mapa si estaba abierto; y al quitar el último agregado sin repositorios en el workspace, aparece el estado vacío. (AC-13)
5. **Given** 3 mapas abiertos con el segundo activo y un repositorio agregado manualmente, **When** reinicia VS Code, **Then** se restauran los 3 con el segundo activo, con su zoom y selección, el repositorio agregado sigue en la lista y no se creó ningún archivo dentro de los repositorios. (AC-14)
6. **Given** 2 mapas guardados, **When** se elimina una carpeta del disco y reinicia VS Code, **Then** el mapa faltante muestra "Sin datos" y el otro carga normalmente. (AC-15)
7. **Given** un equipo local y un entorno remoto, cada uno con repositorios agregados manualmente, **When** abre una ventana en cada uno, **Then** cada ventana lista solo los repositorios agregados en su propio entorno. (AC-72)

---

### User Story 8 - Mantener el mapa actualizado (Priority: P2)

Cuando el historial o las referencias cambian desde la terminal u otra herramienta, el mapa se actualiza solo, y la persona puede forzar la lectura con "Refrescar".

**Why this priority**: evita datos desactualizados, pero el mapa es útil con un refresco manual.

**Independent Test**: hacer un commit y un cambio de rama desde una terminal externa con el mapa a la vista y con el mapa en una pestaña oculta; pulsar "Refrescar".

**Acceptance Scenarios**:

1. **Given** un mapa abierto, **When** crea un commit o cambia de rama desde una terminal externa, **Then** el mapa se actualiza solo, dentro de 1 segundo desde que termina el cambio; y si estaba en una pestaña oculta, se actualiza al volver a mostrarse. (AC-27)
2. **Given** un mapa activo, **When** pulsa "Refrescar" o ejecuta `GitMap: Refrescar`, **Then** se relee el repositorio y se actualiza el mapa. (AC-28)
3. **Given** un mapa con zoom, paneo y selección, **When** el repositorio cambia externamente, **Then** el mapa se actualiza, conserva el zoom y centra la vista en `HEAD`. (AC-70)

---

### User Story 9 - Ocultar ramas y buscar commits por hash (Priority: P3)

La persona oculta o muestra ramas desde la vista "Ramas" para despejar el mapa y encuentra un commit por el comienzo de su hash.

**Why this priority**: mejora el uso en repositorios grandes, pero no bloquea el análisis básico.

**Independent Test**: ocultar `feature/x`, `main` y `develop` en repositorios de prueba y buscar hashes existentes, inexistentes y de ramas ocultas.

**Acceptance Scenarios**:

1. **Given** `main` y `feature/x` con commits propios, **When** oculta `feature/x` en la vista "Ramas", **Then** sus commits y aristas dejan de verse sin mover los de `main`; al mostrarla otra vez vuelven. (AC-54)
2. **Given** un commit seleccionado de una rama, **When** oculta esa rama, **Then** el commit se deselecciona. (AC-55)
3. **Given** el mapa de la historia de `develop` integrada en `main`, **When** oculta `main`, **Then** el commit compartido sigue visible y seleccionable en el carril de `develop`. (AC-56)
4. **Given** ese mismo mapa, **When** oculta `develop`, **Then** desaparecen su tramo, el nodo repetido y su etiqueta, y el commit sigue en el carril de `main`. (AC-57)
5. **Given** un mapa abierto, **When** presiona `Ctrl+F` con el foco en el mapa y escribe los primeros 7 caracteres de un hash, **Then** el commit queda seleccionado y centrado a 100 % y se ve "1 de 1". (AC-58)
6. **Given** un texto de 4 o más caracteres que no es el comienzo de ningún hash, **When** lo escribe, **Then** ve "Sin resultados" y la selección y la vista no cambian. (AC-59)
7. **Given** un commit de una rama oculta, **When** lo busca por su hash, **Then** la rama vuelve a verse y el commit queda seleccionado. (AC-60)

---

### User Story 10 - Operar con teclado, comandos y ajustes de la extensión (Priority: P3)

La persona usa el mapa con teclado y lector de pantalla, ejecuta las acciones desde la paleta de comandos, el Explorador y Control de código fuente, y configura la ruta de `git`.

**Why this priority**: amplía el acceso y la comodidad; no cambia las capacidades centrales.

**Independent Test**: recorrer el mapa solo con teclado, escribir `GitMap:` en la paleta, usar el menú del Explorador y probar rutas de `git` válida e inválida.

**Acceptance Scenarios**:

1. **Given** un mapa con el foco, **When** presiona `←`, `→`, `↑` y `↓`, **Then** la selección pasa al padre, al hijo y a los commits más cercanos de los carriles contiguos, la vista mantiene visible la selección, `Enter` abre los cambios y `+` y `−` acercan y alejan. (AC-64)
2. **Given** un lector de pantalla activo, **When** la selección cambia, **Then** se anuncian hash corto, título y rama; y con reducción de movimiento activada, el anillo de selección no gira y toma el color de la rama del commit. (AC-65)
3. **Given** la paleta de comandos, **When** escribe `GitMap:`, **Then** ve todos los comandos previstos; y al hacer click derecho sobre una carpeta con `.git` en el Explorador, ve "GitMap: Abrir mapa aquí" y al elegirlo se abre su mapa. (AC-66)
4. **Given** el ajuste de ruta de `git` apuntando a un ejecutable válido, **When** abre un mapa, **Then** se usa ese ejecutable; y con una ruta inexistente se muestra el aviso de `git` no encontrado. (AC-67)
5. **Given** un mapa abierto, **When** cambia el tema de VS Code o el color de foco, **Then** botones, selección y marcas adoptan el nuevo color sin recargar y los colores de las ramas no cambian por esa personalización. (AC-52)

---

### User Story 11 - Garantía de solo lectura y seguridad (Priority: P1)

La persona puede abrir cualquier repositorio, incluso no confiable, con la certeza de que GitMap no lo modifica ni ejecuta su configuración.

**Why this priority**: es un principio no negociable del producto y de la constitución.

**Independent Test**: tomar una foto de `git status` y de los archivos de `.git`, usar toda la extensión, y comparar; probar un workspace en Modo restringido.

**Acceptance Scenarios**:

1. **Given** un repositorio limpio, **When** lo abre, navega, refresca e inspecciona commits y diffs, **Then** `git status` y los archivos de `.git` no cambian. (AC-16)
2. **Given** un workspace en Modo restringido, **When** abre VS Code, **Then** la extensión no se activa ni ejecuta `git` hasta que se confía en el workspace. (AC-69)

---

### Edge Cases

- `HEAD` suelto en un commit que ninguna rama local alcanza: se grafica ese commit y su historia (RF-13).
- Repositorio vacío, dañado, eliminado del disco o con `.git` ilegible: el mapa abre con "Sin datos" y no afecta a otros mapas.
- Referencias en formato `reftable` con un `git` que no las soporta: "Sin datos" con explicación.
- Repositorio con más de 10.000 commits: se lee sin límite fijo y sin bloquear VS Code.
- Ráfagas de cambios durante `pull` o `rebase`: se agrupan para no refrescar de más y se conserva el último mapa válido si el repositorio está bloqueado momentáneamente.
- Mapa en una pestaña oculta cuando el repositorio cambia: no se relee hasta volver a mostrarse.
- Commit seleccionado que desaparece tras una actualización: la lista de cambios lo avisa y los diffs ya abiertos siguen abiertos.
- Archivos con codificación distinta de UTF-8 o detección ambigua de binarios: se descartan los binarios y el texto se decodifica de forma tolerante.
- Cambios de submódulos y cambios que solo modifican permisos: se omiten de la lista de cambios; los enlaces simbólicos se listan como texto.
- Rutas duplicadas por mayúsculas, barras finales o enlaces simbólicos: se detectan como el mismo repositorio.
- Dos repositorios con el mismo nombre de carpeta: se distinguen por la ruta completa.
- Muchas ramas locales activas en paralelo: las filas se reutilizan cuando los tramos no se solapan.
- Etiquetas largas de ramas o tags: nunca se recortan; la etiqueta ocupa el ancho completo del nombre, aunque se superponga con otras etiquetas.
- Atajos que chocan con los de VS Code (`Ctrl+0`, `Ctrl+F`): rigen solo con el foco en el mapa y son reasignables.
- Entorno remoto (WSL, SSH, Dev Containers): el selector de carpetas, la lectura y la vigilancia se hacen en el equipo remoto.
- Texto de búsqueda de menos de 4 caracteres: no dispara búsqueda.
- Se oculta el commit seleccionado: se deselecciona; un commit repetido en `develop` solo desaparece al ocultar ambas ramas.

## Requirements *(mandatory)*

### Functional Requirements

**Apertura y repositorios**

- **FR-001** (RF-01): El sistema DEBE estar disponible para uso inmediato tras instalar la extensión, sin registro, inicio de sesión, conexión a internet ni configuración previa, siempre que `git` sea accesible.
- **FR-002** (RF-02): El sistema DEBE agregar a la barra de actividad un contenedor "GitMap" con la vista "Repositorios"; sin repositorios en la lista, DEBE mostrar el estado vacío con el texto "Tu historial, en perspectiva.", la explicación "Abrí un repositorio Git local para empezar." y el botón "Abrir carpeta"; con repositorios, "Abrir carpeta" DEBE seguir accesible en la barra de título de la vista.
- **FR-003** (RF-03): "Abrir carpeta" (y el comando `GitMap: Abrir carpeta…`) DEBE abrir el selector de carpetas de VS Code (en un entorno remoto, el del equipo remoto) y NO DEBE tener atajo por defecto.
- **FR-004** (RF-04): El sistema DEBE validar que la carpeta elegida sea la raíz de un repositorio, es decir, que contenga directamente `.git` (directorio o, en *worktrees* y submódulos, archivo); si no, DEBE rechazarla con un mensaje claro y sin agregar nada a la lista ni abrir mapa, aunque una carpeta padre sea un repositorio.
- **FR-005** (RF-05): Si el repositorio ya está en la lista o tiene un mapa abierto (rutas normalizadas, sin distinguir mayúsculas y minúsculas en Windows y macOS, sin barras finales y resolviendo enlaces simbólicos), el sistema NO DEBE duplicarlo y DEBE enfocar el mapa existente o abrirlo si solo estaba en la lista.
- **FR-006** (RF-06): Con un repositorio sin commits, dañado o ilegible, el sistema DEBE abrir el mapa con "Sin datos" y una explicación breve sin fallar; si `git` no se encuentra, DEBE indicarlo y ofrecer abrir el ajuste de ruta de `git`; si la versión de `git` es anterior a 2.30, DEBE mostrar "Sin datos" indicando la versión requerida y la instalada, y ofrecer el mismo ajuste; las referencias `reftable` DEBEN admitirse solo si el `git` instalado las soporta (2.45 o superior) y, si no, mostrar "Sin datos" con explicación.
- **FR-007** (RF-07): La vista "Repositorios" DEBE listar, en una lista vertical desplazable, (a) automáticamente los repositorios de las carpetas del workspace y los que la extensión Git integrada detecte en él, y (b) los agregados con "Abrir carpeta", que se recuerdan entre sesiones y son los mismos en todas las ventanas y workspaces del mismo entorno (el equipo local y cada entorno remoto tienen su propia lista, porque una ruta solo existe en el equipo donde está); cada uno con el nombre de su carpeta y su ruta completa al pasar el cursor, la cantidad de repositorios en la insignia de la vista, apertura del mapa al activarlo y la acción "Quitar de la lista" solo para los agregados manualmente, que además cierra el mapa de ese repositorio si estaba abierto.
- **FR-008** (RF-08): El sistema DEBE abrir el mapa de cada repositorio en un editor propio titulado "GitMap · <nombre>", con la ruta completa en su descripción emergente, un único mapa por repositorio y sin límite fijo de mapas abiertos.
- **FR-009** (RF-09): El sistema DEBE conservar, al alternar entre pestañas o grupos de editores, el paneo, el zoom, el commit seleccionado, las ramas ocultas y el texto de búsqueda de cada mapa, salvo que el mapa se actualice; en ese caso conserva el zoom y centra la vista en `HEAD` o en el commit más reciente.
- **FR-010** (RF-10): El sistema DEBE permitir cerrar cada mapa con el cierre normal de pestañas y ofrecer el comando y botón "Cerrar todos" (`GitMap: Cerrar todos los mapas`); cerrar un mapa NO DEBE quitar el repositorio de la lista; sin repositorios en la lista DEBE volver el estado vacío (FR-002).
- **FR-011** (RF-11): El sistema DEBE recordar los repositorios agregados manualmente y restaurar los mapas abiertos al reiniciar o recargar VS Code, con su zoom, paneo y selección, en las mismas pestañas y grupos y con la misma pestaña activa; si una carpeta guardada ya no existe o dejó de contener `.git`, su mapa DEBE mostrar "Sin datos" sin impedir la carga de los demás.
- **FR-012** (RF-12): El sistema DEBE operar en modo solo lectura: ninguna acción puede crear, modificar ni eliminar archivos dentro de la carpeta del repositorio, de su `.git` ni de la carpeta `.vscode` del workspace.

**Lectura y representación del historial**

- **FR-013** (RF-13): El sistema DEBE leer el historial completo de commits alcanzables desde las ramas locales, sin límite fijo de cantidad; con `HEAD` suelto en un commit que ninguna rama local alcanza, DEBE leer y graficar también ese commit y su historia; NO DEBE graficar ramas remotas.
- **FR-014** (RF-14): El sistema DEBE graficar el mapa en horizontal, de izquierda a derecha, con los commits más antiguos a la izquierda y los más recientes a la derecha, respetando el orden padre → hijo.
- **FR-015** (RF-15): El sistema DEBE asignar carriles horizontales sin solapamientos según estas reglas:
  - Tienen carril propio `main`, `master`, `develop`, la rama prioritaria cuando no es ninguna de ellas y el `HEAD` suelto; la rama prioritaria es la rama de `HEAD` o, si `HEAD` está suelto, la rama local cuya punta tiene la fecha de committer más reciente.
  - Las demás ramas (temporales) y las líneas mergeadas sin rama comparten filas: una fila se reutiliza cuando los tramos no se solapan, no lleva nombre al final y su guía es gris.
  - Un commit presente en la línea de varias ramas se dibuja en la de mayor prioridad: `main` (o `master` si no existe `main`), luego `develop` y las demás en orden alfabético; sin ninguna de las tres, encabeza la rama prioritaria.
  - Si existe `develop`, en su carril van sus commits propios y los tramos que un merge identifica como suyos: el segundo padre de un merge cuyo título es `Merge pull request #N from .../develop`, `Merge branch 'develop'...` o `Merge remote-tracking branch '.../develop'...`, siguiendo el primer padre hasta un commit que ya esté en una línea; esos tramos tienen la prioridad de `develop` y, si dos se solapan, entra el más reciente.
  - Cuando la punta de `develop` está en la línea de `main` o `master`, el commit se dibuja ahí y se repite en el carril de `develop` como nodo hueco unido por una línea verde, con la etiqueta de `develop`; es el mismo commit y la cantidad de commits no cambia.
  - El color depende del nombre: azul para `main` y `master`, verde para `develop`, amarillo para `feature/...`, rojo para `hotfix/...` y `fix/...`, y las ramas de un mismo tipo comparten color; las demás ramas y el `HEAD` suelto usan violetas y rosas distintos entre sí, y las líneas sin rama (ramas muertas) son grises.
  - El color reservado a las integraciones (FR-016) NO DEBE usarse en ninguna rama ni carril, y cada color DEBE tener variantes para tema claro, oscuro y de alto contraste que se distingan y lean sobre el fondo del editor: cada color de rama tiene un contraste de al menos 3:1 contra el fondo del editor y no hay dos tipos de rama distintos con el mismo valor.
- **FR-016** (RF-16): El sistema DEBE representar cada commit como un nodo conectado a sus padres con aristas visibles y cambios de carril en curva suave; en los merges, las aristas a padres distintos del primero DEBEN ser discontinuas, con flecha y en un color propio de las integraciones, y el nodo del merge DEBE dibujarse hueco.
- **FR-017** (RF-17): El sistema DEBE mostrar etiquetas de ramas locales (borde del color de su carril) y de tags (borde gris) sobre sus commits, e indicar `HEAD` con "HEAD · <rama>" o "HEAD" si está suelto; el commit seleccionado DEBE marcarse con un anillo punteado del color de su carril que gira despacio mientras está a la vista, salvo con reducción de movimiento activada. Los nombres largos de ramas y tags nunca se recortan: la etiqueta ocupa el ancho completo del nombre, aunque se superponga con otras etiquetas.
- **FR-018** (RF-18): El sistema DEBE vigilar los cambios en referencias e historial (incluidos *worktrees* y submódulos) y actualizar automáticamente el mapa cuando cambien externamente, dentro de 1 segundo desde que termina el cambio (agrupando las ráfagas de una misma operación); los mapas no visibles NO DEBEN releerse: se marcan como desactualizados y se actualizan al mostrarse.
- **FR-019** (RF-19): El sistema DEBE ofrecer el botón "Refrescar" y el comando `GitMap: Refrescar` para releer el repositorio y redibujar el mapa bajo demanda.

**Navegación del mapa**

- **FR-020** (RF-20): El sistema DEBE permitir hacer zoom con la rueda del mouse tomando como foco la posición del cursor.
- **FR-021** (RF-21): El zoom DEBE limitarse entre 10 % y 400 %.
- **FR-022** (RF-22): El sistema DEBE permitir el paneo con click derecho mantenido y arrastre en cualquier dirección, sin mostrar menú contextual.
- **FR-023** (RF-23): El sistema DEBE ofrecer un botón en el control flotante y el atajo `Ctrl+0` (con el foco en el mapa) para restablecer el zoom a 100 % y centrar la vista en `HEAD` o en el commit más reciente si `HEAD` no apunta a un commit válido. En toda la spec, "commit más reciente" es el de fecha de committer más reciente y, si hay empate, el que está más a la derecha en el mapa; "de la más reciente a la más antigua" sigue ese mismo orden.
- **FR-024** (RF-24): El click izquierdo sobre un nodo DEBE seleccionarlo y mostrar su detalle en la franja y sus cambios en la vista "Cambios del commit"; el doble click o "Ver cambios" DEBE abrir sus cambios; el click sobre el fondo vacío DEBE deseleccionar.
- **FR-032** (RF-32): "Ajustar vista" DEBE mostrar el mapa completo ajustado al área, entre 10 % y 100 % de zoom, y si no entra ni con 10 %, a 10 % centrado en `HEAD` o en el commit más reciente.
- **FR-033** (RF-33): El mapa DEBE tener un control flotante con alejar y acercar (pasos de 1,25 veces, con foco en el centro del área y dentro de los límites de FR-021), el porcentaje de zoom actual y el botón de restablecer.

**Cambios del commit**

- **FR-025** (RF-25): Con doble click, `Enter` o "Ver cambios", el sistema DEBE revelar la vista "Cambios del commit" y abrir el diff del primer archivo de texto en el editor de diferencias nativo, en un grupo de editores al costado; la vista DEBE reflejar siempre el commit seleccionado en el último mapa que estuvo activo (título y hash corto), aunque el editor activo sea un diff u otro archivo, y, sin selección o sin ningún mapa abierto, mostrar "Seleccioná un commit del mapa"; seleccionar otro archivo abre su diff en la misma pestaña de vista previa; una actualización del mapa NO DEBE cerrar los diffs abiertos ni la lista (si el commit ya no está, la lista lo avisa); el mapa NO DEBE perder zoom, posición ni selección.
- **FR-026** (RF-26): La franja DEBE mostrar:
  - hash corto y completo, con copia del completo al portapapeles al pulsar el corto y la ficha "Hash copiado" durante unos segundos;
  - la rama de la línea del mapa (si la tiene) y la marca "Merge" o "Revert" cuando corresponde;
  - el mensaje completo (título y cuerpo), con las líneas que empiezan con `- ` o `* ` como viñetas;
  - cada coautor (`Co-authored-by:`) aparte del cuerpo;
  - autor (nombre y email) y la fecha y hora en que se aplicó el commit al repositorio (la del committer, no la de autoría), con el formato del idioma de VS Code;
  - ramas locales y tags asociados;
  - hash corto de cada padre, o "Commit inicial" si no tiene.
- **FR-027** (RF-27): La vista "Cambios del commit" DEBE listar los archivos de texto cambiados respecto al padre comparado, con nombre, carpeta y estado Agregado (`A`), Modificado (`M`), Eliminado (`D`) o Renombrado (`R`) consistentes con Control de código fuente; al seleccionar un archivo DEBE abrir en el editor de diferencias el archivo completo, con la versión del padre a la izquierda y la del commit a la derecha, en solo lectura y con el título "<archivo> (<hash corto>)"; el coloreado de sintaxis, el modo lado a lado o en línea, el resaltado dentro de la línea, el tamaño de letra y la navegación entre cambios los aporta el editor nativo. GitMap no impone un tamaño máximo propio a los archivos: rige el límite del editor de diferencias de VS Code.
- **FR-028** (RF-28): Para un commit sin padres, la vista DEBE indicar "Commit inicial", listar todos sus archivos de texto como agregados y abrir su diff con todas las líneas agregadas.
- **FR-029** (RF-29): Para un commit con dos o más padres, la vista DEBE incluir un selector de padre (hash corto y título de cada uno, primer padre por defecto) que actualice la lista y el diff, e indicar el padre elegido en su descripción.
- **FR-030** (RF-30): El sistema DEBE descartar los archivos binarios de la lista; si no hay cambios de texto, DEBE mostrar un mensaje claro que lo indique; tampoco DEBE listar los cambios de submódulos ni los que solo modifican permisos (no tienen diff de texto), y los enlaces simbólicos se listan como texto.

**Interfaz del mapa**

- **FR-031** (RF-31): El editor del mapa DEBE tener una barra con el título "Mapa de ramas", el subtítulo "Historial y relaciones entre commits", el campo de búsqueda, "Refrescar" y "Ajustar vista"; el área del mapa con su control flotante (sin leyenda: las ramas y sus colores están en la vista "Ramas"); la franja del commit; y el pie de estado. La lista de repositorios, "Abrir carpeta", "Cerrar todos" y el indicador "Local · Solo lectura" pasan a la vista "Repositorios" y al pie del mapa; la barra lateral de GitMap se mueve, oculta y ancla con los mecanismos de VS Code.
- **FR-034** (RF-34): Las ramas locales con su color, y la referencia "merge" de las aristas de integración, DEBEN mostrarse en la vista "Ramas" del contenedor GitMap, para el mapa activo; el mapa NO dibuja leyenda.
- **FR-035** (RF-35): El mapa DEBE mostrar el hash corto de cada commit, una línea guía por carril, el nombre de la rama al final de cada carril propio y, al pasar el cursor sobre un nodo, su título; los merges llevan la nota "merge <rama>" (o "merge" sin rama) y los commits cuyo título empieza con `Revert "` llevan "revert".
- **FR-036** (RF-36): Bajo el mapa DEBE haber una franja con: arriba, la rama de la línea (si tiene), el tipo (Commit, Merge o Revert), el hash corto y el botón "Ver cambios"; debajo, a la izquierda el mensaje y a la derecha los demás datos; lo conocido por el mapa se muestra al instante y el resto al terminar de leerse el commit, avisando si no se puede leer o un padre no está disponible; sin selección muestra "Sin selección" y "Seleccioná un commit del mapa" con el botón deshabilitado.
- **FR-037** (RF-37): El pie de estado DEBE mostrar el estado del mapa ("Cargando…", "Actualizado", "Actualizando…" o "Sin datos"; en inglés, este último es "No Data"), la cantidad de ramas locales, la cantidad de commits y "Solo lectura".
- **FR-038** (RF-38): La interfaz DEBE adoptar el tema activo de VS Code (claro, oscuro o alto contraste) con sus colores, tipografía y tamaño de letra, cambiar en caliente con el tema, tomar el acento del tema (personalizable con la configuración de colores de VS Code) sin selector propio, y no alterar por el acento los colores de las ramas.
- **FR-039** (RF-39): El área del mapa DEBE mostrar la pista "Rueda: zoom · Click derecho + arrastrar: paneo · Click: inspeccionar commit".
- **FR-040** (RF-40): Cada rama de la vista "Ramas" DEBE poder ocultarse y mostrarse con un click en su ojito o en su fila: al ocultarla desaparecen sus commits, hashes, etiquetas, notas y las aristas que llegan o salen de ellos; la vista la muestra apagada, con el ojo cerrado; si tiene carril propio conserva su lugar con guía y nombre atenuados; el resto del mapa no se mueve; un commit repetido en el carril de `develop` solo deja de verse con ambas ramas ocultas (al ocultar la de arriba queda el de `develop`, relleno y con hash; al ocultar `develop` desaparecen sus tramos, el nodo repetido y su etiqueta); una rama sin carril propio oculta solo su etiqueta; las líneas mergeadas sin rama siempre se ven; ocultar el commit seleccionado lo deselecciona; lo oculto se conserva al alternar pestañas y restaurar la sesión.
- **FR-041** (RF-41): Junto a "Refrescar" DEBE haber un campo para buscar un commit por el comienzo de su hash (desde 4 caracteres, sin distinguir mayúsculas); `Ctrl+F` con el foco en el mapa lleva el cursor a él; al escribir se selecciona la coincidencia más reciente, se centra la vista a 100 % (o al zoom actual si es mayor) y se indica "1 de N"; `Enter` pasa a la siguiente, de la más reciente a la más antigua, y vuelve a empezar; sin coincidencias se muestra "Sin resultados" sin cambiar selección ni vista; si el commit está en una rama oculta y en ninguna otra visible, la rama se vuelve a mostrar; `Escape` en el campo lo vacía.
- **FR-042** (RF-42): El alto de la franja DEBE cambiarse arrastrando su borde superior: empieza en 240, no baja de 210 y no deja al mapa con menos de 200; es único para todos los repositorios y se recuerda entre ejecuciones; en un editor de poco alto la franja se achica hasta 210 sin cambiar el alto elegido.
- **FR-043** (RF-43): El mensaje de la franja DEBE desplazarse con una barra cuando no entra en su alto y empezar desde arriba al cambiar de commit; los demás datos NO DEBEN desplazarse: se ven enteros, un renglón por cada uno, con lo que no entra a lo ancho recortado y completo al pasar el cursor.

**Accesibilidad, comandos y ajustes**

- **FR-044** (RF-44): Con el foco en el mapa, `←` y `→` DEBEN seleccionar el padre (primer padre) y el hijo más cercano, `↑` y `↓` el commit más cercano del carril contiguo, `Enter` abrir los cambios y `+` y `−` acercar y alejar, manteniendo visible la selección; cada selección DEBE anunciarse a lectores de pantalla (hash corto, título y rama); botones, leyenda (con su estado) y campo de búsqueda DEBEN tener nombre accesible y alcanzarse con `Tab`. El paneo libre (click derecho y arrastre) y el cambio del alto de la franja (arrastre de su borde) son solo con mouse y no tienen alternativa por teclado: la navegación con flechas mantiene la selección a la vista.
- **FR-045** (RF-45): Las acciones principales DEBEN estar en la paleta de comandos con el prefijo `GitMap:` (Abrir carpeta…, Abrir mapa de un repositorio…, Refrescar, Ajustar vista, Restablecer zoom y centrar en HEAD, Buscar commit por hash, Ver cambios del commit seleccionado, Copiar hash del commit seleccionado y Cerrar todos los mapas); el menú contextual de una carpeta del Explorador DEBE ofrecer "GitMap: Abrir mapa aquí" (sujeto a FR-004) y el título de cada repositorio de Control de código fuente "GitMap: Abrir mapa".
- **FR-046** (RF-46): La extensión DEBE ofrecer el ajuste `gitmap.gitPath` para indicar el ejecutable de `git`; si está vacío usa el que expone la extensión Git integrada y, si no, el `git` del `PATH`.
- **FR-047** (RF-47): La franja del commit DEBE poder mostrarse en la pestaña "Detalle del commit" del panel inferior o dentro del editor, según `gitmap.detailsLocation` (`panel` por defecto, o `editor`); con `panel` el mapa ocupa todo el alto del editor y la pestaña muestra lo mismo que la franja para el commit seleccionado en el último mapa activo, y se revela sola, sin tomar el foco, la primera vez que se selecciona un commit en la sesión.
- **FR-048** (RF-48): Al pasar el mouse sobre la línea de una rama, el mapa DEBE mostrar una descripción emergente con su nombre completo; sobre un commit, su título; sobre un segmento sin rama, nada.
- **FR-049** (RF-49): El mapa DEBE dibujar sobre cada commit y merge una barra vertical tenue y, en el borde superior del área visible, la fecha DD/MM/AAAA y debajo la hora HH:MM, ralas con poco zoom y ausentes bajo el umbral de detalle; sin barra los commits ocultos y los nodos repetidos de `develop`.
- **FR-050** (RF-50): Un click en una rama de la vista "Ramas" DEBE seleccionar y centrar su primer commit propio (o su punta si no tiene) y mostrarla si estaba oculta; ocultar y mostrar se hace solo con su ojito.
- **FR-051** (RF-51): El diff de un commit se abre, según `gitmap.diffLocation`, en una pestaña del grupo del mapa (`tab`, por defecto) o en un grupo al costado (`beside`). (AC-77)
- **FR-052** (RF-52): Las líneas sin rama (ramas muertas) se dibujan en gris. (AC-78)
- **FR-053** (RF-53): Se infiere y dibuja la integración por *squash and merge* de una rama existente (árbol idéntico al de su punta). (AC-79)

### Key Entities *(include if feature involves data)*

- **Repositorio**: carpeta local raíz de un repositorio Git; tiene nombre, ruta completa y origen (del workspace o agregado manualmente); puede estar abierto en un mapa.
- **Mapa**: vista de un repositorio en una pestaña; guarda zoom, paneo, commit seleccionado, ramas ocultas y texto de búsqueda.
- **Commit**: nodo del historial con hash, título, mensaje, autor, coautores, fecha, padres, tipo (Commit, Merge, Revert) y línea a la que pertenece.
- **Rama / línea**: línea de desarrollo local con nombre, tipo, color y carril (propio o compartido); incluye la línea sin rama de un tramo mergeado.
- **Referencia**: etiqueta de rama, tag o `HEAD` asociada a un commit.
- **Arista**: conexión entre un commit y uno de sus padres; la de integración se distingue de la de continuidad.
- **Cambio de archivo**: archivo de texto modificado por un commit respecto a un padre, con nombre, carpeta y estado `A`, `M`, `D` o `R`.
- **Sesión**: repositorios agregados, mapas abiertos y alto de la franja, guardados fuera de los repositorios.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001** (RNF-04, AC-44): Con un repositorio local de 5.000 commits en disco SSD, al menos 19 de 20 aperturas completan el primer dibujo del mapa en menos de 1,5 s; en repositorios mayores, VS Code sigue respondiendo mientras se carga.
- **SC-002** (RNF-05, AC-45): Con 5.000 commits, durante 10 s de zoom y paneo continuos, al menos el 95 % de los cuadros se dibujan a 60 FPS o más.
- **SC-003** (RNF-06, AC-46): Con un archivo de texto de 5.000 líneas, al menos 19 de 20 aperturas del diff se completan en menos de 300 ms desde la acción de la persona.
- **SC-004** (RNF-03, RF-12, AC-16): Tras una sesión completa de uso, el estado del repositorio y el contenido de su `.git` no presentan ningún cambio, y no se crean archivos en los repositorios ni en `.vscode`.
- **SC-005** (RNF-01, AC-43): La extensión funciona sin diferencias funcionales en VS Code 1.90 o superior sobre Windows 10 y 11, macOS y Linux (x86_64 y arm64) y en ventanas remotas (WSL, SSH, Dev Containers, Codespaces).
- **SC-006** (RNF-02, AC-01): El 100 % de las funciones opera sin conexión; ningún dato de repositorios, rutas ni código sale del equipo, y la extensión no recolecta telemetría propia.
- **SC-007** (RNF-07, AC-14, AC-62): El 100 % de la sesión (repositorios agregados, mapas abiertos, alto de la franja) se recupera tras reiniciar VS Code sin crear archivos dentro de los repositorios ni de `.vscode`.
- **SC-008** (RNF-08, AC-68): Todos los textos de la interfaz aparecen en español o inglés según el idioma de VS Code (inglés si no está soportado).
- **SC-009** (RNF-09, AC-24, AC-64): La interfaz es legible en temas claro, oscuro y de alto contraste con contraste de texto de al menos 4,5:1 y de los colores de las ramas de al menos 3:1 contra el fondo del editor (FR-015), y todas las acciones del mapa, salvo el paneo libre y el cambio del alto de la franja (FR-044), se pueden realizar con teclado.
- **SC-010** (RNF-10, AC-69): La extensión no ejecuta configuración definida por el repositorio (diff externo, conversión de texto, monitor del sistema de archivos) y no se activa en Modo restringido hasta que se confía en el workspace.
- **SC-011** (RNF-11): La extensión no agrega tiempo al arranque de VS Code: solo se activa al abrir su vista, ejecutar uno de sus comandos o restaurar un mapa.
- **SC-012** (RF-18, AC-27): Tras un cambio externo en el repositorio (nuevo commit o cambio de rama), un mapa que está a la vista refleja el cambio en menos de 1 segundo desde que termina la operación.

## Assumptions

- Las personas usuarias tienen VS Code 1.90 o superior y `git` instalado; las versiones mínimas son un requisito firme: `git` 2.30 (2.45 para `reftable`) y VS Code 1.90.
- Los repositorios a visualizar son locales; el usuario actualiza sus ramas locales fuera de GitMap (por ejemplo con `git pull`) para reflejar cambios remotos.
- La maqueta `docs/design/GitMap-Linear-v5.html` define el aspecto del mapa y la franja; está en este repositorio (copiada del proyecto de escritorio) junto con dos capturas. Ante diferencias, vale el PRD.
- Los textos de esta especificación son los de la versión en español; la versión en inglés conserva su significado.
- Las tecnologías, bibliotecas y el stack concreto se definen en `/speckit-plan`, no en esta especificación.
- Queda fuera de alcance, y no se especifica aquí: búsqueda de commits por título, autor u otro dato distinto del hash; filtrado de commits y búsqueda de Pull Requests o ramas; ramas remotas; comparación de commits arbitrarios que no sean padre e hijo; un visualizador de diff propio, la vista combinada de merges y el contador de cambios por archivo; previsualización de binarios; selector de acento o tema propio y exportación del mapa como imagen o SVG; VS Code para la Web, workspaces virtuales y otros registros de extensiones; operaciones de escritura de Git; integración con plataformas cloud; cuentas, sincronización en la nube y telemetría.
