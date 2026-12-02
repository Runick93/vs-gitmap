# Contrato: contribuciones de la extensión a VS Code

**Feature**: [spec.md](../spec.md) | **Research**: R12, R13, R14 y R17 en [research.md](../research.md)

Lo que la extensión expone al usuario a través del manifiesto (`package.json`). Los textos visibles se definen en `package.nls.json` (inglés) y `package.nls.es.json` (español).

## Manifiesto

| Campo | Valor |
|-------|-------|
| `name` | `gitmap` |
| `engines.vscode` | `^1.90.0` |
| `extensionKind` | `["workspace"]` |
| `main` | `./dist/extension.js` |
| `l10n` | `./l10n` |
| `categories` | `["SCM Providers", "Visualization"]` |
| `capabilities.untrustedWorkspaces` | `{ "supported": false }` |
| `capabilities.virtualWorkspaces` | `{ "supported": false }` |
| `activationEvents` | `onView:gitmap.repositories`, `onWebviewPanel:gitmap.map` (los comandos activan por sí solos) |

## Contenedor y vistas

| Id | Tipo | Contenido |
|----|------|-----------|
| `gitmap` | contenedor en la barra de actividad | Vistas de la extensión |
| `gitmap.repositories` | vista de árbol "Repositorios" | Lista de repositorios (FR-007); insignia con la cantidad; `viewsWelcome` con "Tu historial, en perspectiva." y el botón "Abrir carpeta" cuando no hay repositorios (FR-002) |
| `gitmap.commitChanges` | vista de árbol "Cambios del commit" | Archivos de texto del commit seleccionado (FR-025 a FR-030); `viewsWelcome`: "Seleccioná un commit del mapa" |
| `gitmap.map` | tipo de panel de webview | Un mapa por repositorio, titulado "GitMap · <nombre>" (FR-008) |

## Comandos

| Id | Título | Dónde |
|----|--------|-------|
| `gitmap.openFolder` | GitMap: Abrir carpeta… | Paleta; título de la vista "Repositorios"; botón del estado vacío (sin atajo por defecto, FR-003) |
| `gitmap.openMap` | GitMap: Abrir mapa de un repositorio… | Paleta (selector de repositorios de la lista, FR-045) |
| `gitmap.openMapHere` | GitMap: Abrir mapa aquí | `explorer/context` sobre carpetas, sujeto a FR-004 |
| `gitmap.openMapFromScm` | GitMap: Abrir mapa | `scm/title` cuando `scmProvider == git` |
| `gitmap.refresh` | GitMap: Refrescar | Paleta; barra del mapa (FR-019) |
| `gitmap.fitView` | GitMap: Ajustar vista | Paleta; barra del mapa (FR-032) |
| `gitmap.resetView` | GitMap: Restablecer zoom y centrar en HEAD | Paleta; control flotante; `Ctrl+0` con el foco en un mapa (FR-023) |
| `gitmap.findCommit` | GitMap: Buscar commit por hash | Paleta; `Ctrl+F` con el foco en un mapa (FR-041) |
| `gitmap.openChanges` | GitMap: Ver cambios del commit seleccionado | Paleta; franja; `Enter` (FR-025) |
| `gitmap.copyHash` | GitMap: Copiar hash del commit seleccionado | Paleta; ficha del hash (FR-026) |
| `gitmap.closeAllMaps` | GitMap: Cerrar todos los mapas | Paleta; título de la vista "Repositorios" (FR-010) |
| `gitmap.removeRepo` | Quitar de la lista | Menú contextual y acción en línea de los repositorios agregados (FR-007) |
| `gitmap.pickParent` | Comparar con otro padre… | Título de la vista "Cambios del commit", solo para merges (FR-029) |
| `gitmap.openChangedFile` | (interno) | Click en un archivo de la vista "Cambios del commit" (FR-027) |

## Enlaces de teclado

| Tecla | Comando | Condición |
|-------|---------|-----------|
| `Ctrl+0` (`Cmd+0` en macOS) | `gitmap.resetView` | `activeWebviewPanelId == 'gitmap.map'` |
| `Ctrl+F` (`Cmd+F` en macOS) | `gitmap.findCommit` | `activeWebviewPanelId == 'gitmap.map'` |

Las flechas, `Enter`, `+` y `−` las maneja el propio webview (FR-044). Todos los enlaces son reasignables.

## Configuración

| Clave | Tipo | Valor por defecto | Alcance |
|-------|------|-------------------|---------|
| `gitmap.gitPath` | cadena | vacío (usa `git.path` de la extensión Git integrada y luego el `git` del `PATH`) | `machine-overridable` |

## Contribuciones adicionales

- Proveedor de documentos de texto para el esquema `gitmap-blob` (solo lectura, virtual).
- Proveedor de decoraciones de archivo para los estados `A`, `M`, `D` y `R` de la vista "Cambios del commit".
- Serializador de paneles para el tipo `gitmap.map` (restauración de sesión, FR-011).
- Canal de salida "GitMap" para diagnóstico, sin telemetría.

## Pruebas del contrato

- Prueba de integración: los comandos de la tabla existen y figuran con el prefijo `GitMap:` en la paleta (AC-66).
- Prueba estática del manifiesto: `engines`, `extensionKind`, `capabilities`, enlaces de teclado y ausencia de dependencias de ejecución.
