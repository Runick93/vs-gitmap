# Quickstart: validar GitMap para VS Code

**Feature**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Contratos**: [contracts/](contracts/)

Guía para comprobar de punta a punta que la extensión funciona. Los comandos `npm run ...` son los nombres previstos para los *scripts* de `package.json` y existirán cuando se implementen las tareas; esta guía no contiene código de la implementación.

## Prerrequisitos

- VS Code 1.90 o superior.
- `git` 2.30 o superior en el `PATH` (2.45 o superior para probar `reftable`).
- Node 20 o superior y `npm`.
- Para el rendimiento del webview: los navegadores de Playwright (`npx playwright install chromium`).
- Para probar entornos remotos: la extensión de VS Code para WSL, SSH o Dev Containers.

## Preparación

```powershell
npm ci
npm run build
```

Para depurar, abrí la carpeta del proyecto en VS Code y pulsá `F5` (*Extension Development Host*).

## Comprobaciones automáticas

```powershell
npm run lint
npm run typecheck
npm run test:unit
npm run test:integration
```

- `lint` y `typecheck` deben terminar sin advertencias.
- `test:unit` (Vitest) cubre el parseo de `git`, el layout, la lista cerrada de comandos y la lógica del webview.
- `test:integration` (`@vscode/test-cli`) abre un VS Code real y recorre las historias de la spec; cada prueba que abre un repositorio verifica además que `.git` y el árbol de trabajo no cambian (AC-16).

## Repositorios de prueba

```powershell
npm run fixtures
```

Genera, en una carpeta temporal fuera del proyecto, repositorios con `git fast-import`: lineal, con merges, con `develop` integrada por Pull Request, con tags, con `HEAD` suelto, vacío, dañado, *worktree*, con binarios y con archivos que no son UTF-8, y los de rendimiento de 5.000 y 10.000 commits.

## Escenarios de validación manual

Cada escenario indica los requisitos que comprueba.

1. **Primer uso** (AC-01, AC-02): sin repositorios, la vista "GitMap" muestra "Tu historial, en perspectiva." y el botón "Abrir carpeta".
2. **Abrir y validar** (AC-03 a AC-05): elegí el repositorio lineal; se abre el mapa. Elegí una subcarpeta y una carpeta común; se rechazan con un mensaje. Elegí un *worktree*; se abre.
3. **Duplicados** (AC-06): elegí la misma carpeta con otras mayúsculas y con barra final; se enfoca el mapa existente.
4. **"Sin datos"** (AC-07 a AC-09, AC-71): abrí el repositorio vacío, el dañado, y con `gitmap.gitPath` apuntando a un ejecutable inexistente y a uno de versión anterior a 2.30.
5. **Mapa** (AC-17 a AC-26, AC-49): comprobá carriles, colores, nodos huecos, aristas de merge, etiquetas y `HEAD`; alterná entre un tema claro, uno oscuro y uno de alto contraste (AC-24).
6. **Navegación** (AC-29 a AC-32, AC-48, AC-53): zoom con la rueda, límites de 10 % y 400 %, paneo con click derecho, ajustar vista, restablecer con `Ctrl+0`.
7. **Franja** (AC-33, AC-35 a AC-37, AC-50, AC-51, AC-61 a AC-63): seleccioná commits normales, de merge y revert; copiá el hash; arrastrá el borde de la franja.
8. **Cambios del commit** (AC-34, AC-38 a AC-42): doble click en un commit; comprobá la lista, los estados, el diff nativo, el commit inicial, el selector de padre y los binarios.
9. **Actualización** (AC-27, AC-28, AC-70, SC-012): desde una terminal externa hacé un commit y un cambio de rama; el mapa se actualiza en menos de 1 s. Repetí con el mapa en una pestaña oculta.
10. **Ocultar y buscar** (AC-54 a AC-60): ocultá ramas desde la leyenda y buscá por hash.
11. **Repositorios y sesión** (AC-10 a AC-15, AC-72): workspace con dos repositorios; agregá uno externo; cerrá y quitá; reiniciá VS Code; eliminá una carpeta y reabrí.
12. **Teclado y comandos** (AC-64 a AC-67): recorré el mapa con flechas, `Enter`, `+` y `−`; probá la paleta con `GitMap:` y el menú del Explorador.
13. **Idioma e integridad** (AC-68, AC-69, AC-16): cambiá el idioma de VS Code a español e inglés; abrí un workspace en Modo restringido; comprobá `git status` y `.git` sin cambios.
14. **Remoto** (AC-43, AC-72): repetí los escenarios 2, 9 y 11 en una ventana de WSL o SSH.

## Rendimiento

```powershell
npm run test:perf
```

- AC-44: abre 20 veces el repositorio de 5.000 commits y comprueba que al menos 19 aperturas llegan al primer dibujo en menos de 1,5 s.
- AC-46: abre 20 veces el diff de un archivo de 5.000 líneas y comprueba que al menos 19 lo muestran en menos de 300 ms.
- AC-45: en un navegador, carga el bundle del webview con el repositorio de 5.000 commits, realiza 10 s de zoom y paneo y comprueba que al menos el 95 % de los cuadros llega a 60 FPS.
- Anotá el equipo de medición (CPU, memoria y disco) junto con los resultados.

## Verificaciones pendientes de la investigación

Estas comprobaciones cierran los puntos marcados **[a validar]** en [research.md](research.md):

- El estado del webview se conserva al reiniciar VS Code con el panel serializado (R7).
- Los eventos de `git commit` y `git checkout` llegan al vigilante en WSL y SSH (R9).
- Con el foco en el mapa, `Ctrl+0` y `Ctrl+F` llegan al webview y no al *workbench* (R11).
- Los identificadores de color `gitDecoration.*` para agregado y renombrado existen en 1.90 (R10).
- El mensaje de `git` ante `reftable` desconocido en versiones 2.30 a 2.44 (R2).

## Empaquetado

```powershell
npm run package
```

Genera el `.vsix`. Instalalo en un VS Code limpio con `code --install-extension` y repetí los escenarios 1, 2 y 5. Comprobá que el paquete no incluye fuentes, pruebas ni mapas de fuente.

## Resultados registrados (Polish)

### Equipo de medición (T169)

Intel Core i7-8700T (12 hilos lógicos), 16 GB de RAM, SSD local, Windows 11 Pro. Es el equipo de referencia de los umbrales.

| Criterio | Umbral | Resultado |
|----------|--------|-----------|
| AC-44 | ≥ 19 de 20 aperturas en < 1,5 s | Cumple: mediana de 726 ms |
| AC-45 | ≥ 95 % de los cuadros a 60 FPS | Cumple en la corrida de `test:perf` |
| AC-46 | ≥ 19 de 20 diffs en < 300 ms | **No cumple hoy en este equipo**: las primeras ~4 aperturas tardan 290 a 450 ms y el resto ~215 ms. La versión previa a la vigilancia (US7) y la compilación sin vigilante fallan igual, así que es del entorno (arranque en frío). Pendiente: volver a medir en un equipo menos cargado o con una apertura de calentamiento |

### Revisión de seguridad (T170)

- CSP estricta con *nonce* en `src/map/html.ts`: sin `unsafe-inline` en scripts, sin red, solo recursos empaquetados.
- Mensajes del webview validados contra `src/shared/protocol.ts` antes de actuar.
- `git` solo desde `src/git/runner.ts`, con lista cerrada, `GIT_OPTIONAL_LOCKS=0` y diff externo, `textconv` y `core.fsmonitor` desactivados; una regla de lint impide `child_process` fuera de `src/git/`.
- `untrustedWorkspaces` en `false`: no se activa en Modo restringido.
- Sin dependencias de ejecución.

### Empaquetado (T171)

`vsce package` genera un `.vsix` de 12 archivos y 60 KB: sin fuentes, pruebas ni mapas de fuente (`.vscodeignore` incluye solo `*.js` y `*.css` de `dist`). Se empaquetó con `--skip-license --allow-missing-repository`: falta decidir `publisher` (hoy `gitmap`, provisorio) y la licencia. La instalación en un VS Code limpio queda para la prueba manual.
