# Contrato: protocolo entre la extensión y el webview

**Feature**: [spec.md](../spec.md) | **Datos**: [data-model.md](../data-model.md) | **Research**: R6 y R7 en [research.md](../research.md)

Mensajes JSON por `webview.postMessage` en ambos sentidos. Cada mensaje tiene un campo `type`. El webview no ejecuta `git` ni accede al sistema de archivos: todo lo que necesita lo pide a la extensión. El contrato se versiona con `protocolVersion` (valor inicial `1`) en el mensaje `init`; ante una versión desconocida, el webview muestra "Sin datos" con un aviso en lugar de fallar.

## Extensión → webview

| `type` | Campos | Cuándo |
|--------|--------|--------|
| `init` | `protocolVersion`, `repo: { name, path }`, `theme: "light" \| "dark" \| "hc" \| "hc-light"`, `reduceMotion`, `stripHeight`, `l10n: { [clave]: texto }`, `state` (el estado guardado del webview, o nulo) | Al cargar el webview y tras un cambio de idioma o de tema |
| `status` | `status: "loading" \| "ready" \| "updating" \| "nodata"`, `reason?` (ver `NoData` en el modelo), `detail?` (por ejemplo, versiones requerida e instalada) | En cada transición de estado |
| `snapshot` | `seq`, `first` (booleano), `commits` (columnas), `edges` (columnas) | Uno o más bloques de hasta 5.000 commits |
| `snapshotEnd` | `seq`, `lines`, `lanes`, `refs`, `head`, `counts: { branches, commits }`, `recenterOnHead` (booleano) | Cierra la carga; el webview dibuja el primer cuadro |
| `commitDetail` | `hash`, `detail?` (ver `CommitDetail`), `error?` | Respuesta a `requestDetail` |
| `command` | `name: "fit" \| "reset" \| "find" \| "copyHash" \| "openChanges"` | Cuando el atajo o el comando de VS Code se resuelve en la extensión (por ejemplo, desde la paleta) |
| `setReduceMotion` | `value` | Cuando cambia `workbench.reduceMotion` |
| `ping` | `id` | Prueba de integración (opcional) |

Columnas de `commits` (arreglos paralelos del mismo largo): `hash`, `x`, `lane`, `lineId`, `kind` (`0` commit, `1` merge, `2` revert), `time`, `subject`, `parents` (índices dentro del snapshot, o `-1` si el padre no está disponible), `ghostOf` (índice o `-1`). Columnas de `edges`: `from`, `to`, `kind` (`0` primer padre, `1` integración), `ghost`.

Reglas:

- Los bloques `snapshot` se aplican en orden de `seq`; el webview solo dibuja tras `snapshotEnd`.
- Un `snapshot` con `first: true` reemplaza el anterior; el estado de vista (zoom, paneo, selección) se conserva y se vuelve a validar contra los commits nuevos.
- Si `recenterOnHead` es verdadero (el mapa se actualizó), el webview conserva el zoom y centra la vista en `HEAD` o en el commit más reciente (FR-009).

## Webview → extensión

| `type` | Campos | Efecto |
|--------|--------|--------|
| `ready` | `protocolVersion` | El webview terminó de cargar; la extensión responde con `init` y los datos |
| `requestDetail` | `hash` | La extensión lee el detalle y responde con `commitDetail` |
| `selectCommit` | `hash` o nulo | Actualiza la vista "Cambios del commit" y el contexto del último mapa activo (FR-025) |
| `openChanges` | `hash` | Revela la vista y abre el primer diff (FR-025) |
| `copyHash` | `hash` | Copia el hash completo al portapapeles de VS Code |
| `refresh` | (ninguno) | Relee el repositorio (FR-019) |
| `openGitSettings` | (ninguno) | Abre el ajuste `gitmap.gitPath`; lo envía el botón del estado "Sin datos" cuando `git` no se encuentra o es anterior a 2.30 (FR-006) |
| `setStripHeight` | `height` | Guarda el alto en `globalState` (FR-042) |
| `viewState` | `state` | Opcional: copia del estado para el serializador de paneles |
| `rendered` | `ms`, `commits` | Medición del primer dibujo (pruebas AC-44) |
| `log` | `level`, `message` | Diagnóstico al canal de salida, sin rutas ni datos del usuario |

## Garantías

- El webview valida todos los campos de entrada (tipos, rangos y longitudes) antes de usarlos.
- La extensión valida los hashes recibidos contra el snapshot antes de ejecutar cualquier lectura de `git`; el webview nunca envía rutas ni argumentos de `git`.
- Ningún mensaje transporta código ejecutable ni URLs externas.

## Pruebas del contrato

- Pruebas unitarias de los validadores de cada mensaje con entradas válidas, truncadas y hostiles.
- Prueba de integración: abrir un mapa y comprobar la secuencia `ready` → `init` → `status(loading)` → `snapshot*` → `snapshotEnd` → `status(ready)`.
