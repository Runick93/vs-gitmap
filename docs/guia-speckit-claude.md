# Guía de flujo Spec Kit — GitMap para VS Code

Guía paso a paso para desarrollar la extensión **GitMap para VS Code** usando Spec Kit sobre `docs/PRD.md` y `AGENTS.md`.

> **Antes de empezar:** hacé un commit inicial (con `docs/PRD.md`, `AGENTS.md`, `CLAUDE.md` y `.specify/`) para poder revisar y revertir lo que genera cada paso. En este repo todavía no existen `AGENTS.md`, `CLAUDE.md` ni `.specify/`: creá los dos primeros (con el stack y las reglas de solo lectura, dejando "a definir en el plan" donde corresponda) e inicializá Spec Kit antes del Paso 1. Spec Kit no crea una rama Git por feature salvo que actives la extensión `git` (`--extension git` al inicializar).

> **Cambio de alcance respecto a la versión de escritorio:** el diff usa el editor de diferencias nativo de VS Code (RF-27), no un visualizador propio. No pidas a Spec Kit que lo implemente.

---

## Paso 1. Constitution (una vez por proyecto)
Fija las reglas que no se negocian. Queda en `.specify/memory/constitution.md`.

```text
/speckit-constitution Basate en docs/PRD.md y AGENTS.md. Principios: solo lectura estricta sobre repositorios y .git (nunca escribir ni tocar archivos del repo ni de .vscode; solo comandos de lectura de git con GIT_OPTIONAL_LOCKS=0), 100 % local y offline sin red ni telemetría y con CSP estricta en los webviews, nunca ejecutar configuración del repositorio (diff externo, textconv, fsmonitor), rendimiento sin bloquear el hilo de interfaz ni el proceso de VS Code (AC-44 a AC-46), usar solo APIs públicas y estables de VS Code, interfaz accesible y adaptada al tema de VS Code, alcance acotado al PRD, preguntar antes de inventar, tests antes de integrar.
```

---

## Paso 2. Specify
Describí el qué y el por qué, sin tecnología. Genera `specs/001-<nombre>/spec.md` y su checklist de calidad. Puede hacer hasta 3 preguntas.

```text
/speckit-specify Creá la especificación a partir de docs/PRD.md. Cubrí todos los requisitos funcionales (RF-01 a RF-46), no funcionales (RNF-01 a RNF-11) y criterios de aceptación (AC-01 a AC-70), respetá las decisiones de plataforma del PRD y no agregues nada de Fuera de alcance.
```

---

## Paso 3. Clarify
Hace hasta 5 preguntas por pasada y escribe las respuestas en la spec. Repetilo si quedan dudas (por ejemplo, `HEAD` suelto que ninguna rama local alcanza, asignación de carriles y colores por tema, fecha de autor o de commit, *worktrees* y submódulos con `.git` como archivo, etiquetas largas, *debounce* del watcher o bloqueos de `.git`, versión mínima de `git` y de VS Code, comportamiento en Modo restringido, atajos que choquen con los de VS Code, o qué hacer con `reftable`).

```text
/speckit-clarify
```

---

## Paso 4. Checklist (opcional)
Revisa la calidad de los requisitos, no el código. Revisás cada ítem y marcás `[x]` cuando se cumple. Se puede correr antes de `plan` o después.

```text
/speckit-checklist Revisión previa al plan: completitud, claridad, casos borde (repos vacíos/dañados/eliminados, `git` ausente o viejo, binarios, texto no UTF-8, rutas duplicadas entre sistemas operativos y enlaces simbólicos, mapas en pestañas ocultas, restauración de sesión, entornos remotos, Modo restringido, temas claro/oscuro/alto contraste), garantía de solo lectura, accesibilidad por teclado y criterios de rendimiento.
```

---

## Paso 5. Plan
Define la tecnología y arquitectura. Genera `plan.md`, `research.md` y, según el proyecto, `data-model.md`, `contracts/` y `quickstart.md`. El stack de abajo es una propuesta: ajustalo antes de correrlo.

```text
/speckit-plan Stack: TypeScript en modo estricto sobre Node (extension host de VS Code 1.90 o superior), extensión de workspace (extensionKind workspace) empaquetada con esbuild y publicada como .vsix con vsce; mapa dibujado en un webview con Canvas 2D y viewport culling, sin frameworks de UI, con CSP estricta y recursos locales; lectura Git ejecutando el binario git con child_process (solo comandos de lectura, GIT_OPTIONAL_LOCKS=0, sin diff externo, textconv ni fsmonitor), con git.path de la extensión Git integrada y el ajuste gitmap.gitPath; lectura en flujo, cálculo de carriles y diffs fuera del hilo del webview; vigilancia de HEAD, refs y packed-refs con debounce; vista de repositorios y vista "Cambios del commit" con TreeView, diff con vscode.diff y un TextDocumentContentProvider de solo lectura; sesión con WebviewPanelSerializer y persistencia en globalState (nunca archivos en el repo); textos con vscode.l10n y package.nls (es/en); tests unitarios del parseo y del layout con Vitest, de integración con @vscode/test-cli y @vscode/test-electron, y pruebas de rendimiento (AC-44 a AC-46); lint con ESLint y formato con Prettier. Respetá AGENTS.md.
```

Cuando apruebes el plan, reemplazá en `AGENTS.md` los "a definir en el plan" por las librerías elegidas.

---

## Paso 6. Tasks
Genera `tasks.md` con tareas ordenadas por fases e historias de usuario. Pedí explícitamente los tests antes de la implementación de cada historia.

```text
/speckit-tasks Incluí tareas de tests (unitarios, integración en un VS Code real con @vscode/test-electron, verificación de solo lectura AC-16 y pruebas de rendimiento para AC-44, AC-45 y AC-46) y escribilas antes de la implementación de cada historia. Incluí una tarea de empaquetado del .vsix y otra de prueba manual en un entorno remoto (WSL o SSH).
```

---

## Paso 7. Analyze
Cruza `spec.md`, `plan.md` y `tasks.md` sin modificar archivos. Resolvé todo lo `CRITICAL` antes de implementar y volvé a correrlo.

```text
/speckit-analyze
```

Si encuentra problemas, pedí las correcciones antes de aplicarlas:

```text
Proponé las correcciones para los hallazgos y mostrámelas antes de aplicarlas.
```

---

## Paso 8. Implement
Ejecuta las tareas y las marca `[X]` en `tasks.md`. Si hay checklists con ítems sin marcar, frena y pregunta si seguís igual. Avanzá por fases y revisá en cada corte; para probar la extensión, abrí el proyecto en VS Code y pulsá `F5` (Extension Development Host).

```text
/speckit-implement Hacé solo la Phase 1 y la Phase 2, y frená para que revise.
```

Para continuar con lo que falta:

```text
/speckit-implement
```

---

## Paso 9. Converge
Compara el código contra `spec.md`, `plan.md` y `tasks.md`, y agrega como tareas lo que falte. Alterná con `/speckit-implement` hasta que informe que convergió.

```text
/speckit-converge
```

### Verificación final manual
- Lint, formato y tipos: `npm run lint`, `npx prettier --check .` y `npx tsc --noEmit`
- Tests: `npm test` (unitarios e integración) y las pruebas de rendimiento (AC-44, AC-45, AC-46)
- Empaquetar con `npx vsce package`, instalar el `.vsix` en VS Code 1.90 o superior y probarlo con repositorios reales (vacío, con merges y tags, cambios externos desde terminal, binarios, `worktree`, repositorio dañado) en Windows y, si es posible, en macOS, Linux y una ventana remota (WSL o SSH)
- Verificar a mano que `git status` y `.git` no cambian tras usar la extensión (AC-16), que los temas claro, oscuro y de alto contraste se ven bien (AC-24) y que no se activa en Modo restringido (AC-69)
