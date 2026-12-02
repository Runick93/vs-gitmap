# Contrato: comandos de `git` permitidos

**Feature**: [spec.md](../spec.md) | **Research**: R2, R3 y R10 en [research.md](../research.md)

Este contrato fija lo único que la extensión puede ejecutar. Lo aplica `src/git/runner.ts` (Principios I y III de la constitución) y lo verifica una prueba unitaria: cualquier subcomando fuera de esta lista se rechaza antes de lanzar el proceso.

## Invocación común

- Ejecutable: el resuelto por `gitmap.gitPath`, luego `git.path` de la extensión Git integrada y luego `git` en el `PATH`.
- Sin shell (`spawn` con arreglo de argumentos); `cwd` es la carpeta del repositorio.
- Prefijo fijo: `--no-pager --no-optional-locks -c core.fsmonitor=false -c core.quotepath=off -c log.showSignature=false -c gc.auto=0 -c maintenance.auto=false -c color.ui=never`.
- Entorno: `GIT_OPTIONAL_LOCKS=0`, `GIT_TERMINAL_PROMPT=0`, `GIT_PAGER=cat`; no se define `GIT_EXTERNAL_DIFF`.
- Prohibido: `safe.directory`, cualquier opción `-c` que escriba o amplíe permisos, y cualquier subcomando que modifique el repositorio, el índice o la configuración.

## Lista cerrada

| Uso | Comando | Notas |
|-----|---------|-------|
| Versión | `git --version` | Se compara con el mínimo 2.30 (FR-006) |
| Raíz y formato | `git rev-parse --show-toplevel --git-dir --git-common-dir` | Valida RF-04, *worktrees* y submódulos |
| Formato de referencias | `git rev-parse --show-ref-format` | Solo con `git` 2.45 o superior; antes se asume `files` |
| `HEAD` | `git rev-parse HEAD` y `git symbolic-ref -q HEAD` | `HEAD` suelto: el segundo comando falla |
| Referencias | `git for-each-ref refs/heads refs/tags --format=%(refname)%00%(objectname)%00%(*objectname)` | Resuelve tags anotados con el tercer campo |
| Historial | `git log --topo-order -z --branches HEAD --format=%H%x1f%P%x1f%ct%x1f%T%x1f%s` | `%T` (árbol) sirve para inferir los squash (RF-53). Se lee en flujo; sin límite de cantidad |
| Detalle | `git show -s --no-show-signature --format=%H%x1f%an%x1f%ae%x1f%ct%x1f%P%x1f%B <hash>` | A demanda al seleccionar; `%P` da el hash corto de cada padre aunque no esté en el mapa |
| Estados | `git diff-tree -r -M -z --raw --no-ext-diff --no-textconv <padre> <hash>` | `--root --no-commit-id <hash>` para el commit inicial |
| Binarios | `git diff-tree -r -M -z --numstat --no-ext-diff --no-textconv <padre> <hash>` | `-` en ambas columnas indica binario |
| Padres | `git show -s --format=%s%x1f%P <hash>` y `git log --no-walk=unsorted --format=%H%x1f%h%x1f%s <padres>` | Título del commit y, para el selector de padre, hash corto y título de cada padre |
| Contenido | `git cat-file blob <oid>` | No aplica filtros ni `textconv`; el `oid` sale de la salida `--raw` |
| Tamaño (opcional) | `git cat-file -s <oid>` | Solo informativo |

## Salidas y errores

- Código de salida distinto de cero o error al lanzar: se traduce a una razón de `NoData` o a un aviso, nunca a una excepción sin capturar.
- `stderr` se registra solo en el canal de salida de la extensión y sin rutas completas fuera de la del repositorio (CHK033).
- Tiempo de espera: lecturas de historial sin tope (se cancelan al cerrar el mapa); lecturas puntuales (`show`, `diff-tree`, `cat-file`) con un tope de 30 s, tras el cual la franja o la lista lo avisan.

## Pruebas del contrato

- Prueba unitaria: la lista se comprueba contra la tabla; cualquier otro subcomando lanza error.
- Prueba unitaria: el prefijo y el entorno están presentes en todas las invocaciones.
- Prueba de integración (AC-16): instantánea de `.git` y del árbol de trabajo antes y después de usar la extensión.
