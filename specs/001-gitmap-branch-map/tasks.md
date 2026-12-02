---

description: "Lista de tareas de GitMap para VS Code — Mapa interactivo de ramas Git locales"
---

# Tasks: GitMap para VS Code — Mapa interactivo de ramas Git locales

**Input**: Design documents from `/specs/001-gitmap-branch-map/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: SOLICITADOS. Cada historia empieza con sus pruebas (unitarias con Vitest, de integración en un VS Code real con `@vscode/test-electron`/`@vscode/test-cli`, de solo lectura AC-16 y de rendimiento AC-44, AC-45 y AC-46), que se escriben antes de la implementación y deben fallar primero (constitución, Principio IX).

**Organization**: Las tareas se agrupan por historia de usuario para implementar y probar cada una por separado, en orden de prioridad (P1, luego P2 y P3).

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Se puede ejecutar en paralelo (archivos distintos, sin dependencias pendientes)
- **[Story]**: Historia de la spec (US1 a US11)
- Todas las rutas son relativas a la raíz del repositorio y siguen la estructura de [plan.md](plan.md)
- Los campos con restricciones del modelo de datos se citan como `data-model.md` + `Entidad.campo`; la regla canónica está en [data-model.md](data-model.md) y no se repite aquí

## Path Conventions

- Proyecto único (extensión de VS Code): `src/` y `tests/` en la raíz, con tres destinos de compilación (`extension`, `worker`, `webview`)
- `src/shared`, `src/git/parse` y `src/graph` no importan `vscode`; `src/webview` no importa `vscode` ni módulos de Node

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Inicialización del proyecto y herramientas

- [X] T001 Crear `package.json` en `package.json` con `name: gitmap`, `engines.vscode ^1.90.0`, `extensionKind: ["workspace"]`, `main: ./dist/extension.js`, `l10n: ./l10n`, sin dependencias de ejecución y con los scripts de AGENTS.md (`build`, `lint`, `typecheck`, `test:unit`, `package`; `test:integration` ejecuta `vscode-test`; `test:perf` ejecuta `vscode-test --label perf` para AC-44 y AC-46 dentro de VS Code y después `playwright test --config tests/perf/playwright.config.ts` para AC-45 en un navegador; `fixtures` ejecuta `tsx tests/fixtures/cli.ts`) (todavía sin `capabilities`: las agrega la fase de US11)
- [X] T002 [P] Crear `tsconfig.json` en `tsconfig.json` con `strict`, `noUncheckedIndexedAccess` y objetivo ES2022, más proyectos separados para `src/webview` (sin tipos de Node ni de `vscode`) y para el resto
- [X] T003 [P] Crear `esbuild.config.mjs` en `esbuild.config.mjs` con los tres destinos: `src/extension.ts` a CommonJS con `vscode` externo, `src/graph/worker.ts` a CommonJS y `src/webview/main.ts` a IIFE con `styles.css`, salida en `dist/`
- [X] T004 [P] Crear la configuración base de ESLint y Prettier en `eslint.config.mjs` y `.prettierrc.json` (typescript-eslint; las reglas de restricción de APIs se agregan en la fase de US11)
- [X] T005 [P] Crear `vitest.config.ts` en `vitest.config.ts` con los proyectos `unit` (entorno Node) y `webview` (entorno de DOM con `jsdom`), apuntando a `tests/unit/`
- [X] T006 [P] Crear `.vscode-test.mjs` en `.vscode-test.mjs` para `@vscode/test-cli` con VS Code 1.90 como versión mínima y la estable, una configuración por defecto para `tests/integration/` y otra con la etiqueta `perf` para `tests/perf/open-5000.test.ts` y `tests/perf/diff-5000-lines.test.ts`, `--disable-extensions` y la confianza de workspace desactivada solo en el entorno de pruebas (la extensión se declara no compatible con el Modo restringido)
- [X] T007 [P] Crear `.gitignore` y `.vscodeignore` en `.gitignore` y `.vscodeignore` (excluyen `node_modules`, `dist` del repositorio, `.vscode-test`, `*.vsix`, fuentes, pruebas y mapas de fuente del paquete)
- [X] T008 [P] Crear los archivos de textos en `package.nls.json`, `package.nls.es.json` y `l10n/bundle.l10n.es.json` con la estructura vacía y el script de extracción de `@vscode/l10n-dev`
- [X] T009 [P] Crear la configuración de depuración para `F5` en `.vscode/launch.json` y `.vscode/tasks.json` (solo configuración de desarrollo del repositorio, no de la extensión)
- [X] T010 Instalar las dependencias de desarrollo de [plan.md](plan.md) (typescript, esbuild, vitest, `jsdom`, `tsx`, `@vscode/test-cli`, `@vscode/test-electron`, mocha, `@vscode/vsce`, `@vscode/l10n-dev`, eslint, typescript-eslint, prettier, playwright, `@types/vscode` 1.90, `@types/node` 20), descargar el navegador de las pruebas de rendimiento con `npx playwright install chromium` y generar `package-lock.json` en `package.json` y `package-lock.json`
- [X] T011 Verificar que `npm run build`, `npm run lint`, `npm run typecheck` y `npm run test:unit` ejecutan sin errores sobre el proyecto vacío, y que `test:integration`, `test:perf` y `fixtures` resuelven sus comandos, ajustando los scripts de `package.json`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Infraestructura que TODAS las historias necesitan

**⚠️ CRITICAL**: Ninguna historia puede empezar hasta terminar esta fase

### Tests de la base (escribirlos primero y verlos fallar)

- [X] T012 [P] Prueba unitaria de la lista cerrada de subcomandos, del prefijo de endurecimiento y del entorno en `tests/unit/git/runner.test.ts` según [contracts/git-commands.md](contracts/git-commands.md): rechaza cualquier subcomando fuera de la lista, no usa shell y siempre añade `--no-optional-locks`, `-c core.fsmonitor=false`, `-c log.showSignature=false` y `GIT_OPTIONAL_LOCKS=0`
- [X] T013 [P] Prueba unitaria de la comparación de versiones de `git` (mínimo 2.30, 2.45 para `reftable`) en `tests/unit/git/version.test.ts`
- [X] T014 [P] Prueba unitaria del orden de ubicación de `git` (`gitmap.gitPath`, luego `git.path`, luego `PATH`) con dependencias inyectadas en `tests/unit/git/locate.test.ts`
- [X] T015 [P] Prueba unitaria de los validadores de mensajes (entradas válidas, truncadas y hostiles) y de la codificación en columnas en `tests/unit/shared/protocol.test.ts` según [contracts/webview-protocol.md](contracts/webview-protocol.md)
- [X] T016 [P] Prueba unitaria del auxiliar de instantánea de solo lectura (detecta un archivo creado, modificado y eliminado, y fechas) en `tests/unit/fixtures/readonly-helper.test.ts`
- [X] T017 [P] Prueba unitaria de la CSP del webview (política con `nonce`, `default-src 'none'`, `connect-src 'none'`, sin recursos remotos ni estilos en atributos) en `tests/unit/map/html.test.ts`, escrita antes de implementar `src/map/html.ts`

### Implementación de la base

- [X] T018 [P] Definir los tipos compartidos en `src/shared/types.ts` según [data-model.md](data-model.md): `Repo` (`Repo.key`, `Repo.gitDirKind`, `Repo.refFormat`, `Repo.source`), `Commit` (`Commit.hash`, `Commit.short`, `Commit.kind`), `Ref` (`Ref.kind`, `Ref.isHead`), `Edge` (`Edge.kind`, `Edge.ghost`), `ChangedFile` (`ChangedFile.status`, `ChangedFile.binary`) y `Snapshot` (`Snapshot.truncated`)
- [X] T019 Definir el protocolo y sus validadores en `src/shared/protocol.ts` según [contracts/webview-protocol.md](contracts/webview-protocol.md), incluidos los mensajes de `init`, `status`, `snapshot`, `snapshotEnd`, `commitDetail`, `command` y los del sentido webview a extensión (depende de T018)
- [X] T020 Implementar el ejecutor de `git` en `src/git/runner.ts` según [contracts/git-commands.md](contracts/git-commands.md): `spawn` sin shell, lista cerrada, prefijo y entorno de endurecimiento, tope de 30 s para lecturas puntuales, y traducción de errores a razones de `NoData` (depende de T018)
- [X] T021 [P] Implementar la ubicación de `git` en `src/git/locate.ts` (`gitmap.gitPath`, `git.path` de la extensión Git integrada y `PATH`)
- [X] T022 [P] Implementar la comprobación de versión en `src/git/version.ts` (`git --version`, mínimo 2.30, soporte de `reftable` desde 2.45)
- [X] T023 [P] Implementar la recolección de textos para el webview en `src/l10n/strings.ts` con `vscode.l10n.t()` y el formateo de fechas con `Intl.DateTimeFormat(vscode.env.language)`
- [X] T024 [P] Crear el constructor de repositorios de prueba con `git fast-import` en `tests/fixtures/builder.ts` (crea el repositorio en una carpeta temporal fuera del proyecto)
- [X] T025 [P] Crear los escenarios de repositorio en `tests/fixtures/scenarios.ts`: lineal, con merges, `develop` integrada por Pull Request, tags anotados y livianos, `HEAD` suelto, vacío, dañado, *worktree*, con binarios, con texto que no es UTF-8, con ramas remotas y con `feature/...` sucesivas (depende de T024)
- [X] T026 [P] Crear el generador de repositorios de rendimiento de 5.000 y 10.000 commits y el comando `npm run fixtures` en `tests/fixtures/perf.ts` y `tests/fixtures/cli.ts` (depende de T024)
- [X] T027 [P] Implementar el auxiliar de instantánea de solo lectura (rutas, tamaños, fechas y contenido de `.git` y del árbol de trabajo, más `git status` con `GIT_OPTIONAL_LOCKS=0`) en `tests/integration/helpers/readonly.ts`
- [X] T028 [P] Implementar el arnés de integración (abrir un workspace de prueba, esperar mensajes del mapa, leer las pestañas abiertas y verificar siempre la instantánea de solo lectura al terminar) en `tests/integration/helpers/harness.ts` (depende de T027)
- [X] T029 Crear el HTML del webview con CSP estricta (`default-src 'none'`, `nonce`, recursos solo desde `dist/webview`) y el esqueleto del webview con el saludo `ready` → `init` en `src/map/html.ts` y `src/webview/main.ts`, y hacer pasar la prueba de CSP de `tests/unit/map/html.test.ts`
- [X] T030 Crear `activate` y `deactivate`, el canal de salida "GitMap" (sin rutas fuera del repositorio) y el cableado de módulos en `src/extension.ts`

**Checkpoint**: Base lista; las historias pueden empezar.

---

## Phase 3: User Story 1 - Abrir un repositorio local y ver su mapa (Priority: P1) 🎯 MVP

**Goal**: Elegir una carpeta, validarla, agregarla a la lista y abrir una pestaña con el mapa y sus estados ("Cargando…", "Sin datos" con motivo), sin registro ni conexión.

**Independent Test**: Instalar sin conexión, abrir con "Abrir carpeta" un repositorio con historial y comprobar que se abre la pestaña; repetir con carpetas inválidas, duplicadas, vacías, dañadas, sin `git` y con `git` viejo.

### Tests for User Story 1 (escribirlos primero y verlos fallar) ⚠️

- [X] T031 [P] [US1] Prueba unitaria de la clave de identidad de rutas (mayúsculas, barras finales, enlaces simbólicos) en `tests/unit/repos/path-key.test.ts` (AC-06)
- [X] T032 [P] [US1] Prueba unitaria de la validación de carpeta (`.git` directorio o archivo, subcarpeta rechazada) en `tests/unit/repos/validate.test.ts` (AC-04, AC-05)
- [X] T033 [P] [US1] Prueba unitaria de la traducción de resultados de `git` a razones de "Sin datos" (vacío, dañado, carpeta ausente, `git` ausente, `git` viejo, `reftable` no soportado, directorio no seguro) en `tests/unit/map/nodata.test.ts` (AC-07, AC-08, AC-09, AC-71)
- [X] T034 [P] [US1] Prueba unitaria del manifiesto: estado vacío con "Tu historial, en perspectiva." y "Abrí un repositorio Git local para empezar." y el botón "Abrir carpeta", y que no declara autenticación ni pantallas de registro, en `tests/unit/manifest.test.ts` (AC-01, AC-02)
- [X] T035 [P] [US1] Prueba de integración de apertura: carpeta válida abre un mapa y entra en la lista, carpeta sin `.git` y subcarpeta se rechazan, *worktree* se acepta y la misma carpeta con otras mayúsculas enfoca el mapa existente, en `tests/integration/open-repo.test.ts` (AC-03, AC-04, AC-05, AC-06)
- [X] T036 [P] [US1] Prueba de integración de "Sin datos" con repositorio vacío, dañado, `gitmap.gitPath` inexistente y `gitmap.gitPath` apuntando a una versión menor a 2.30, en `tests/integration/nodata.test.ts` (AC-07, AC-08, AC-09, AC-71)

### Implementation for User Story 1

- [X] T037 [P] [US1] Implementar la clave de identidad de rutas en `src/repos/path-key.ts` (`realpath.native`, sin barras finales, minúsculas en Windows y macOS) (data-model.md `Repo.key`)
- [X] T038 [P] [US1] Implementar la validación de carpeta en `src/repos/validate.ts` (data-model.md `Repo.gitDirKind`)
- [X] T039 [US1] Implementar el almacén de repositorios agregados en `src/repos/repo-store.ts` sobre `globalState` (data-model.md `Persisted.gitmap.addedRepos`, `Repo.source`) (depende de T037)
- [X] T040 [US1] Implementar la detección de formato de referencias y del estado del repositorio en `src/git/refs.ts` (data-model.md `Repo.refFormat`), usando `git rev-parse --show-toplevel --git-dir --git-common-dir` y `--show-ref-format` (depende de T020)
- [X] T041 [US1] Implementar el servicio de carga con los estados del mapa y las razones de "Sin datos" en `src/map/commit-service.ts` (data-model.md `MapViewState.status`) (depende de T022, T040)
- [X] T042 [US1] Implementar el panel del mapa en `src/map/map-panel.ts`: un panel por clave de repositorio, título "GitMap · <nombre>", ruta en la descripción emergente y enfoque del panel existente (depende de T029, T041)
- [X] T043 [US1] Agregar las contribuciones de la vista y el contenedor "GitMap" (`gitmap`, `gitmap.repositories`, `viewsWelcome`) y el comando `gitmap.openFolder` en `package.json` y `package.nls.json` según [contracts/vscode-contributions.md](contracts/vscode-contributions.md)
- [X] T044 [US1] Implementar la vista "Repositorios" con la insignia de cantidad en `src/views/repositories-view.ts` (depende de T039)
- [X] T045 [US1] Implementar el comando "Abrir carpeta" en `src/commands/index.ts`: selector de carpetas, validación con mensaje claro, alta en la lista, apertura del mapa y enfoque del duplicado (depende de T038, T039, T042, T044)
- [X] T046 [US1] Agregar a `src/shared/protocol.ts` y a [contracts/webview-protocol.md](contracts/webview-protocol.md) el mensaje `openGitSettings` (webview a extensión) que abre el ajuste `gitmap.gitPath`, y manejarlo en `src/map/map-panel.ts`
- [X] T047 [US1] Mostrar en el webview los estados "Cargando…" y "Sin datos" con el motivo y la acción de abrir el ajuste de `git` en `src/webview/main.ts` y `src/webview/styles.css`, con las variables del tema
- [X] T048 [P] [US1] Agregar los textos de esta historia en español e inglés (incluido "Sin datos" y "No Data") en `package.nls.json`, `package.nls.es.json` y `l10n/bundle.l10n.es.json`

**Checkpoint**: US1 funciona por sí sola: se abre la pestaña con sus estados; el dibujo del mapa llega en US2.

---

## Phase 4: User Story 2 - Leer un historial fiel y completo en el mapa (Priority: P1)

**Goal**: Mostrar todos los commits alcanzables desde las ramas locales, de izquierda (antiguos) a derecha (recientes), con nodos, aristas, etiquetas, tags, `HEAD` y pie de estado.

**Independent Test**: Abrir los repositorios de prueba (lineal, con ramas remotas, con merges, con tags, de más de 10.000 commits) y comparar el mapa con el historial real.

### Tests for User Story 2 (escribirlos primero y verlos fallar) ⚠️

- [X] T049 [P] [US2] Prueba unitaria del analizador de `git log` (separadores NUL y `0x1f`, merges, revert, título con caracteres especiales) en `tests/unit/git/parse-log.test.ts`
- [X] T050 [P] [US2] Prueba unitaria del analizador de referencias (tags anotados y livianos, `HEAD` suelto, ramas remotas excluidas) en `tests/unit/git/parse-refs.test.ts`
- [X] T051 [P] [US2] Prueba unitaria del orden topológico del layout (padres a la izquierda de sus hijos, aristas de primer padre e integración, cantidad de commits y ramas) en `tests/unit/graph/layout-order.test.ts` (AC-19, AC-25)
- [X] T052 [P] [US2] Prueba unitaria del recorte por viewport y del nivel de detalle por zoom en `tests/unit/webview/culling.test.ts` y `tests/unit/webview/lod.test.ts`
- [X] T053 [P] [US2] Prueba de integración del historial: solo ramas locales (AC-17), historial completo de más de 10.000 commits (AC-18), `HEAD` suelto y etiquetas de ramas, tags y `HEAD` (AC-26), y barra, mapa, franja y pie presentes (AC-47), en `tests/integration/history.test.ts`
- [X] T054 [P] [US2] Prueba de rendimiento AC-44 (20 aperturas del repositorio de 5.000 commits hasta el primer dibujo, al menos 19 en menos de 1,5 s) en `tests/perf/open-5000.test.ts`
- [X] T055 [P] [US2] Prueba unitaria del pie de estado (estado, ramas locales, commits y "Solo lectura") y de la pista de uso del mapa en `tests/unit/webview/chrome.test.ts` (AC-51, AC-53)

### Implementation for User Story 2

- [X] T056 [P] [US2] Implementar el analizador de `git log` en `src/git/parse/log.ts` (data-model.md `Commit.hash`, `Commit.short`, `Commit.kind`, `Commit.committerTime`)
- [X] T057 [P] [US2] Implementar el analizador de referencias y de `HEAD` en `src/git/parse/refs.ts` (data-model.md `Ref.kind`, `Ref.isHead`)
- [X] T058 [US2] Implementar la lectura del historial en flujo y de las referencias en `src/git/history.ts` y completar `src/git/refs.ts` (depende de T020, T056, T057)
- [X] T059 [US2] Implementar el layout inicial en `src/graph/layout.ts`: posición `x` por orden topológico, aristas, tipo de commit y una fila por línea como asignación provisoria de carriles que reemplaza US3 (data-model.md `Commit.x`, `Edge.kind`, `Snapshot.truncated`)
- [X] T060 [US2] Implementar el punto de entrada del worker (lectura de `git`, análisis y layout fuera del hilo principal) en `src/graph/worker.ts` y su ciclo de vida en `src/map/commit-service.ts` (depende de T058, T059)
- [X] T061 [US2] Implementar el envío del snapshot en bloques columnares de hasta 5.000 commits y `snapshotEnd` en `src/map/commit-service.ts` y `src/shared/protocol.ts` (depende de T060)
- [X] T062 [US2] Implementar la recepción del snapshot y el estado del webview en `src/webview/state.ts` y `src/webview/main.ts` (depende de T061)
- [X] T063 [US2] Implementar el módulo de viewport (transformación, ajuste inicial y centrado en `HEAD`) en `src/webview/viewport.ts`
- [X] T064 [US2] Implementar el dibujo del mapa en `src/webview/canvas-renderer.ts`: nodos, aristas con curva suave, merges con nodo hueco y arista discontinua con flecha, etiquetas de ramas, tags y `HEAD`, hashes, anillo punteado giratorio con reducción de movimiento, y recorte por viewport (depende de T062, T063)
- [X] T065 [P] [US2] [PROVISIONAL R16] Implementar el nivel de detalle por zoom en `src/webview/lod.ts` (textos ocultos por debajo de 6 px de tamaño dibujado)
- [X] T066 [US2] Implementar el tema base (variables `--vscode-*`, clase de tema y tipografías) en `src/webview/theme.ts` y la barra, el área del mapa y el pie con "Cargando…", "Actualizado", "Actualizando…" y "Sin datos", las ramas locales y los commits en `src/webview/main.ts` y `src/webview/styles.css` (data-model.md `MapViewState.status`)
- [X] T067 [US2] Agregar los textos de esta historia en `package.nls.es.json` y `l10n/bundle.l10n.es.json`
- [X] T068 [US2] Ejecutar la prueba de rendimiento AC-44 con `npm run test:perf`, anotar el equipo y ajustar la lectura o el envío por bloques si no se cumple (R6 de [research.md](research.md)) en `tests/perf/open-5000.test.ts`

**Checkpoint**: US1 y US2 funcionan: se abre un repositorio y se ve su historial completo.

---

## Phase 5: User Story 3 - Distinguir líneas de desarrollo sin solapamientos (Priority: P1)

**Goal**: Carriles propios y filas compartidas según las reglas fijas, colores por tipo de rama con variantes por tema, leyenda y nodo repetido de `develop`.

**Independent Test**: Abrir repositorios con tres ramas paralelas, ramas `feature/...` sucesivas, una rama que sale de `develop` y un merge de Pull Request de `develop` en `main`, y verificar carriles, colores y leyenda.

### Tests for User Story 3 (escribirlos primero y verlos fallar) ⚠️

- [X] T069 [P] [US3] Prueba unitaria del tipo y color lógico por nombre de rama (`main` y `master` azul, `develop` verde, `feature/` amarillo, `hotfix/` y `fix/` rojo, otras en violetas y rosas distintos) en `tests/unit/graph/branch-kind.test.ts`
- [X] T070 [P] [US3] Prueba unitaria de la asignación de commits a líneas (prioridad `main`, `master`, `develop` y alfabético; sin ellas, la rama prioritaria: la de `HEAD` o, con `HEAD` suelto, la rama cuya punta tiene la fecha de committer más reciente; tramos de merges de `develop` por los tres formatos de título) en `tests/unit/graph/lines.test.ts`
- [X] T071 [P] [US3] Prueba unitaria de carriles (propios y filas compartidas sin solapamiento, `feature/...` sucesivas, `claude/x` que sale de `develop`) en `tests/unit/graph/lanes.test.ts` (AC-20, AC-21, AC-22)
- [X] T072 [P] [US3] Prueba unitaria del nodo repetido de `develop` cuando su punta está en la línea de `main` (el mismo commit, la cantidad no cambia, línea verde) en `tests/unit/graph/develop-ghost.test.ts` (AC-23)
- [X] T073 [P] [US3] Prueba unitaria de las paletas por tipo de tema (contraste de texto de al menos 4,5:1 y de al menos 3:1 de cada color de rama contra el fondo, sin valores repetidos entre tipos de rama distintos, en claro, oscuro y alto contraste; el color de integración no se usa en ramas) en `tests/unit/webview/palette.test.ts` (AC-24)
- [X] T074 [P] [US3] Prueba unitaria de la leyenda y de las notas "merge <rama>" y "revert", y de que los nombres largos de rama y tag no se recortan ni en la leyenda ni en las etiquetas del mapa (FR-017), en `tests/unit/webview/legend.test.ts` (AC-49)

### Implementation for User Story 3

- [X] T075 [P] [US3] Implementar el tipo de rama y el color lógico por nombre en `src/graph/branch-kind.ts` (data-model.md `Line.kind`, `Line.colorKey`)
- [X] T076 [US3] Implementar la asignación de commits a líneas y tramos de `develop`, incluida la rama prioritaria definida en FR-015, en `src/graph/lines.ts` (depende de T075)
- [X] T077 [US3] Implementar los carriles propios y las filas compartidas por intervalos en `src/graph/lanes.ts` (data-model.md `Lane.own`, `Lane.label`) (depende de T076)
- [X] T078 [US3] Integrar líneas y carriles en `src/graph/layout.ts` (reemplaza la asignación provisoria de US2) y agregar el nodo repetido de `develop` (data-model.md `Commit.ghostOf`, `Edge.ghost`) (depende de T077)
- [X] T079 [P] [US3] Implementar las paletas de ramas por tipo de tema y su lectura al cambiar la clase de `body` en `src/webview/theme.ts`, tomando de [research.md](research.md) R18 los valores de la variante oscura
- [X] T080 [P] [US3] Implementar la leyenda con punto de color, nombre y referencia "merge" (en pastillas que se reparten en varias líneas) en `src/webview/legend.ts`
- [X] T081 [US3] Dibujar en `src/webview/canvas-renderer.ts` las guías de carril punteadas, el nombre al final de cada carril propio, las notas "merge <rama>" y "revert", el nodo repetido de `develop` con su línea verde y la regla de colocación de etiquetas y hashes de [research.md](research.md) R18, con la etiqueta a todo el ancho del nombre y sin recorte (depende de T078, T079)
- [X] T082 [US3] Agregar los textos de esta historia en `package.nls.es.json` y `l10n/bundle.l10n.es.json`

**Checkpoint**: US1 a US3 funcionan: mapa correcto, con carriles, colores y leyenda.

---

## Phase 6: User Story 4 - Navegar el mapa con zoom y paneo (Priority: P1)

**Goal**: Zoom con la rueda sobre el cursor, paneo con click derecho, ajustar vista, restablecer en `HEAD` y control flotante.

**Independent Test**: En un repositorio de varios cientos de commits, hacer zoom, paneo, ajustar y restablecer, comprobando límites y foco del zoom.

### Tests for User Story 4 (escribirlos primero y verlos fallar) ⚠️

- [X] T083 [P] [US4] Prueba unitaria del viewport (zoom con foco, límites de 10 % y 400 %, pasos de 1,25 veces, ajuste entre 10 % y 100 %, 10 % centrado en `HEAD` si no entra, restablecer a 100 % en `HEAD` o en el commit más reciente) en `tests/unit/webview/viewport.test.ts` (AC-29, AC-30, AC-32, AC-48)
- [X] T084 [P] [US4] Prueba unitaria del manejo de entrada (paneo con click derecho sin menú contextual, `Ctrl+0`) en `tests/unit/webview/input.test.ts` (AC-31, AC-32)
- [X] T085 [P] [US4] Generar un snapshot de prueba (el worker corrido en Node sobre el repositorio de 5.000 commits, guardado como JSON) para el arnés del navegador en `tests/perf/harness/snapshot.ts`
- [X] T086 [US4] Prueba de rendimiento AC-45 con el paquete del webview en un navegador de Playwright (10 s de zoom y paneo sobre 5.000 commits, al menos el 95 % de los cuadros a 60 FPS) en `tests/perf/webview-fps.test.ts` su página de prueba `tests/perf/harness/index.html` y la configuración `tests/perf/playwright.config.ts`, que usa el snapshot de `tests/perf/harness/snapshot.ts` (depende de T085)

### Implementation for User Story 4

- [X] T087 [US4] Completar el módulo de viewport con zoom con foco en el cursor, límites, pasos y reglas de ajuste y restablecer en `src/webview/viewport.ts` (data-model.md `MapViewState.view.zoom`, `MapViewState.view.panX`, `MapViewState.view.panY`)
- [X] T088 [US4] Implementar la entrada del mapa (rueda, paneo con click derecho, cancelación del menú contextual y `Ctrl+0`) en `src/webview/main.ts`, y montar el control flotante de T089
- [X] T089 [P] [US4] Implementar el control flotante (alejar, acercar, porcentaje y restablecer) y la pista de uso en `src/webview/floating-control.ts` y `src/webview/styles.css`; se monta desde `src/webview/main.ts` dentro de T088
- [X] T090 [US4] Implementar "Ajustar vista" y "Restablecer zoom y centrar en HEAD" en el webview y los comandos `gitmap.fitView` y `gitmap.resetView` con el enlace `Ctrl+0` condicionado a `activeWebviewPanelId == 'gitmap.map'` en `src/commands/index.ts` y `package.json`
- [X] T091 [US4] Guardar el zoom y el paneo en `vscode.setState` y restaurarlos en `src/webview/state.ts`
- [X] T092 [US4] Ejecutar la prueba AC-45 con `npm run test:perf`, anotar el equipo y optimizar el dibujo si no se cumple en `src/webview/canvas-renderer.ts`

**Checkpoint**: US1 a US4 funcionan: el mapa se recorre con fluidez.

---

## Phase 7: User Story 5 - Inspeccionar un commit en la franja de detalle (Priority: P1)

**Goal**: Seleccionar un nodo y ver en la franja hash, rama, tipo, mensaje con viñetas, coautores, autor, fecha, ramas y tags, y padres; copiar el hash; ajustar el alto de la franja.

**Independent Test**: Seleccionar commits normales, de merge y revert, con cuerpo con viñetas y coautor, y verificar contenido, copiado y alto de la franja.

### Tests for User Story 5 (escribirlos primero y verlos fallar) ⚠️

- [X] T093 [P] [US5] Prueba unitaria del analizador del detalle (viñetas `- ` y `* `, coautores `Co-authored-by:` fuera del cuerpo, fecha del committer, padres no disponibles) en `tests/unit/git/parse-detail.test.ts` (AC-37)
- [X] T094 [P] [US5] Prueba unitaria de la selección y del acierto de click (nodo, fondo vacío, ramas ocultas) y del título al pasar el cursor en `tests/unit/webview/hit-test.test.ts` (AC-33)
- [X] T095 [P] [US5] Prueba unitaria del alto de la franja (inicio en 240, mínimo 210, el mapa nunca menos de 200, achicado en un editor bajo sin cambiar el valor elegido) en `tests/unit/webview/strip-height.test.ts` (AC-61)
- [X] T096 [P] [US5] Prueba unitaria del desplazamiento del mensaje de la franja (se mueve el mensaje y no las demás fichas, y otro commit empieza desde arriba) en `tests/unit/webview/strip-scroll.test.ts` (AC-63)
- [X] T097 [P] [US5] Prueba de integración de la franja: detalle de un commit con tag, copiar el hash al portapapeles con "Hash copiado", rama en un commit de una línea sin rama, el aviso de la franja cuando el detalle no se puede leer o un padre no está disponible, y el alto de la franja guardado entre ventanas, en `tests/integration/strip.test.ts` (AC-35, AC-36, AC-50, AC-62)

### Implementation for User Story 5

- [X] T098 [P] [US5] Implementar la lectura del detalle bajo demanda en `src/git/commit-detail.ts` y su analizador en `src/git/parse/detail.ts` (data-model.md `CommitDetail.bulletLines`, `CommitDetail.coAuthors`, `CommitDetail.parents`)
- [X] T099 [US5] Manejar `requestDetail`, `commitDetail` y `copyHash` validando el hash contra el snapshot en `src/map/commit-service.ts` y `src/map/map-panel.ts` (depende de T098)
- [X] T100 [P] [US5] Implementar la selección, el acierto de click con grilla espacial y el título del commit al pasar el cursor (*tooltip*, con el mismo texto que se anuncia al seleccionar con teclado) en `src/webview/hit-test.ts` y `src/webview/canvas-renderer.ts`
- [X] T101 [US5] Implementar la franja en `src/webview/strip.ts`: arriba rama con ícono, tipo, hash corto con copia y botón "Ver cambios"; abajo mensaje con viñetas con barra de desplazamiento y tabla de datos de una línea cada uno; sin selección "Sin selección" con el botón deshabilitado; y el aviso de lectura fallida del detalle (`commitDetail.error`) y de padres no disponibles (depende de T099, T100)
- [X] T102 [US5] Implementar el redimensionado por arrastre del borde superior y guardar el alto en `globalState` con `setStripHeight` en `src/webview/strip.ts` y `src/map/map-panel.ts` (data-model.md `Persisted.gitmap.stripHeight`)
- [X] T103 [P] [US5] Agregar el formato de fecha y hora del idioma de VS Code y los textos de esta historia en `src/l10n/strings.ts`, `package.nls.es.json` y `l10n/bundle.l10n.es.json`
- [X] T104 [US5] Enviar `selectCommit` al seleccionar o deseleccionar y marcar el anillo de selección en `src/webview/main.ts` y `src/webview/canvas-renderer.ts`

**Checkpoint**: US1 a US5 funcionan: el flujo central de la extensión está completo.

---

## Phase 8: User Story 11 - Garantía de solo lectura y seguridad (Priority: P1)

**Goal**: Garantizar que GitMap no modifica el repositorio ni ejecuta su configuración, y que no se activa en Modo restringido.

**Independent Test**: Tomar una instantánea de `git status` y de `.git`, usar toda la extensión disponible, comparar; revisar el manifiesto, la CSP y las reglas de lint.

### Tests for User Story 11 (escribirlos primero y verlos fallar) ⚠️

- [X] T105 [P] [US11] Prueba unitaria de las reglas de lint (APIs de escritura de archivos en `src/`, `child_process` fuera de `src/git/`, importaciones de `vscode` o de Node en `src/shared`, `src/graph` y `src/webview`, y módulos o APIs de red y telemetría: `http`, `https`, `net`, `dgram`, `fetch`, `XMLHttpRequest`, `WebSocket`, `navigator.sendBeacon`) con archivos de ejemplo en `tests/unit/lint/rules.test.ts`
- [X] T106 [P] [US11] Prueba unitaria del manifiesto: `engines`, `extensionKind`, `capabilities.untrustedWorkspaces.supported: false`, `capabilities.virtualWorkspaces.supported: false`, sin dependencias de ejecución y enlaces de teclado, en `tests/unit/manifest.test.ts` (AC-69)
- [X] T107 [P] [US11] Prueba unitaria de que los mensajes de error y del canal de salida no incluyen rutas fuera del repositorio ni datos de autor en `tests/unit/shared/log.test.ts`
- [X] T108 [US11] Suite de regresión AC-16 de toda la sesión disponible (abrir, navegar, refrescar, inspeccionar commits), con instantánea de `.git` y del árbol de trabajo antes y después y una escritura de control que el auxiliar debe detectar, en `tests/integration/readonly-session.test.ts` (AC-16); no sustituye las pruebas de cada historia, porque cada prueba de integración ya verifica la instantánea de solo lectura desde US1

### Implementation for User Story 11

- [X] T109 [US11] Agregar las reglas de lint de restricción de APIs en `eslint.config.mjs`, incluida la prohibición de red y telemetría (T105)
- [X] T110 [US11] Agregar `capabilities`, `activationEvents` y categorías al manifiesto en `package.json` según [contracts/vscode-contributions.md](contracts/vscode-contributions.md) (T106)
- [X] T111 [US11] Revisar `src/map/html.ts` contra la prueba de CSP de Foundational y limitar `localResourceRoots` a `dist/webview`
- [X] T112 [US11] Implementar el registro puro (sin importar `vscode`) en `src/shared/log.ts` y cablearlo al canal de salida desde `src/extension.ts` (T107)
- [X] T113 [US11] Hacer pasar la prueba AC-16 corrigiendo cualquier escritura que detecte en `src/` (T108)

**Checkpoint**: Las historias P1 están completas y la garantía de solo lectura verificada.

---

## Phase 9: User Story 6 - Ver los cambios de un commit en el editor de diferencias (Priority: P2)

**Goal**: Lista de archivos de texto cambiados y diff en el editor nativo de VS Code, con el mapa todavía a la vista.

**Independent Test**: Abrir los cambios de commits normales, iniciales, de merge, con binarios y con 5.000 líneas, y verificar lista, estados y diffs.

### Tests for User Story 6 (escribirlos primero y verlos fallar) ⚠️

- [X] T114 [P] [US6] Prueba unitaria de los analizadores de `diff-tree` (estados, renombrados, binarios por `numstat`, submódulos y cambios solo de permisos omitidos, enlaces simbólicos listados como texto, commit inicial) en `tests/unit/git/parse-changes.test.ts`
- [X] T115 [P] [US6] [PROVISIONAL R16] Prueba unitaria del proveedor de contenido (decodificación tolerante de texto que no es UTF-8, lado vacío en agregados y eliminados, ruta con el nombre real del archivo) en `tests/unit/diff/blob-provider.test.ts`
- [X] T116 [P] [US6] Prueba de integración de cambios: abrir con doble click, `Enter` y "Ver cambios", diff en un grupo de editores al costado con el mapa intacto y la lista siguiendo la selección (AC-34), archivos modificados con la versión del padre y la del commit (AC-38), commit inicial (AC-39), selector de padre en merges (AC-40) y binarios descartados (AC-41, AC-42), en `tests/integration/changes.test.ts`
- [X] T117 [P] [US6] Prueba de rendimiento AC-46 (20 aperturas del diff de un archivo de 5.000 líneas, al menos 19 en menos de 300 ms) en `tests/perf/diff-5000-lines.test.ts`
- [X] T118 [US6] Ampliar la suite de regresión de solo lectura con la apertura de diffs y la vista de cambios en `tests/integration/readonly-session.test.ts` (AC-16)

### Implementation for User Story 6

- [X] T119 [P] [US6] Implementar los analizadores de `diff-tree` en `src/git/parse/changes.ts` (data-model.md `ChangedFile.status`, `ChangedFile.binary`, `ChangedFile.oldPath`)
- [X] T120 [US6] Implementar la lectura de cambios (estados y `numstat` en paralelo, `--root` para el inicial) en `src/git/changes.ts` (depende de T119)
- [X] T121 [P] [US6] Implementar la lectura de contenido con `git cat-file blob` en `src/git/blob.ts`
- [X] T122 [US6] Implementar el proveedor de documentos de solo lectura del esquema `gitmap-blob` en `src/diff/blob-provider.ts` (depende de T121)
- [X] T123 [US6] Implementar la apertura del diff con `vscode.diff`, título "<archivo> (<hash corto>)" y grupo al costado en `src/diff/open-diff.ts` (depende de T122)
- [X] T124 [P] [US6] Implementar las letras y colores `A`, `M`, `D` y `R` con `gitDecoration.*` en `src/views/decorations.ts`
- [X] T125 [US6] Implementar la vista "Cambios del commit" (último mapa que estuvo activo, título y hash corto, "Commit inicial", mensaje de sin cambios de texto, y el aviso "el commit ya no está en el mapa" cuando una actualización lo elimina, sin cerrar los diffs ya abiertos) y el selector de padre en `src/views/changes-view.ts` (depende de T120, T124)
- [X] T126 [US6] Agregar la vista, los comandos `gitmap.openChanges`, `gitmap.openChangedFile` y `gitmap.pickParent` y las decoraciones en `package.json` y `package.nls.json`, y cablearlos en `src/commands/index.ts`
- [X] T127 [US6] Manejar `selectCommit` y `openChanges` en `src/map/map-panel.ts` y abrir los cambios con doble click y `Enter` en `src/webview/main.ts`
- [X] T128 [P] [US6] Agregar los textos de esta historia en `package.nls.es.json` y `l10n/bundle.l10n.es.json`
- [X] T129 [US6] Ejecutar la prueba AC-46 con `npm run test:perf`, anotar el equipo y optimizar la lectura si no se cumple en `tests/perf/diff-5000-lines.test.ts`

**Checkpoint**: US6 funciona: los cambios de cada commit se ven en el editor nativo.

---

## Phase 10: User Story 7 - Gestionar repositorios y recuperar la sesión (Priority: P2)

**Goal**: Lista con los repositorios del workspace y los agregados, varios mapas a la vez con su vista conservada, cierre y restauración de la sesión.

**Independent Test**: Workspace con dos repositorios y uno agregado; alternar, cerrar, reiniciar VS Code y eliminar una carpeta.

### Tests for User Story 7 (escribirlos primero y verlos fallar) ⚠️

- [X] T130 [P] [US7] Prueba unitaria de la unión de repositorios del workspace y de la API de la extensión Git integrada sin duplicados en `tests/unit/repos/discovery.test.ts`
- [X] T131 [P] [US7] Prueba de integración de la lista: dos repositorios del workspace sin "Abrir carpeta" (AC-10) y dos carpetas llamadas `app` con ruta completa (AC-11), en `tests/integration/repo-list.test.ts`
- [X] T132 [P] [US7] Prueba de integración de pestañas: la vista de un mapa se conserva al alternar (AC-12), "Cerrar todos los mapas", "Quitar de la lista" que cierra su mapa y estado vacío (AC-13), en `tests/integration/tabs.test.ts`
- [X] T133 [P] [US7] Prueba de integración de restauración con el serializador de paneles y el estado guardado, y carpeta eliminada con "Sin datos" (AC-14, AC-15), en `tests/integration/session.test.ts`

### Implementation for User Story 7

- [X] T134 [P] [US7] Implementar el descubrimiento (carpetas del workspace y API `vscode.git` si está activa) en `src/repos/discovery.ts`
- [X] T135 [US7] Completar la vista "Repositorios" (origen, ruta completa en la descripción emergente, "Quitar de la lista" para los agregados) en `src/views/repositories-view.ts` (data-model.md `Repo.source`) (depende de T134)
- [X] T136 [US7] Implementar la lista por entorno y la regla de que "Quitar de la lista" cierra el mapa en `src/repos/repo-store.ts` y `src/map/session.ts` (data-model.md `Persisted.gitmap.addedRepos`)
- [X] T137 [US7] Implementar el serializador de paneles y la restauración con "Sin datos" por carpeta ausente en `src/map/map-serializer.ts` y `src/map/session.ts`
- [X] T138 [US7] Persistir y restaurar el estado de vista (zoom, paneo y commit seleccionado) con `viewState` y `setState`, dejando el estado extensible para las ramas ocultas y la búsqueda de US9, en `src/webview/state.ts` y `src/map/map-panel.ts` (data-model.md `MapViewState.view.zoom`)
- [X] T139 [US7] Implementar `gitmap.closeAllMaps` y `gitmap.removeRepo` y el estado vacío al quedar sin repositorios en `src/commands/index.ts` y `package.json`
- [X] T140 [P] [US7] Agregar los textos de esta historia en `package.nls.es.json` y `l10n/bundle.l10n.es.json`

**Checkpoint**: US7 funciona: gestión de repositorios y sesión recuperable.

---

## Phase 11: User Story 8 - Mantener el mapa actualizado (Priority: P2)

**Goal**: Actualización automática en menos de 1 s ante cambios externos, "Refrescar" manual y actualización diferida de mapas ocultos.

**Independent Test**: Hacer un commit y un cambio de rama desde una terminal externa, con el mapa a la vista y oculto; pulsar "Refrescar".

### Tests for User Story 8 (escribirlos primero y verlos fallar) ⚠️

- [X] T141 [P] [US8] Prueba unitaria del *debounce* (cola de 250 ms, máximo de espera de 600 ms) y de la espera de archivos `.lock` en `tests/unit/watch/debounce.test.ts`
- [X] T142 [P] [US8] Prueba de integración de actualización: un commit y un cambio de rama externos se reflejan en menos de 1 s (AC-27, SC-012), un mapa oculto se actualiza al mostrarse, "Refrescar" relee (AC-28), el zoom se conserva y la vista se centra en `HEAD` (AC-70), en `tests/integration/auto-refresh.test.ts`
- [X] T143 [P] [US8] Prueba de integración de la lectura fallida (se conserva el último mapa válido y el siguiente evento reintenta) y del commit seleccionado que desaparece tras actualizar (la lista avisa y los diffs abiertos siguen) en `tests/integration/refresh-failure.test.ts`

### Implementation for User Story 8

- [X] T144 [P] [US8] Implementar el *debounce* con máximo de espera en `src/watch/debounce.ts`
- [X] T145 [US8] Implementar el vigilante de `HEAD`, `refs/`, `packed-refs`, `reftable/` y de *worktrees* con espera de `.lock` en `src/watch/ref-watcher.ts` (depende de T144)
- [X] T146 [US8] [PROVISIONAL R16] Implementar la actualización (estado "Actualizando…", marca de desactualizado en mapas ocultos, lectura al mostrarse, `recenterOnHead` y conservación del último mapa válido) en `src/map/commit-service.ts` y `src/map/map-panel.ts` (depende de T145)
- [X] T147 [US8] Implementar el botón "Refrescar" y el comando `gitmap.refresh` en `src/webview/main.ts`, `src/commands/index.ts` y `package.json`
- [X] T148 [US8] Aplicar `recenterOnHead` conservando el zoom en `src/webview/viewport.ts` y `src/webview/state.ts`
- [X] T149 [P] [US8] Agregar los textos de esta historia en `package.nls.es.json` y `l10n/bundle.l10n.es.json`

**Checkpoint**: US8 funciona: el mapa se mantiene al día.

---

## Phase 12: User Story 9 - Ocultar ramas y buscar commits por hash (Priority: P3)

**Goal**: Ocultar y mostrar ramas desde la leyenda y buscar un commit por el comienzo de su hash.

**Independent Test**: Ocultar `feature/x`, `main` y `develop` en repositorios de prueba y buscar hashes existentes, inexistentes y de ramas ocultas.

### Tests for User Story 9 (escribirlos primero y verlos fallar) ⚠️

- [X] T150 [P] [US9] Prueba unitaria de la visibilidad por ramas ocultas (carril que conserva su lugar, nodo repetido de `develop`, ramas sin carril, deselección del commit oculto) en `tests/unit/webview/visibility.test.ts` (AC-54, AC-55, AC-56, AC-57)
- [X] T151 [P] [US9] Prueba unitaria de la búsqueda (desde 4 caracteres, sin distinguir mayúsculas, "1 de N", orden del más reciente al más antiguo, "Sin resultados", rama oculta que vuelve a verse) en `tests/unit/webview/search.test.ts` (AC-58, AC-59, AC-60)

### Implementation for User Story 9

- [X] T152 [US9] Implementar la alternancia de ramas en la leyenda con `aria-pressed` y el filtro de visibilidad en `src/webview/legend.ts` y `src/webview/canvas-renderer.ts`
- [X] T153 [US9] Implementar el campo "Buscar hash", `Ctrl+F`, `Enter`, `Escape` y el centrado en `src/webview/search.ts` y `src/webview/main.ts`, y guardar las ramas ocultas y el texto de búsqueda en el estado de vista de `src/webview/state.ts` para que se conserven al alternar pestañas y al restaurar la sesión (FR-009, FR-011, FR-040)
- [X] T154 [US9] Agregar el comando `gitmap.findCommit` con el enlace `Ctrl+F` condicionado a `activeWebviewPanelId == 'gitmap.map'` en `src/commands/index.ts` y `package.json`
- [X] T155 [P] [US9] Agregar los textos de esta historia en `package.nls.es.json` y `l10n/bundle.l10n.es.json`

**Checkpoint**: US9 funciona: ocultar ramas y buscar por hash.

---

## Phase 13: User Story 10 - Teclado, comandos y ajustes de la extensión (Priority: P3)

**Goal**: Navegación por teclado con anuncios a lectores de pantalla, comandos de la paleta, menús del Explorador y de Control de código fuente y el ajuste de la ruta de `git`.

**Independent Test**: Recorrer el mapa solo con teclado, escribir `GitMap:` en la paleta, usar el menú del Explorador y probar rutas de `git` válida e inválida.

### Tests for User Story 10 (escribirlos primero y verlos fallar) ⚠️

- [X] T156 [P] [US10] Prueba unitaria de la navegación por teclado (padre, hijo, carril contiguo, `Enter`, `+` y `−`, selección siempre a la vista) en `tests/unit/webview/keyboard.test.ts` (AC-64)
- [X] T157 [P] [US10] Prueba unitaria de los anuncios accesibles (selección, estados del pie, nombres accesibles de botones, leyenda y búsqueda, reducción de movimiento) en `tests/unit/webview/a11y.test.ts` (AC-65)
- [X] T158 [P] [US10] Prueba unitaria del manifiesto: todos los comandos de la paleta, `explorer/context`, `scm/title` y el ajuste `gitmap.gitPath` con alcance `machine-overridable` en `tests/unit/manifest.test.ts` (AC-66, AC-67)
- [X] T159 [P] [US10] Prueba de integración de comandos y ajuste: los comandos existen con el prefijo `GitMap:`, "Abrir mapa aquí" sobre una carpeta válida, y `gitmap.gitPath` válido e inválido, en `tests/integration/commands.test.ts` (AC-66, AC-67)

### Implementation for User Story 10

- [X] T160 [US10] [PROVISIONAL R16] Implementar la navegación por teclado del mapa con las reglas de [research.md](research.md) R16 en `src/webview/keyboard.ts`
- [X] T161 [P] [US10] Implementar la región `aria-live`, los nombres accesibles y la reducción de movimiento en `src/webview/a11y.ts` y `src/webview/main.ts`
- [X] T162 [US10] Implementar los comandos restantes (`gitmap.openMap`, `gitmap.openMapHere`, `gitmap.openMapFromScm`, `gitmap.copyHash`) en `src/commands/index.ts`
- [X] T163 [US10] Agregar los menús `explorer/context` y `scm/title`, la configuración `gitmap.gitPath` y los títulos de comandos en `package.json` y `package.nls.json` (data-model.md `Persisted.gitmap.gitPath`)
- [X] T164 [US10] Aplicar el acento del tema (`--vscode-focusBorder` y botones) a botones, selección y marcas sin afectar los colores de ramas en `src/webview/theme.ts` y `src/webview/styles.css`
- [X] T165 [P] [US10] Agregar los textos de esta historia en `package.nls.es.json` y `l10n/bundle.l10n.es.json`

**Checkpoint**: Todas las historias están completas.

---

## Phase 14: Polish & Cross-Cutting Concerns

**Purpose**: Mejoras transversales, empaquetado y verificaciones manuales

- [X] T166 [P] Prueba unitaria de paridad de textos: todo texto de `vscode.l10n.t()` y de las claves de `package.nls.json` tiene su equivalente en español (AC-68), en `tests/unit/l10n/parity.test.ts`
- [X] T167 Completar las traducciones faltantes que detecte T166 en `package.nls.es.json` y `l10n/bundle.l10n.es.json`
- [X] T168 [P] Actualizar `AGENTS.md` (los comandos ya existen) y escribir el `README.md` con instalación, uso y la garantía de solo lectura
- [X] T169 Ejecutar todas las pruebas de rendimiento (AC-44, AC-45 y AC-46) y registrar el equipo de medición (CPU, memoria y disco), que es el equipo de referencia de los umbrales, y los resultados en `specs/001-gitmap-branch-map/quickstart.md`
- [X] T170 Revisar la seguridad: CSP, validación de mensajes, lista cerrada de `git`, `untrustedWorkspaces`, y ausencia de dependencias de ejecución, en `src/map/html.ts`, `src/shared/protocol.ts` y `src/git/runner.ts`
- [X] T171 Empaquetar el `.vsix` con `npm run package` (`@vscode/vsce`), comprobar que no incluye fuentes, pruebas ni mapas de fuente, instalarlo en un VS Code limpio con `code --install-extension` y repetir los escenarios 1, 2 y 5 de [quickstart.md](quickstart.md), en `package.json` y `.vscodeignore`
- [ ] T172 Prueba manual en un entorno remoto (WSL o SSH) de los escenarios 2, 9, 11 y 14 de [quickstart.md](quickstart.md): selector de carpetas del equipo remoto, actualización automática y lista por entorno (AC-43, AC-72), y registrar el resultado en `specs/001-gitmap-branch-map/quickstart.md`
- [ ] T173 Prueba manual en macOS y en Linux arm64 de los escenarios 1, 2 y 5 de [quickstart.md](quickstart.md) y registrar el resultado en `specs/001-gitmap-branch-map/quickstart.md` (SC-005)
- [ ] T174 Prueba manual de las verificaciones pendientes de [research.md](research.md) (estado del webview al reiniciar, vigilancia en WSL y SSH, atajos con foco en el mapa, colores `gitDecoration.*`, error de `reftable` en `git` viejo) y de Modo restringido (AC-69), y registrar el resultado en `specs/001-gitmap-branch-map/quickstart.md`
- [ ] T175 Prueba manual del cambio entre temas claro, oscuro y de alto contraste, del acento personalizado y de la reducción de movimiento (AC-24, AC-52, AC-65) en un VS Code real, y registrar el resultado en `specs/001-gitmap-branch-map/quickstart.md`
- [ ] T176 Ejecutar la validación completa de [quickstart.md](quickstart.md) y confirmar los AC-01 a AC-72 (AC-01 con la red desconectada), marcando en `specs/001-gitmap-branch-map/checklists/pre-plan.md` los ítems revisados

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: sin dependencias; puede empezar de inmediato
- **Foundational (Phase 2)**: depende de Setup; BLOQUEA todas las historias
- **User Stories (Phases 3 a 13)**: dependen de Foundational
  - Las historias P1 (US1 a US5 y US11) van primero, en el orden de las fases
  - Luego las P2 (US6, US7, US8) y las P3 (US9, US10)
- **Polish (Phase 14)**: depende de las historias deseadas

### User Story Dependencies

- **US1 (P1)**: tras Foundational; no depende de otras historias
- **US2 (P1)**: tras Foundational y el panel de US1 (T042); lee y dibuja el historial
- **US3 (P1)**: depende de US2 (reemplaza la asignación provisoria de carriles de T059)
- **US4 (P1)**: depende de US2 (viewport y dibujo); independiente de US3
- **US5 (P1)**: depende de US2 (selección y mapa); independiente de US3 y US4
- **US11 (P1)**: depende de la base y de las historias ya hechas para su prueba de sesión completa (T108); la regla de lint, el manifiesto y la CSP son independientes
- **US6 (P2)**: depende de US5 (selección) y de US2
- **US7 (P2)**: depende de US1 y de US4 (estado de vista); US9 agrega después las ramas ocultas y la búsqueda al estado que US7 persiste
- **US8 (P2)**: depende de US2 y de US4 (recentrado)
- **US9 (P3)**: depende de US3 (leyenda y carriles) y US5 (selección)
- **US10 (P3)**: depende de US2, US4 y US5

### Within Each User Story

- Las pruebas se escriben primero y deben fallar antes de implementar (Principio IX). Las suites de regresión T108 y T118 consolidan comprobaciones que ya fallaron primero en cada historia (cada prueba de integración verifica la instantánea de solo lectura desde US1); no son pruebas nuevas del Principio IX y se contrastan con una escritura de control
- Tipos y analizadores antes que servicios; servicios antes que comandos y vistas; núcleo antes que integración
- Cada historia termina en su *checkpoint* antes de pasar a la siguiente prioridad

### Parallel Opportunities

- Todas las tareas de Setup con [P] (T002 a T009)
- En Foundational: pruebas T012 a T017 en paralelo, y luego T018, T021 a T027
- Dentro de cada historia: todas las pruebas con [P] y los analizadores o módulos de archivos distintos
- Con más de una persona: tras US2, US3, US4 y US5 se pueden repartir; tras US5, US6, US7 y US8

---

## Parallel Example: User Story 2

```bash
# Pruebas de la historia, todas a la vez:
Task: "Prueba unitaria del analizador de git log en tests/unit/git/parse-log.test.ts"
Task: "Prueba unitaria del analizador de referencias en tests/unit/git/parse-refs.test.ts"
Task: "Prueba unitaria del orden topológico en tests/unit/graph/layout-order.test.ts"
Task: "Prueba de integración del historial en tests/integration/history.test.ts"

# Analizadores en paralelo:
Task: "Implementar el analizador de git log en src/git/parse/log.ts"
Task: "Implementar el analizador de referencias en src/git/parse/refs.ts"
```

---

## Implementation Strategy

### MVP First (US1 y US2)

1. Completar Phase 1 (Setup) y Phase 2 (Foundational)
2. Completar Phase 3 (US1) y Phase 4 (US2)
3. **PARAR Y VALIDAR**: abrir repositorios reales y comprobar que el historial completo se ve y que AC-44 se cumple
4. Seguir con US3 (carriles y colores), que vuelve correcto el mapa

### Primera versión usable (todas las P1)

1. Setup + Foundational
2. US1, US2, US3, US4, US5 y US11 en orden
3. Validar el flujo completo: abrir, recorrer, inspeccionar, y la garantía de solo lectura (AC-16)

### Incremental Delivery

1. P1 completo: mapa navegable e inspeccionable, solo lectura verificada
2. US6: cambios en el editor nativo
3. US7 y US8: varios repositorios, sesión y actualización automática
4. US9 y US10: ocultar ramas, búsqueda, teclado y comandos
5. Polish: textos, rendimiento, empaquetado y pruebas manuales en remoto

---

## Notes

- [P] = archivos distintos, sin dependencias pendientes
- La etiqueta [Story] vincula cada tarea con su historia para la trazabilidad
- Las pruebas de cada historia se escriben antes de implementar y se ven fallar; confirmar con el *commit* de las pruebas antes del de la implementación
- Cada prueba de integración que abre un repositorio verifica la instantánea de solo lectura al terminar (AC-16)
- Las pruebas de rendimiento se ejecutan aparte con `npm run test:perf` y dependen del equipo de medición, que se anota con los resultados
- Hacer commit tras cada tarea o grupo lógico; detenerse en cada *checkpoint* para validar la historia por separado
- Evitar: tareas vagas, conflictos de archivos y dependencias entre historias que rompan su independencia
- Las tareas marcadas [PROVISIONAL R16] dependen de supuestos de `research.md` R16 todavía sin confirmar (decodificación no UTF-8, último mapa válido, reglas de las flechas y umbral de 6 px; los de submódulos y permisos ya se confirmaron en la spec); resolverlos con `/speckit-clarify` antes de implementarlas
- Los ítems de `checklists/pre-plan.md` sin resolver (R16 de [research.md](research.md)) pueden cambiar tareas concretas: revisar antes de implementar

## Phase 15: Convergence

- [X] T177 Hacer que AC-46 cumpla (≥ 19 de 20 diffs en < 300 ms) en el equipo de referencia: medir el costo de las primeras aperturas en frío (450, 325, 291, 309 ms) y reducirlo (precalentar `git`/proveedor de contenido o ajustar la medición) en `src/diff/` y `tests/perf/` per AC-46 (partial)
- [ ] T178 Mostrar la ruta completa del repositorio como descripción emergente del editor del mapa, o documentar en la spec la limitación de la API de webview (no hay *tooltip* de pestaña) y ajustar FR-008 en `specs/001-gitmap-branch-map/spec.md` per FR-008 (partial)
- [X] T179 Alinear el plan con el código: `src/map/session.ts` no existe y la restauración vive en `src/map/map-serializer.ts`; actualizar `plan.md` o mover el código per plan: estructura de `src/map` (partial)
- [X] T180 [P] Agregar pruebas de integración que manejen el DOM del webview para búsqueda, ocultar ramas y teclado (hoy solo hay pruebas unitarias) en `tests/integration/` per US9 y US10 (partial)
- [ ] T181 Definir `publisher` real y la licencia (`LICENSE` y campo `license`) en `package.json` para empaquetar sin `--skip-license`, per T171 (partial)

## Phase 16: Vista "Ramas" (reemplaza la leyenda del mapa; RF-34, RF-40)

Decisiones del usuario: se mantiene la semántica de RF-40 (el mapa no se recalcula); la leyenda sale del mapa; las ramas ocultas solo duran la sesión (no se restauran al reiniciar).

- [X] T182 [P] Pruebas unitarias del protocolo: mensajes `branches` (webview a extensión, colores validados como `#rrggbb`) y `toggleBranch` (extensión a webview), en `tests/unit/protocol.test.ts` per RF-40
- [X] T183 [P] Pruebas unitarias del modelo de la vista "Ramas" (orden, ojo abierto o cerrado, entrada "merge", icono con el color) en `tests/unit/views/branches-view.test.ts` per RF-34, RF-40
- [X] T184 [P] Prueba unitaria de que el webview no dibuja leyenda y que `toggleBranch` oculta y muestra la rama y avisa con `branches`, en `tests/unit/webview/` per RF-34
- [X] T185 [P] Prueba de integración de la vista: ocultar y mostrar desde la vista, y que las ramas ocultas no se restauran al reiniciar, en `tests/integration/branches-view.test.ts` per RF-40, RF-11
- [X] T186 Implementar los mensajes `branches` y `toggleBranch` en `src/shared/protocol.ts` y el webview (`src/webview/main.ts`, `src/webview/legend.ts`, `src/webview/chrome.ts`), quitando la leyenda del mapa per RF-34
- [X] T187 Implementar la vista "Ramas" en `src/views/branches-view.ts`, registrarla en `src/extension.ts` y en `package.json` (vista, comandos, menús, textos es y en) per RF-34, RF-40
- [X] T188 Conectar `MapPanel` y `MapPanels` con la vista (rama activa, `toggleBranch`) y vaciar las ramas ocultas al restaurar la sesión en `src/map/map-panel.ts` y `src/map/map-serializer.ts` per RF-11, RF-40

## Phase 17: Detalle del commit en el panel inferior (RF-47)

Decisión del usuario: la franja le saca alto al código al revisar un diff; se ofrece la pestaña "Detalle del commit" del panel y un ajuste para elegir dónde.

- [X] T189 [P] Pruebas unitarias del protocolo: `selection` (webview a extensión), `detailsShow` y `detailsInit` (extensión a la vista del panel) y el campo `detailsInPanel` de `init`, en `tests/unit/shared/protocol.test.ts` per RF-47
- [X] T190 [P] Prueba unitaria del manifiesto: contenedor de panel, vista `gitmap.details`, ajuste `gitmap.detailsLocation` y textos en es y en, en `tests/unit/manifest.test.ts` per RF-47
- [X] T191 [P] Prueba de integración: con `panel` la vista recibe el commit seleccionado y su detalle; con `editor` no, en `tests/integration/details-view.test.ts` per RF-47
- [X] T192 Implementar los mensajes en `src/shared/protocol.ts` y `selection` en `src/webview/main.ts`; en modo panel ocultar la franja y su borde per RF-47
- [X] T193 Implementar la vista `gitmap.details` (WebviewViewProvider) en `src/views/details-view.ts`, su webview `src/webview/details.ts` y el destino de compilación en `esbuild.config.mjs` per RF-47
- [X] T194 Conectar `MapPanel` y `MapPanels` con la vista, el ajuste `gitmap.detailsLocation`, el manifiesto y los textos es y en per RF-47

## Phase 18: Convergence

- [ ] T195 Reconciliar el PRD, la spec y `quickstart.md` con el detalle en el panel y la vista "Ramas": RF-24, RF-36, AC-47 y AC-50 siguen diciendo que la franja está debajo del mapa en el editor, y los pasos 7 y 10 de `quickstart.md` mandan a ocultar ramas desde la leyenda; deben decir que la franja va en el panel por defecto (RF-47) y que las ramas se ocultan desde la vista "Ramas" (RF-34, RF-40) per RF-47 (contradicts)
- [ ] T196 [P] Agregar una prueba que compruebe que el webview oculta la franja y no deja hueco en el mapa cuando `init` trae `detailsInPanel` en verdadero, y la muestra cuando es falso, en `tests/unit/webview/` o `tests/perf/webview-behavior.test.ts` per RF-47 (partial)
- [ ] T197 [P] Agregar una prueba de integración de ocultar y mostrar una rama desde la vista "Ramas" cuando la pestaña del mapa está oculta (camino sin webview en `MapPanel.toggleBranch`), en `tests/integration/branches-view.test.ts` per RF-40 (partial)
- [ ] T198 [P] Agregar una prueba de integración de que la pestaña "Detalle del commit" se revela una sola vez por sesión y sin tomar el foco, en `tests/integration/details-view.test.ts` per RF-47 (partial)

## Phase 19: Tooltip de rama, barras de fecha y hora, ir al origen y anillo de color (RF-48 a RF-50)

- [X] T199 [P] Pruebas unitarias del color del anillo de selección (color de la rama del commit) en `tests/unit/webview/ring.test.ts` per AC-65
- [X] T200 [P] Pruebas unitarias de la barra de fecha y hora: formato DD/MM/AAAA y HH:MM, ralo por zoom, commits que llevan barra, en `tests/unit/webview/time-bars.test.ts` per RF-49
- [X] T201 [P] Pruebas unitarias de qué rama hay bajo el cursor (línea de una rama, commit, segmento sin rama, ramas ocultas), en `tests/unit/webview/branch-hit.test.ts` per RF-48
- [X] T202 [P] Pruebas unitarias del origen de una rama (primer commit propio, punta si no tiene, rama desconocida), en `tests/unit/webview/branch-origin.test.ts`, y del mensaje `goToBranch` en `tests/unit/shared/protocol.test.ts` per RF-50
- [X] T203 Implementar el color del anillo y las barras de fecha y hora en `src/webview/canvas-renderer.ts` y `src/webview/time-bars.ts` per AC-65, RF-49
- [X] T204 Implementar la descripción emergente de rama en `src/webview/branch-hit.ts` y `src/webview/main.ts` per RF-48
- [X] T205 Implementar ir al origen de la rama: `src/webview/branch-origin.ts`, mensaje `goToBranch` en `src/shared/protocol.ts`, comando `gitmap.goToBranch` en `src/views/branches-view.ts`, `src/map/map-panel.ts` y el manifiesto per RF-50
- [X] T206 [P] Prueba de integración: el click en una rama de la vista "Ramas" selecciona el primer commit propio y el ojito sigue ocultando, en `tests/integration/branches-view.test.ts` per RF-50

## Phase 20: Ubicación del diff (RF-51)

- [X] T207 [P] Prueba de integración de AC-77 en `tests/integration/changes.test.ts`: con `tab` el diff queda en el grupo del mapa sin crear grupos; con `beside`, en otro grupo
- [X] T208 Implementar el ajuste `gitmap.diffLocation` en `src/diff/open-diff.ts`, `package.json`, `package.nls*.json` per RF-51 (depende de T207)

## Phase 21: Ramas muertas en gris (RF-52)

- [X] T209 [P] Pruebas unitarias de AC-78 en `tests/unit/graph/branch-kind.test.ts`, `lines.test.ts` y `layout-order.test.ts`: la línea `unnamed` es gris
- [X] T210 Colorear `unnamed` en gris en `src/graph/branch-kind.ts` y `src/graph/lines.ts` per RF-52 (depende de T209)

## Phase 22: Integraciones por squash (RF-53)

- [X] T211 [P] Pruebas unitarias de AC-79 en `tests/unit/graph/squash.test.ts` y de `%T` en `tests/unit/git/parse-log.test.ts`
- [X] T212 Leer el árbol en `src/git/history.ts` y `src/git/parse/log.ts` e inferir la arista de squash en `src/graph/layout.ts` per RF-53 (depende de T211)
