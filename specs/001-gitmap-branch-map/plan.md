# Implementation Plan: GitMap para VS Code — Mapa interactivo de ramas Git locales

**Branch**: `001-gitmap-branch-map` | **Date**: 2026-12-01 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/001-gitmap-branch-map/spec.md`

## Summary

Extensión de VS Code, de solo lectura y sin dependencias de ejecución, que dibuja el mapa horizontal de ramas locales de un repositorio Git en un editor (webview con Canvas 2D), lo hace navegable con zoom y paneo, y muestra el detalle de cada commit en una franja bajo el mapa y sus cambios en el editor de diferencias nativo de VS Code.

Enfoque técnico (detalle y alternativas en [research.md](research.md)):

- **Tres destinos de compilación** con esbuild: la extensión (proceso *extension host*, Node), un *worker thread* de Node que lee `git` y calcula el layout fuera del hilo principal de la extensión, y el webview (navegador, sin frameworks).
- **Lectura Git** ejecutando el binario `git` con `child_process.spawn`, solo con una lista cerrada de subcomandos de lectura, `GIT_OPTIONAL_LOCKS=0` y sin diff externo, `textconv`, `fsmonitor` ni firma de logs. El contenido de los diffs se obtiene con `git cat-file blob <oid>`, que no aplica filtros.
- **Mapa** en `canvas` con recorte por viewport, nivel de detalle por zoom y una capa accesible paralela (región `aria-live`, controles DOM). El layout (carriles, colores por tipo, nodos repetidos de `develop`) se calcula en el worker y se envía al webview en bloques columnares.
- **Vistas nativas**: `TreeView` para "Repositorios" y "Cambios del commit", diff con `vscode.diff` y un `TextDocumentContentProvider` de solo lectura.
- **Sesión**: `WebviewPanelSerializer` más `webview.setState`, y `globalState` para los repositorios agregados y el alto de la franja (una lista por entorno, porque el almacenamiento de una extensión remota vive en el equipo remoto).
- **Calidad**: pruebas unitarias del parseo, del layout y de la lógica del webview con Vitest; pruebas de integración con `@vscode/test-cli`; pruebas de rendimiento (AC-44 a AC-46) con generadores de repositorios y un arnés de navegador.

## Technical Context

**Language/Version**: TypeScript 5.x en modo estricto (`strict`, `noUncheckedIndexedAccess`), objetivo ES2022. Extension host sobre Node 20 (el que incluye VS Code 1.90) y webview sobre el Chromium de VS Code.

**Primary Dependencies**: ninguna de ejecución (solo la API de VS Code y el `git` del usuario). Desarrollo: `typescript`, `esbuild`, `jsdom`, `tsx`, `@types/vscode` (1.90), `@types/node` (20), `vitest`, `@vscode/test-cli`, `@vscode/test-electron`, `mocha`, `@vscode/vsce`, `@vscode/l10n-dev`, `eslint` con `typescript-eslint`, `prettier` y `playwright` (solo el arnés de rendimiento del webview). Versiones: las estables vigentes al implementar, fijadas en el lockfile.

**Storage**: `ExtensionContext.globalState` (repositorios agregados y alto de la franja) y el estado del webview de VS Code (zoom, paneo, selección, ramas ocultas, búsqueda). Ningún archivo propio dentro de repositorios, de `.vscode` ni del disco del usuario.

**Testing**: Vitest (unitarias: parseo de `git`, layout, lógica del webview), `@vscode/test-cli` + `@vscode/test-electron` con Mocha (integración en un VS Code real), generador de repositorios con `git fast-import` y arnés de rendimiento (integración para AC-44 y AC-46, navegador para AC-45).

**Target Platform**: VS Code 1.90 o superior en Windows 10/11, macOS y Linux (x86_64 y arm64) y en entornos remotos (WSL, SSH, Dev Containers, Codespaces) como extensión de workspace. Sin soporte para VS Code para la Web ni workspaces virtuales.

**Project Type**: extensión de VS Code (un único paquete con tres destinos de compilación: `extension`, `worker` y `webview`).

**Performance Goals**: primer dibujo de 5.000 commits en menos de 1,5 s (p95, AC-44); zoom y paneo a 60 FPS o más (p95, AC-45); diff de 5.000 líneas en menos de 300 ms (p95, AC-46); reflejo de un cambio externo en menos de 1 s (SC-012); sin bloquear el *extension host* ni el webview en repositorios mayores.

**Constraints**: solo lectura estricta; 100 % local y offline, sin telemetría y con CSP estricta; no ejecutar configuración del repositorio; solo APIs públicas y estables de VS Code; sin dependencias de ejecución; textos en español e inglés; legible en temas claro, oscuro y de alto contraste.

**Scale/Scope**: objetivo medido de 5.000 commits; sin límite fijo (10.000 o más se leen completos); diseño para unos 100.000 commits con carga más lenta pero sin bloquear la interfaz; 11 historias de usuario, 46 requisitos funcionales.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principio | Evaluación previa a la investigación | Evaluación posterior al diseño |
|-----------|--------------------------------------|--------------------------------|
| I. Solo lectura estricta | Pasa: lista cerrada de subcomandos, `GIT_OPTIONAL_LOCKS=0`, persistencia en VS Code | Pasa: [git-commands.md](contracts/git-commands.md) fija la lista; una regla de lint prohíbe APIs de escritura de archivos en `src/`; el contenido de los diffs es virtual (no se guarda) |
| II. 100 % local y offline | Pasa: sin dependencias de ejecución ni red | Pasa: CSP con `default-src 'none'` y nonce; recursos solo desde `dist/webview`; sin telemetría |
| III. Sin ejecutar configuración del repo | Pasa: `-c` de endurecimiento, `--no-ext-diff`, `--no-textconv`, `cat-file blob` | Pasa: además `log.showSignature=false`, sin `safe.directory` y `untrustedWorkspaces.supported: false` |
| IV. Rendimiento sin bloquear | Pasa con riesgo: el *extension host* se comparte con otras extensiones | Pasa: lectura y layout en un `worker_threads`, `git` como proceso hijo y webview con recorte por viewport |
| V. Solo APIs públicas y estables | Pasa: `vscode.diff`, `TreeView`, `WebviewPanelSerializer`, API de la extensión Git integrada (opcional) | Pasa: sin APIs propuestas ni comandos internos; los colores `gitDecoration.*` se validan en el arranque manual |
| VI. Interfaz accesible y adaptada al tema | Pasa con excepción documentada | Pasa con la excepción de Complexity Tracking (paneo y alto de la franja solo con mouse) |
| VII. Alcance acotado al PRD | Pasa: cada requisito trazado a FR/SC | Pasa: el plan no agrega funciones; los supuestos del plan están en [research.md](research.md) R16 |
| VIII. Preguntar antes de inventar | Pasa con supuestos | Pasa: los vacíos del checklist `pre-plan.md` que no estaban resueltos se resolvieron con valores por defecto documentados en R16, confirmados en parte en `/speckit-clarify` (ver R16); quedan cuatro supuestos provisorios |
| IX. Tests antes de integrar | Pasa: estrategia de pruebas definida | Pasa: las tareas deberán ordenar las pruebas antes de cada historia; prueba de solo lectura (AC-16) por cada cambio que toque la lectura |

Resultado: sin violaciones sin justificar. Una excepción consciente al Principio VI figura en Complexity Tracking.

## Project Structure

### Documentation (this feature)

```text
specs/001-gitmap-branch-map/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 output (/speckit-plan command)
├── data-model.md        # Phase 1 output (/speckit-plan command)
├── quickstart.md        # Phase 1 output (/speckit-plan command)
├── contracts/           # Phase 1 output (/speckit-plan command)
│   ├── vscode-contributions.md
│   ├── webview-protocol.md
│   └── git-commands.md
└── tasks.md             # Phase 2 output (/speckit-tasks command - NOT created by /speckit-plan)
```

### Source Code (repository root)

```text
package.json                  # manifiesto de la extensión (contribuciones, activación, engines)
package.nls.json              # textos del manifiesto (inglés)
package.nls.es.json           # textos del manifiesto (español)
l10n/
└── bundle.l10n.es.json       # textos de runtime en español (la fuente en inglés está en el código)
tsconfig.json
esbuild.config.mjs            # tres destinos: extension, worker, webview
eslint.config.mjs
.prettierrc.json
vitest.config.ts
.vscode-test.mjs              # configuración de @vscode/test-cli
.vscodeignore

src/
├── extension.ts              # activate/deactivate y cableado
├── shared/                   # tipos y protocolo compartidos (sin dependencia de vscode)
│   ├── types.ts
│   ├── protocol.ts
│   └── log.ts                # registro sin rutas ni datos del usuario (sin dependencia de vscode)
├── git/                      # todo lo que ejecuta git (único lugar con child_process)
│   ├── runner.ts             # spawn, lista cerrada, entorno y flags de endurecimiento
│   ├── locate.ts             # gitmap.gitPath, git.path, PATH
│   ├── version.ts            # `git --version` y mínimos
│   ├── history.ts            # `git log` en flujo
│   ├── refs.ts               # for-each-ref, HEAD, formato de referencias
│   ├── commit-detail.ts      # detalle bajo demanda de un commit
│   ├── changes.ts            # diff-tree (estados y numstat)
│   ├── blob.ts               # cat-file blob
│   └── parse/                # parsers puros (log, refs, detail, changes), con pruebas unitarias
├── graph/                    # layout puro, ejecutable en el worker
│   ├── lines.ts              # asignación de commits a ramas y tramos
│   ├── lanes.ts              # carriles propios y filas compartidas
│   ├── layout.ts
│   ├── branch-kind.ts        # tipo de rama y color lógico por nombre
│   └── worker.ts             # punto de entrada del worker
├── repos/
│   ├── repo-store.ts         # lista de agregados (globalState)
│   ├── discovery.ts          # workspace y API de la extensión Git integrada
│   ├── validate.ts           # reglas de RF-04
│   └── path-key.ts           # clave normalizada de ruta (RF-05)
├── views/
│   ├── repositories-view.ts
│   ├── changes-view.ts
│   └── decorations.ts        # letras y colores A, M, D, R
├── map/
│   ├── map-panel.ts          # un panel por repositorio
│   ├── map-serializer.ts
│   ├── map-serializer.ts     # mapas abiertos y restauración (WebviewPanelSerializer)
│   ├── html.ts               # HTML con CSP y nonce
│   └── commit-service.ts     # carga, actualización y detalle
├── diff/
│   ├── blob-provider.ts      # TextDocumentContentProvider de solo lectura
│   └── open-diff.ts
├── watch/
│   ├── ref-watcher.ts
│   └── debounce.ts
├── commands/
│   └── index.ts
├── l10n/
│   └── strings.ts            # recolección de textos para el webview
└── webview/                  # se ejecuta en el navegador del webview
    ├── main.ts
    ├── canvas-renderer.ts
    ├── viewport.ts           # zoom, paneo, ajuste, límites
    ├── floating-control.ts   # control flotante de zoom y restablecer
    ├── hit-test.ts
    ├── lod.ts                # nivel de detalle por zoom
    ├── theme.ts              # variables del tema y paletas por tipo de tema
    ├── legend.ts
    ├── strip.ts              # franja del commit y su redimensionado
    ├── search.ts
    ├── keyboard.ts
    ├── a11y.ts               # región aria-live y nombres accesibles
    ├── state.ts              # estado persistido del webview
    └── styles.css

tests/
├── unit/                     # Vitest: parse, graph, webview (lógica pura)
├── integration/              # @vscode/test-cli: apertura, sesión, diffs, solo lectura
├── perf/                     # AC-44, AC-45 (arnés y snapshot en harness/) y AC-46
└── fixtures/                 # generadores de repositorios con git fast-import
```

**Structure Decision**: un único paquete de extensión con tres destinos de compilación. La separación `src/git` (única que ejecuta procesos), `src/graph` y `src/shared` (sin dependencia de `vscode`) permite probar con Vitest la lectura y el layout sin abrir VS Code, y aplicar a `src/git` la regla de que solo allí se usa `child_process`. `src/webview` no importa módulos de `vscode` ni de Node.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Principio VI: el paneo libre y el cambio del alto de la franja solo se hacen con mouse, sin alternativa por teclado (spec FR-044, SC-009) | Decisión explícita en la clarificación de la sesión 2026-12-01: la navegación con flechas mantiene la selección a la vista | Atajos de teclado para mover la vista y comandos para el alto de la franja: se rechazaron al aclarar la spec. Si se reabre, es un cambio de spec (CHK034 y CHK035 de `pre-plan.md`), no del plan |
| Tres destinos de compilación (extensión, worker, webview) en lugar de uno | El Principio IV exige no bloquear el *extension host* compartido con otras extensiones, y el webview corre en otro entorno | Un solo bundle con el cálculo en el *extension host*: se rechazó porque con cientos de miles de commits bloquearía a otras extensiones |
| `playwright` como dependencia de desarrollo para el rendimiento del webview | AC-45 (60 FPS) solo se puede medir en un navegador real con el bundle del webview | Medir dentro de VS Code: el entorno de pruebas no expone el webview ni sus cuadros |
