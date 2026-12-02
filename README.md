# GitMap para VS Code

Extensión de VS Code, **de solo lectura**, que dibuja el mapa horizontal de las ramas locales de un
repositorio Git. Permite recorrerlo con zoom y paneo, inspeccionar cada commit y ver sus cambios con
el editor de diferencias nativo de VS Code.

## Qué hace

- **Mapa de ramas:** una línea por rama, con carriles propios para `main`, `develop` y la rama de
  trabajo, merges, tags, `HEAD` y una leyenda de colores.
- **Zoom y paneo:** rueda del mouse para acercar, click derecho y arrastre para mover, `Ctrl+0` para
  volver a `HEAD`, "Ajustar vista" para ver todo.
- **Detalle del commit:** hash, tipo, autor, fecha, mensaje, ramas y padres del commit seleccionado, en la pestaña **Detalle del commit** del panel inferior, para que el mapa y el diff conserven todo el alto. Con el ajuste `gitmap.detailsLocation` en `editor` vuelve a ser una franja dentro del mapa.
- **Cambios del commit:** vista de árbol con los archivos de texto del commit; cada archivo abre su
  diff nativo. En un merge se elige con qué padre comparar.
- **Varios repositorios:** los de la carpeta de trabajo aparecen solos y se pueden agregar otros con
  "Abrir carpeta". Cada repositorio tiene su pestaña, y la sesión se recupera al reiniciar.
- **Siempre al día:** el mapa se actualiza solo cuando cambia el repositorio (un commit o un cambio de
  rama desde una terminal), y también con "Refrescar".
- **Diff en pestaña:** el diff de un commit se abre en una pestaña del mismo grupo que el mapa y usa todo el ancho; con `gitmap.diffLocation` en `beside` se abre en un grupo al costado.
- **Ocultar ramas y buscar:** cada rama de la vista **Ramas** (con su color y un ojito) se oculta y se muestra con el ojito, y un click en la fila lleva al origen de la rama; el mapa no tiene chips que lo tapen, muestra barras con fecha y hora sobre los commits, el nombre de la rama al pasar el mouse y un anillo de selección del color de la rama; el campo de búsqueda
  encuentra un commit por el comienzo de su hash (`Ctrl+F`).
- **Teclado y accesibilidad:** las flechas recorren el grafo, `Enter` abre los cambios, `+` y `−`
  hacen zoom, y cada selección se anuncia a los lectores de pantalla.
- **Español e inglés**, con el tema de VS Code (claro, oscuro y alto contraste).

## Instalación

Desde un archivo `.vsix`:

```powershell
code --install-extension gitmap-0.0.1.vsix
```

Requiere VS Code 1.90 o superior y `git` 2.30 o superior (2.45 o superior para repositorios con
`reftable`). Es una extensión de *workspace*: en WSL, SSH y Dev Containers corre del lado remoto y
usa el `git` de ese entorno.

## Uso

1. Abrí la vista **GitMap** de la barra de actividad.
2. Elegí un repositorio de la lista, o usá **GitMap: Abrir carpeta…** para agregar uno.
3. Hacé click en un commit para inspeccionarlo; doble click, `Enter` o "Ver cambios" para abrir sus
   cambios.

En la paleta de comandos (`GitMap:`): Abrir carpeta…, Abrir mapa de un repositorio…, Refrescar,
Ajustar vista, Restablecer zoom y centrar en `HEAD`, Buscar commit por hash, Ver cambios del commit
seleccionado, Copiar hash del commit seleccionado y Cerrar todos los mapas. En el Explorador, el
menú de una carpeta ofrece **GitMap: Abrir mapa aquí**, y en Control de código fuente el título de
cada repositorio ofrece **GitMap: Abrir mapa**.

### Ajustes

| Ajuste           | Descripción                                                                                                                              |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `gitmap.detailsLocation` | Dónde se muestra el detalle del commit: `panel` (por defecto) o `editor`. Rige para los mapas que se abren o se actualizan después de cambiarlo. |
| `gitmap.gitPath` | Ejecutable de `git`. Vacío: usa `git.path` de la extensión Git integrada y, si no, el `git` del `PATH`. Alcance `machine-overridable`. |

## Garantía de solo lectura

GitMap **nunca escribe** en el repositorio, en su `.git` ni en `.vscode`.

- Solo ejecuta comandos de lectura de `git`, de una lista cerrada, siempre con
  `GIT_OPTIONAL_LOCKS=0`, y con el diff externo, `textconv` y `core.fsmonitor` desactivados, para que
  abrir un repositorio no confiable no ejecute código.
- No hay red ni telemetría: el mapa se dibuja con recursos empaquetados y una política de seguridad
  de contenido estricta.
- Lo que recuerda (lista de repositorios, alto de la franja, vista de cada mapa) va en el
  almacenamiento de VS Code, nunca en archivos del repositorio.
- No se activa en Modo restringido.
- Cada prueba de integración que abre un repositorio comprueba que `.git` y el árbol de trabajo
  quedan idénticos (AC-16).

## Desarrollo

Es un proyecto de TypeScript sin dependencias de ejecución. Los requisitos viven en
`docs/PRD.md`, los principios en
`.specify/memory/constitution.md` y la especificación, el plan y las
tareas en `specs/001-gitmap-branch-map/`. Las reglas para
colaborar están en `AGENTS.md`.

```powershell
npm ci
npm run build
npm run lint
npm run typecheck
npm run test:unit
npm run test:integration
npm run test:perf
npm run package
```

Para depurar, abrí la carpeta en VS Code y pulsá `F5`.
