# GitMap para VS Code Constitution

## Core Principles

### I. Solo lectura estricta (NON-NEGOTIABLE)
GitMap DEBE operar únicamente en modo lectura sobre los repositorios y sobre el workspace.
- Ninguna acción de la extensión DEBE crear, modificar ni eliminar archivos dentro de la carpeta
  del repositorio, de su directorio `.git` ni de la carpeta `.vscode` del workspace.
- Solo se DEBEN ejecutar comandos de lectura de `git` (por ejemplo `log`, `for-each-ref`,
  `rev-parse`, `diff-tree`, `cat-file`), siempre con `GIT_OPTIONAL_LOCKS=0`, sin tocar el índice,
  sin crear bloqueos y sin comparar contra el directorio de trabajo.
- La persistencia DEBE usar únicamente el almacenamiento de VS Code (RNF-07).

Justificación: el producto es un visualizador; cualquier escritura rompe la confianza del usuario
y los requisitos RF-12 y RNF-03. Todo cambio se verifica con AC-16 (`git status` y `.git` sin cambios).

### II. 100 % local y offline
La extensión DEBE funcionar sin red, sin cuentas y sin telemetría propia ni de terceros.
- Ningún dato de repositorios, rutas ni código fuente DEBE salir del equipo.
- Los webviews DEBEN usar una política de seguridad de contenido (CSP) estricta, sin cargar
  recursos remotos, y solo recursos empaquetados con la extensión (RNF-02).
- No se DEBEN agregar dependencias que realicen llamadas de red o recolecten métricas.

Justificación: privacidad del código del usuario y uso inmediato sin conexión (RF-01).

### III. Nunca ejecutar configuración del repositorio
Los repositorios abiertos se DEBEN tratar como no confiables.
- Toda invocación de `git` DEBE desactivar el diff externo, los *drivers* de conversión de texto
  (`textconv`) y `core.fsmonitor` (RNF-10).
- La extensión NO DEBE activarse en Modo restringido del Workspace Trust.
- NO se DEBEN ejecutar hooks, scripts ni comandos definidos por la configuración del repositorio.

Justificación: leer un historial no puede ser un vector de ejecución de código.

### IV. Rendimiento sin bloquear la interfaz
La lectura de `git`, el cálculo de carriles y la obtención de diffs NO DEBEN bloquear el hilo del
webview ni el proceso de VS Code.
- Se DEBEN cumplir los objetivos medibles: primer render de 5.000 commits en menos de 1,5 s
  (p95, AC-44), zoom y paneo a 60 FPS o más (p95, AC-45) y apertura de un diff de hasta
  5.000 líneas en menos de 300 ms (p95, AC-46).
- El historial se DEBE leer en flujo, sin límite fijo de commits, y dibujar con recorte por
  viewport.
- Toda regresión de estos objetivos DEBE tratarse como defecto bloqueante.

Justificación: la fluidez es la propuesta de valor frente a los gráficos de ramas existentes.

### V. Solo APIs públicas y estables de VS Code
La extensión DEBE apoyarse exclusivamente en APIs públicas, documentadas y estables de VS Code,
dentro de la versión mínima soportada (1.90).
- No se DEBEN usar APIs propuestas, comandos internos no documentados ni modificaciones del DOM
  del workbench.
- El diff de cada commit DEBE usar el editor de diferencias nativo; no se implementa un
  visualizador de diff propio (RF-27).

Justificación: la compatibilidad entre versiones de VS Code y la integración con el tema y las
opciones del usuario.

### VI. Interfaz accesible y adaptada al tema
La interfaz DEBE adoptar el tema activo de VS Code (claro, oscuro y alto contraste) y ser operable
con teclado.
- Los colores DEBEN derivar de las variables del tema, con contraste mínimo de 4,5:1 (RNF-09).
- El mapa DEBE poder recorrerse con el teclado y anunciar la selección a lectores de pantalla
  (RF-44), y respetar la preferencia de movimiento reducido.
- Los textos DEBEN estar disponibles en español e inglés (RNF-08).

Justificación: una extensión forma parte del editor y debe ser utilizable por todos.

### VII. Alcance acotado al PRD
`docs/PRD.md` es la fuente de verdad del producto. Toda funcionalidad DEBE trazarse a un
requisito (RF/RNF) o criterio de aceptación (AC) del PRD.
- Nada de lo listado en "Fuera de Alcance" DEBE implementarse.
- Ante una contradicción entre otro documento y el PRD, vale el PRD.
- Un cambio de alcance DEBE pasar primero por una enmienda del PRD.

Justificación: evita crecimiento de alcance y mantiene la trazabilidad.

### VIII. Preguntar antes de inventar
Cuando un requisito sea ambiguo, falte información o exista más de una interpretación razonable,
se DEBE preguntar al usuario antes de decidir. No se DEBEN inventar requisitos, comportamientos
ni valores que el PRD no defina; si se asume algo, DEBE quedar registrado de forma explícita en
la especificación o el plan.

Justificación: las suposiciones silenciosas generan retrabajo y se desvían del PRD.

### IX. Tests antes de integrar (NON-NEGOTIABLE)
Las pruebas DEBEN escribirse antes de la implementación de cada historia y DEBEN fallar antes de
que exista el código que las satisface.
- Se DEBEN cubrir con pruebas unitarias el parseo de `git` y el cálculo de carriles, con pruebas
  de integración en un VS Code real la apertura, la restauración y los diffs, y con pruebas de
  rendimiento AC-44 a AC-46.
- Ningún cambio se DEBE integrar con pruebas fallando ni sin la verificación de solo lectura
  (AC-16) cuando toque la lectura de repositorios.

Justificación: protege los principios I y IV, que son los más fáciles de romper sin notarlo.

## Restricciones Adicionales

- Plataformas: VS Code 1.90 o superior en Windows, macOS y Linux, y en entornos remotos (WSL,
  SSH, Dev Containers) como extensión de workspace. No se admiten VS Code para la Web ni
  workspaces virtuales.
- Lenguaje y herramientas: TypeScript en modo estricto; el stack concreto (empaquetado, framework
  de pruebas y bibliotecas) se define en `/speckit-plan` y se registra en la guía de desarrollo.
- Git: se DEBE usar el ejecutable `git` del usuario (`gitmap.gitPath`, luego `git.path`, luego
  `PATH`) con versión mínima a confirmar en la planificación; no se embebe una biblioteca Git.
- Dependencias: toda dependencia de ejecución nueva DEBE justificarse por escrito, ser compatible
  con los Principios I a III y no ampliar de forma innecesaria el tamaño del paquete.

## Flujo de Desarrollo y Compuertas de Calidad

- El trabajo sigue el flujo de Spec Kit descrito en `docs/guia-speckit-claude.md`: constitution,
  specify, clarify, checklist, plan, tasks, analyze, implement y converge.
- Antes de implementar, los hallazgos `CRITICAL` de `/speckit-analyze` DEBEN estar resueltos.
- Cada pull request o rama DEBE verificar el cumplimiento de esta constitución y pasar lint,
  chequeo de tipos y todas las pruebas.
- Los cambios que afecten a la lectura de repositorios, a la ejecución de `git` o a los
  webviews (CSP) DEBEN incluir evidencia de los Principios I, II y III.
- Se DEBE probar a mano el `.vsix` empaquetado en un VS Code real antes de publicar.

## Governance

Esta constitución prevalece sobre cualquier otra práctica del proyecto.
- Enmiendas: se proponen por escrito, con su justificación y el impacto sobre los artefactos de
  Spec Kit, y requieren la aprobación explícita del responsable del producto. Toda enmienda DEBE
  actualizar la versión y la fecha de última modificación.
- Versionado (semántico): MAJOR por eliminar o redefinir un principio de forma incompatible;
  MINOR por agregar un principio o sección, o ampliar materialmente su guía; PATCH por
  aclaraciones y correcciones de redacción.
- Cumplimiento: toda revisión DEBE verificar los principios. Toda complejidad o excepción a un
  principio DEBE justificarse por escrito; los Principios I, II, III y IX no admiten excepciones.
- Guía de desarrollo: usar `AGENTS.md` para la orientación diaria; ante contradicción vale esta
  constitución.

**Version**: 1.0.0 | **Ratified**: 2026-12-01 | **Last Amended**: 2026-12-01
