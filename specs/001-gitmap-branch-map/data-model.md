# Data Model: GitMap para VS Code

**Feature**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Research**: [research.md](research.md)

Las entidades de la spec (Repositorio, Mapa, Commit, Rama/línea, Referencia, Arista, Cambio de archivo, Sesión) se describen aquí con sus campos, reglas y transiciones. Los tipos son lógicos; la forma de transporte entre procesos está en [contracts/webview-protocol.md](contracts/webview-protocol.md). Todo lo persistente va en el almacenamiento de VS Code (nunca en archivos del repositorio).

## Repositorio (`Repo`)

Carpeta local raíz de un repositorio Git.

| Campo | Tipo | Regla |
|-------|------|-------|
| `path` | cadena | Ruta absoluta de la carpeta raíz, tal como se eligió |
| `key` | cadena | Clave de identidad: `realpath.native`, sin barras finales y en minúsculas en Windows y macOS (FR-005) |
| `name` | cadena | Nombre de la carpeta; no es único |
| `source` | `"workspace"` o `"added"` | Los `added` se guardan en `globalState` y se pueden quitar (FR-007) |
| `gitDirKind` | `"dir"` o `"file"` | `.git` directorio, o archivo en *worktrees* y submódulos (FR-004) |
| `refFormat` | `"files"` o `"reftable"` | `reftable` solo se admite con `git` 2.45 o superior (FR-006) |

Reglas:

- Dos `Repo` con la misma `key` son el mismo repositorio: no se duplican en la lista ni en los mapas abiertos.
- Un `Repo` válido contiene `.git` directamente; una subcarpeta de un repositorio se rechaza.
- La lista de `added` es por entorno (local o remoto) y compartida entre las ventanas del mismo entorno.

## Mapa (`MapPanel` y `MapViewState`)

Un editor por repositorio (como máximo uno por `key`).

| Campo | Tipo | Dónde vive |
|-------|------|------------|
| `repoKey` | cadena | Extensión y estado del webview |
| `status` | `MapStatus` (ver transiciones) | Extensión; se muestra en el pie |
| `snapshot` | `Snapshot` | Caché de la extensión mientras el panel existe |
| `view.zoom` | número entre 0,10 y 4,00 | Estado del webview (FR-021) |
| `view.panX`, `view.panY` | números | Estado del webview |
| `view.selected` | hash o nulo | Estado del webview |
| `view.hiddenBranches` | lista de nombres de rama | Estado del webview |
| `view.search` | cadena | Estado del webview |
| `stale` | booleano | Extensión: hay cambios pendientes de leer en un mapa oculto |

Transiciones de `status`:

```text
Loading ──ok──────────────▶ Ready
Loading ──sin datos───────▶ NoData(reason)
Ready ──cambio externo / Refrescar──▶ Updating ──ok──▶ Ready
Updating ──fallo──▶ Ready (último mapa válido, con aviso)
NoData ──cambio externo / Refrescar──▶ Updating ──ok──▶ Ready
Ready (oculto) ──cambio externo──▶ stale = true ──al mostrarse──▶ Updating
```

Razones de `NoData(reason)`: `empty` (sin commits), `corrupt` (dañado o ilegible), `missing` (carpeta eliminada), `gitNotFound`, `gitTooOld(required, installed)`, `reftableUnsupported`, `unsafeDirectory`.

## Commit

| Campo | Tipo | Notas |
|-------|------|-------|
| `hash` | cadena de 40 o 64 caracteres | Identidad del commit |
| `short` | cadena | Primeros 7 caracteres |
| `parents` | lista de hashes | 0 para el inicial, 2 o más para merges |
| `committerTime` | entero (segundos) | Base de "commit más reciente" (FR-023) |
| `subject` | cadena | Título; se usa para el *tooltip*, `Revert "` y los merges de `develop` |
| `kind` | `"commit"`, `"merge"` o `"revert"` | Derivado: 2 o más padres es merge; título que empieza con `Revert "` es revert |
| `x` | entero | Rango en el orden topológico (0 es el más antiguo) |
| `lane` | entero | Fila vertical asignada por el layout |
| `lineId` | entero | Línea de desarrollo a la que pertenece |
| `ghostOf` | hash o nulo | En el carril de `develop`, el commit real que repite (FR-015) |

Reglas: el orden `x` respeta padre antes de hijo (los padres tienen `x` menor); un commit se dibuja en una sola línea salvo el nodo repetido de `develop`, que no cuenta como commit adicional; "commit más reciente" es el de mayor `committerTime` y, con empate, el de mayor `x`.

## Detalle de commit (`CommitDetail`)

Se lee bajo demanda y se guarda en una caché pequeña por repositorio.

| Campo | Tipo |
|-------|------|
| `hash` | cadena |
| `authorName`, `authorEmail` | cadena |
| `committerTime` | entero |
| `message` | cuerpo completo (título y cuerpo) |
| `bulletLines` | derivado: líneas del cuerpo que empiezan con `- ` o `* ` |
| `coAuthors` | lista de `Nombre <email>` (líneas `Co-authored-by:`, fuera del cuerpo mostrado) |
| `parents` | lista de `{ short, available }` (`available` falso si no está en el mapa) |

Estados de lectura: `known` (lo que ya tiene el mapa) → `loaded` → `failed` (la franja lo avisa).

## Línea y carril (`Line`, `Lane`)

| Campo | Tipo | Notas |
|-------|------|-------|
| `Line.id` | entero | |
| `Line.branch` | nombre de rama o nulo | Nulo para tramos mergeados sin rama |
| `Line.kind` | `main`, `develop`, `feature`, `fix`, `other`, `head`, `unnamed` | Deriva del nombre (FR-015) |
| `Line.colorKey` | `blue`, `green`, `yellow`, `red`, `violet`, `pink`, `grey` | La paleta real depende del tipo de tema |
| `Line.lane` | entero | Carril propio o fila compartida |
| `Lane.own` | booleano | Verdadero para `main`, `master`, `develop`, rama prioritaria y `HEAD` suelto |
| `Lane.label` | cadena o nulo | Nombre al final del carril; solo en los propios |

Reglas: los carriles propios no se comparten; una fila compartida contiene tramos que no se solapan en `x`; el color reservado para integraciones no se usa en ninguna línea; dos líneas de un mismo tipo comparten color.

## Referencia (`Ref`)

| Campo | Tipo |
|-------|------|
| `name` | nombre de la rama o del tag |
| `kind` | `branch`, `tag` o `head` |
| `target` | hash del commit al que apunta (los tags anotados se resuelven al commit) |
| `isHead` | booleano |

`HEAD` se informa como `{ detached: boolean, branch?: string, target: hash }`. Las ramas remotas no se leen (FR-013).

## Arista (`Edge`)

| Campo | Tipo | Notas |
|-------|------|-------|
| `from` | índice del hijo | |
| `to` | índice del padre | |
| `kind` | `"first"` o `"merge"` | `merge` para padres distintos del primero (discontinua, con flecha, color de integración) |
| `ghost` | booleano | Verdadero para la línea verde del nodo repetido de `develop` |

## Snapshot del historial (`Snapshot`)

Resultado de leer y distribuir un repositorio; es inmutable y se reemplaza entero en cada actualización.

| Campo | Tipo |
|-------|------|
| `commits` | lista ordenada por `x` |
| `edges` | lista de aristas |
| `lines` y `lanes` | tablas de líneas y carriles |
| `refs` | lista de referencias y `HEAD` |
| `counts` | `{ branches, commits }` (para el pie, FR-037) |
| `truncated` | siempre falso (no hay límite fijo, FR-013) |

## Cambio de archivo (`ChangedFile`)

| Campo | Tipo | Notas |
|-------|------|-------|
| `path` | cadena | Ruta en el commit |
| `oldPath` | cadena o nulo | Solo en renombrados |
| `status` | `A`, `M`, `D` o `R` | |
| `oldOid`, `newOid` | cadena | Para leer cada lado con `cat-file blob` |
| `binary` | booleano | Se descarta de la lista (FR-030) |

Reglas: solo se muestran archivos de texto; los submódulos no se listan y los cambios solo de permisos tampoco (R16 de [research.md](research.md)); un commit inicial se compara con el árbol vacío; en un merge, la lista depende del padre elegido (el primero por defecto).

## Sesión y almacenamiento (`Persisted`)

| Clave | Dónde | Contenido |
|-------|-------|-----------|
| `gitmap.addedRepos` | `globalState` | Lista de rutas de repositorios agregados manualmente |
| `gitmap.stripHeight` | `globalState` | Alto de la franja (entero entre 210 y el máximo permitido; valor inicial 240) |
| estado del webview | `setState` y serializador de paneles | `repoKey`, `zoom`, `panX`, `panY`, `selected`, `hiddenBranches`, `search` |
| `gitmap.gitPath` | configuración de usuario (alcance `machine-overridable`) | Ruta del ejecutable de `git` |

Reglas: nada se guarda dentro de repositorios ni de `.vscode`; el alto de la franja es uno solo para todos los repositorios; "Quitar de la lista" borra la ruta de `gitmap.addedRepos` y cierra el mapa de ese repositorio.
