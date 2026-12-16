# El Chambatron

Interfaz web ligera (sin dependencias ni paso de build) para explorar, filtrar y hacer seguimiento de ofertas laborales curadas en formato JSON a partir del CV de cualquier usuario.

## Cómo clonar y organizar tus archivos personales

> **Importante:** al clonar este repositorio, hazlo **dentro de una carpeta contenedora** para poder dejar tu **información personal fuera de la carpeta del repositorio** y evitar subir datos privados (CV, perfil, historial personal) a GitHub por accidente.

Ejemplo de estructura recomendada:

```bash
mkdir busqueda-laboral
cd busqueda-laboral
git clone https://github.com/Kriih/chambatron.git
```

```text
busqueda-laboral/              ← Carpeta contenedora (NO es un repositorio Git)
├── cv.pdf                     ← Tu CV personal (fuera del repo)
├── perfil.usuario.json        ← Tu perfil estructurado (fuera del repo)
├── datos_personales/          ← Creada automáticamente por server.py si no existe
│   ├── ofertas.acumuladas.json
│   ├── ofertas.internacionales.json
│   ├── empresas.json
│   └── preferencias.json
└── chambatron/                ← Repositorio clonado (código y datos genéricos de ejemplo)
    ├── index.html
    ├── server.py
    ├── data/
    └── ...
```

### Carpeta externa automática (`../datos_personales/`)

Al ejecutar `python3 server.py`, el servidor busca automáticamente tus datos acumulados y personales en `../datos_personales/` (fuera del repositorio):
- **Si ya existe** (con tus corridas previas), carga directamente tus `ofertas.acumuladas.json`, `ofertas.internacionales.json`, `empresas.json` y `preferencias.json`.
- **Si no existe** (por ejemplo, al clonar el repositorio por primera vez), **la crea automáticamente** junto con los archivos base vacíos, y la interfaz muestra los datos genéricos de ejemplo (`data/ofertas.mock.js`) hasta que agregues tus propias ofertas.
- También puedes personalizar la ruta con la variable de entorno `CHAMBATRON_PERSONAL_DIR`.

En la pestaña **Preferencias**, puedes apuntar el campo *Archivo CV o perfil.json de referencia* a rutas relativas fuera del repositorio (por ejemplo `../cv.pdf` o `../perfil.usuario.json`).

## Inicio rápido

### Opción 1: Servidor local en Python (recomendado)
Permite servir la interfaz, leer tus datos acumulados y guardar `preferencias.json` en `../datos_personales/` (fuera del repositorio):

```bash
cd chambatron
python3 server.py
```

Abre `http://localhost:4100/` en tu navegador.

### Opción 2: Sin servidor (`file://`)
Abre directamente `index.html` en tu navegador. Por defecto carga ofertas y empresas genéricas de demostración (`data/ofertas.mock.js` y `data/empresas.js`), y puedes importar cualquier archivo `.json` arrastrándolo sobre la ventana.

## Vigía de correo (Gmail + Gemini API + Discord)

La pestaña **Vigía** (y el CLI `vigia.py`) revisan tu correo de Gmail en **modo estrictamente solo lectura** (`EXAMINE` + `BODY.PEEK[]`) cada 15 minutos, filtran ruido localmente, clasifican relevancia con la **Gemini Interactions API** (`gemini-4-hydrogen` por defecto) y te envían una tarjeta (*embed*) con resumen y acción sugerida a **Discord vía Webhook**.

- **Privacidad:** `vigia.config.json`, `vigia.secretos.json` (permisos `0600`) y `vigia.estado.json` se guardan en `../datos_personales/` (fuera del repo). Las credenciales nunca se exponen en `GET /api/vigia` ni en `/api/personal-data/`.
- **Mientras corre `server.py`:** el planificador integrado ejecuta las revisiones automáticamente.
- **En segundo plano (sin el navegador ni `server.py`):** instala el timer `systemd --user` desde la pestaña **Vigía** o por terminal:

```bash
python3 vigia.py --install-systemd
python3 vigia.py --status
python3 vigia.py --force-once
```

## Documentación adicional

- [`plan.md`](plan.md) — Flujo completo (`CV -> perfil.usuario.json -> ofertas.usuario.json`), esquemas JSON y fuentes de búsqueda.
- [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) — Tokens visuales, tipografía y componentes de la interfaz.
- [`AGENTS.md`](AGENTS.md) — Arquitectura y comandos de verificación.

## Validación

```bash
python3 -m unittest discover -s tests -v
node --check app.js
for f in js/*.js; do node --check "$f"; done
node --test tests/offers.test.mjs
```
