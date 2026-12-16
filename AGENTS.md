# El Chambatron — Agent Instructions

> Reglas de ingeniería, arquitectura y calidad para El Chambatron, basadas en las skills portables de `uncle-bob` y en el contrato visual de `DESIGN_SYSTEM.md`.

## Project Invariants

1. **Zero external dependencies / zero build step** — `server.py` usa solo biblioteca estándar de Python (`python3`, actualmente 3.14) y el frontend usa HTML, CSS y JavaScript nativos sin bundlers ni frameworks externos.
2. **Dual runtime compatibility** — La interfaz (`index.html`) debe funcionar tanto servida por `python3 server.py` (`http://localhost:4100/`) como abierta directamente por `file://` (por eso los módulos JS usan `<script src="js/...">` con espacio de nombres `window.Chambatron` en lugar de `<script type="module">`, evitando bloqueos CORS en `file://`).
3. **Visual design system contract** — `DESIGN_SYSTEM.md` es la fuente de verdad para paleta semántica, tipografía, densidad, tokens CSS (`:root`) y uso del logo. No alterar la identidad visual al refactorizar.
4. **Domain & data workflow** — `plan.md` define los esquemas JSON (`perfil.<usuario>.json`, `ofertas.<usuario>.json`, `preferencias.json`, `empresas.json`) y la regla acumulativa de ofertas.
5. **Privacidad y carpeta externa (`../datos_personales/`)** — Al clonar este repositorio, debe ubicarse dentro de una carpeta contenedora (ej. `busqueda-laboral/el-chambatron/`). `server.py` lee y escribe las ofertas acumuladas (`ofertas.acumuladas.json`, `ofertas.internacionales.json`), `empresas.json` y `preferencias.json` en `../datos_personales/` (creándola automáticamente si no existe), manteniendo CVs (`../cv.*`), `../perfil.usuario.json` y datos personales siempre **fuera** del repositorio Git.

## Mandatory Skills

Always load `ub-quality` for every task in this project:

| Skill | Role | Path |
| :--- | :--- | :--- |
| **ub-quality** | Principios de diseño (KISS, DRY, YAGNI, SRP, SoC), alineación vertical (`key : value`), estructura y refactoring seguro. | `.agents/skills/ub-quality/SKILL.md` |

## Technology Skills

Load the matching specialist skill whenever its surface is touched:

| Skill | Scope | Path |
| :--- | :--- | :--- |
| **ub-css** | Arquitectura CSS moderna en `styles.css`: tokens semánticos, `@layer`, accesibilidad y progressive enhancement. | `.agents/skills/ub-css/SKILL.md` |
| **ub-python** | Tipado estricto moderno, helpers puros, manejo de errores y validación en `server.py` y `tests/`. | `.agents/skills/ub-python/SKILL.md` |

## Architecture Map

| Path | Responsibility |
| :--- | :--- |
| `server.py` | Servidor HTTP local sin dependencias, archivos estáticos, planificador de fondo y API JSON (`/api/preferencias`, `/api/empresas`, `/api/data-files`, `/api/vigia*`). |
| `vigia.py` | Vigía de correo sin dependencias: Gmail IMAP solo lectura, pre-filtro local, Gemini Interactions API, Discord Webhook y timer `systemd --user`. |
| `js/config.js` | Constantes, llaves de `localStorage`, fuentes conocidas, tipos de cambio y configuraciones por defecto. |
| `js/utils.js` | Utilidades puras compartidas (HTML escaping, URLs seguras, CSV, descargas JSON, portapapeles). |
| `js/offers.js` | Lógica pura de dominio (campos faltantes, salarios CLP, empresas, normalización, merge, filtros y orden). |
| `js/state.js` | Estado centralizado de la aplicación, persistencia en `localStorage` y carga de empresas. |
| `js/ui.js` | Caché de elementos DOM y renderizado de tema, toast, filtros, grilla de tarjetas y modal de detalle. |
| `js/preferences.js` | Vista de preferencias, sincronización de formulario y persistencia de `preferencias.json`. |
| `js/vigia.js` | Vista Vigía: conexión guiada con Google/Gmail, Gemini API, Discord Webhook, pruebas en vivo, control de `systemd` e historial de alertas. |
| `js/importer.js` | Modal de importación, lectura de `data/`, drag & drop global y exportación de backups JSON. |
| `app.js` | Punto de entrada fino que conecta eventos, navegación entre vistas y arranque de la app. |
| `styles.css` | Hojas de estilo organizadas en `@layer tokens, base, components, overrides;`. |

## Validation Commands

Run the smallest relevant verification set after code changes:

1. **Python syntax & tests** — `python3 -m unittest discover -s tests -v`
2. **JavaScript syntax** — `node --check app.js` y `for f in js/*.js; do node --check "$f"; done`
3. **JS domain logic tests** — `node --test tests/offers.test.mjs`
