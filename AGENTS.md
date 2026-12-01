# AGENTS.md — GitMap para VS Code

Guía para agentes de código (Claude Code y otros) que trabajan en este repositorio.

## Qué es el proyecto

Extensión de VS Code, de solo lectura, que dibuja el mapa horizontal de ramas locales de un repositorio Git, permite explorarlo con zoom y paneo, e inspeccionar cada commit. El diff de cada commit usa el editor de diferencias nativo de VS Code.

## Fuentes de verdad

- `docs/PRD.md`: requisitos funcionales (RF), no funcionales (RNF), criterios de aceptación (AC) y fuera de alcance. Ante cualquier contradicción, vale el PRD.
- `.specify/memory/constitution.md`: principios que no se negocian. Léela antes de proponer o cambiar código.
- `docs/guia-speckit-claude.md`: flujo de trabajo con Spec Kit.
- `docs/design/GitMap-Linear-v5.html`: maqueta del mapa y la franja (todavía no está en este repo).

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

A definir en el plan (`/speckit-plan`). Hasta entonces no hay código, dependencias ni comandos de build o test; no inventes ninguno. Cuando se apruebe el plan, completar esta sección con el stack elegido y los comandos de lint, tipos, tests y empaquetado.

## Flujo de trabajo (Spec Kit)

Seguir el orden de `docs/guia-speckit-claude.md`: constitution, specify, clarify, checklist, plan, tasks, analyze, implement y converge. Los skills `speckit-*` están en `.claude/skills/` y los artefactos de cada feature en `specs/`. No saltar pasos ni implementar antes de resolver los hallazgos `CRITICAL` de `/speckit-analyze`.

## Convenciones

- Idioma: la documentación y los textos de la interfaz de referencia están en español rioplatense; el código, los identificadores y los mensajes de commit, en inglés.
- Commits: mensajes en inglés con prefijo convencional (`docs:`, `feat:`, `fix:`, `chore:`, `test:`). No hacer push ni commit sin que el usuario lo pida.
- Ante ambigüedad, preguntar antes de decidir y registrar toda suposición en la especificación o el plan.
