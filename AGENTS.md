# AGENTS.md — GitMap para VS Code

Guía para agentes de código (Claude Code y otros) que trabajan en este repositorio.

## Qué es el proyecto

Extensión de VS Code, de solo lectura, que dibuja el mapa horizontal de ramas locales de un repositorio Git, permite explorarlo con zoom y paneo, e inspeccionar cada commit. El diff de cada commit usa el editor de diferencias nativo de VS Code.

## Fuentes de verdad

- `docs/PRD.md`: requisitos funcionales (RF), no funcionales (RNF), criterios de aceptación (AC) y fuera de alcance. Ante cualquier contradicción, vale el PRD.
- `.specify/memory/constitution.md`: principios que no se negocian. Léela antes de proponer o cambiar código.
- `specs/001-gitmap-branch-map/`: spec, plan, modelo de datos, contratos y quickstart de la feature.
- `docs/guia-speckit-claude.md`: flujo de trabajo con Spec Kit.
- `docs/design/GitMap-Linear-v5.html` (con las capturas `maqueta-mapa.png` y `maqueta-panel.png`): maqueta del mapa y la franja, copiada del proyecto de escritorio. Es una referencia visual de la app de escritorio: la barra lateral, el encabezado, "Apariencia" y el panel inspector no se implementan (los reemplaza la interfaz de VS Code). Ante una diferencia, vale el PRD.

## Reglas que no se negocian

Resumen de la constitución; ante duda, vale la constitución.

- **Solo lectura:** nunca escribir en el repositorio, en su `.git` ni en `.vscode`. Solo comandos de lectura de `git`, siempre con `GIT_OPTIONAL_LOCKS=0`. La persistencia va en el almacenamiento de VS Code.
- **Local y offline:** sin red ni telemetría; CSP estricta en los webviews y solo recursos empaquetados.
- **Repos no confiables:** desactivar diff externo, `textconv` y `core.fsmonitor` en cada invocación de `git`; no activarse en Modo restringido.
- **Rendimiento:** no bloquear el hilo del webview ni el proceso de VS Code; cumplir AC-44 (1,5 s para 5.000 commits), AC-45 (60 FPS) y AC-46 (300 ms por diff).
- **APIs de VS Code:** solo públicas y estables (versión mínima 1.90); el diff usa el editor nativo.
- **Interfaz:** adaptada al tema de VS Code, accesible por teclado, en español e inglés.
- **Alcance:** nada de "Fuera de Alcance" del PRD.
- **Tests primero:** escribirlos antes de implementar y verlos fallar.

## Stack y comandos

Definido en `specs/001-gitmap-branch-map/plan.md` (detalle y alternativas en `research.md`).

- **Lenguaje:** TypeScript 5.x en modo estricto, objetivo ES2022. Extension host sobre Node 20 (VS Code 1.90 o superior) y webview sobre el Chromium de VS Code.
- **Dependencias de ejecución:** ninguna (solo la API de VS Code y el `git` del usuario). No agregar una sin justificarla por escrito (constitución, Restricciones Adicionales).
- **Compilación:** `esbuild` con tres destinos: `extension` (Node, `vscode` externo), `worker` (`worker_threads`: lectura de `git` y layout) y `webview` (navegador, sin frameworks). Empaquetado con `@vscode/vsce`.
- **Mapa:** Canvas 2D con recorte por viewport y capa accesible paralela. Vistas con `TreeView`, diff con `vscode.diff` y un `TextDocumentContentProvider` de solo lectura (esquema `gitmap-blob`).
- **Git:** solo `child_process.spawn` desde `src/git/runner.ts`, con la lista cerrada de `specs/001-gitmap-branch-map/contracts/git-commands.md`. Ningún otro módulo usa `child_process`.
- **Persistencia:** `globalState` y el estado del webview (`WebviewPanelSerializer`); nunca archivos en el repositorio ni en `.vscode`.
- **Textos:** `vscode.l10n` y `package.nls*.json` (español e inglés).
- **Pruebas:** Vitest (unitarias), `@vscode/test-cli` con `@vscode/test-electron` (integración), generadores con `git fast-import` y Playwright solo para medir AC-45. Calidad con ESLint y Prettier.
- **Estructura:** `src/{shared,git,graph,repos,views,map,diff,watch,commands,l10n,webview}` y `tests/{unit,integration,perf,fixtures}`, como en el plan.

### Comandos

Son los *scripts* de `package.json` (detalle en `specs/001-gitmap-branch-map/quickstart.md`). Con las fases 1 y 2 de `tasks.md` hechas funcionan `build`, `lint`, `typecheck`, `test:unit`, `test:integration` y `fixtures`; `test:perf` espera `tests/perf/` (T086 y las pruebas de rendimiento) y `package` espera la fase de empaquetado. Lo que depende de tareas pendientes no se debe dar por funcionando.

| Para | Comando previsto |
|------|------------------|
| Instalar | `npm ci` |
| Compilar | `npm run build` |
| Lint y formato | `npm run lint` |
| Tipos | `npm run typecheck` |
| Unitarias | `npm run test:unit` |
| Integración | `npm run test:integration` |
| Rendimiento (AC-44 a AC-46) | `npm run test:perf` |
| Repositorios de prueba | `npm run fixtures` |
| Empaquetar | `npm run package` |

### Reglas de código derivadas del plan

- Una regla de lint prohíbe APIs de escritura de archivos en `src/` y el uso de `child_process` fuera de `src/git/`.
- `src/shared`, `src/git/parse` y `src/graph` no importan `vscode`; `src/webview` no importa `vscode` ni módulos de Node.
- Las pruebas de cada historia se escriben antes de su implementación; toda prueba de integración que abre un repositorio verifica que `.git` y el árbol de trabajo no cambian (AC-16).

## Flujo de trabajo (Spec Kit)

Seguir el orden de `docs/guia-speckit-claude.md`: constitution, specify, clarify, checklist, plan, tasks, analyze, implement y converge. Los skills `speckit-*` están en `.claude/skills/` y los artefactos de cada feature en `specs/`. No saltar pasos ni implementar antes de resolver los hallazgos `CRITICAL` de `/speckit-analyze`.

## Convenciones

- Idioma: la documentación y los textos de la interfaz de referencia están en español rioplatense; el código, los identificadores y los mensajes de commit, en inglés.
- Commits: mensajes en inglés con prefijo convencional (`docs:`, `feat:`, `fix:`, `chore:`, `test:`). No hacer push ni commit sin que el usuario lo pida.
- Ante ambigüedad, preguntar antes de decidir y registrar toda suposición en la especificación o el plan.
