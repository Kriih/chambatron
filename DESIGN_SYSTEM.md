# Manual de Diseño — El Chambatron

> **Versión:** 2.0  
> **Paradigma:** *Soot & Pale Lime Productivity UI* (minimalismo editorial de alto contraste con controles *pill*, KPI strip y `<dialog>` nativos)  
> **Tema por defecto:** Dark Mode (`data-theme="dark"`), con soporte completo para Light Mode (`html.is-light` / `data-theme="light"`).

---

## 1. Principios de Diseño

1. **Escaneabilidad primero:** El usuario compara decenas de ofertas en minutos. Cada tarjeta prioriza: **Empresa + Fuente + Estado → Cargo → Sueldo → Metadatos → Alertas → Nota del agente IA → Skills → Fechas + Guardar rápido**.
2. **Contraste limpio por superficies y líneas traslúcidas (`color-mix`):** Separación nítida con bordes `--line` (`11%` ink) y `--line-strong` (`20%` ink), reservando `--shadow-lift` únicamente para hover de tarjetas y diálogos flotantes.
3. **Color estrictamente semántico:** El lima pálido (`--c-lime`) lleva marca, acción primaria, sueldo publicado y estado `Guardada`; `sky`, `mint` y `coral` llevan el resto del pipeline; `amber` señala exclusivamente datos faltantes o cierre próximo.
4. **Cero dependencias externas ni paso de compilación:** CSS nativo organizado en `@layer tokens, base, components, overrides;`, íconos en sprite SVG inline y modales sobre `<dialog>` nativo.

---

## 2. Identidad y Marca

* **Marca en barra superior:** Ícono geométrico en capas (`#i-mark`, `30×30px`) con el color de acción (`--action` / `--action-ink`) acompañado del *wordmark* `El Chambatron` en `Geist` (`500`, `17px`, `-0.02em`).
* **Favicon / Touch Icon:** `logo.png` en `<head>`.

---

## 3. Sistema de Color (Tokens Semánticos)

### 3.1 Superficies y Neutrales

| Token CSS | Rol | Dark Mode (Default) | Light Mode (`html.is-light`) |
| :--- | :--- | :--- | :--- |
| `--bg` | Canvas / fondo de página | `#0f0f0f` | `#f4f4f1` |
| `--surface` / `--card-bg` | Tarjetas, sidebar, contenedores | `#1a1a1a` | `#ffffff` |
| `--field-bg` | Inputs, selects, textareas | `color-mix(60% bg, surface)` | `#ffffff` |
| `--ink` | Títulos, texto primario | `#ffffff` | `#0f0f0f` |
| `--muted` | Texto secundario, labels, placeholders | `#8f8f8f` | `#5f5f5f` |
| `--action` / `--action-ink` | Botón primario, pills activas, foco | `#dafa9c` / `#0f0f0f` | `#0f0f0f` / `#ffffff` |
| `--line` / `--line-strong` | Divisores y bordes `1px` | `11%` / `20%` ink | `11%` / `20%` ink |

### 3.2 Semántica del Pipeline y Señales

| Estado / Señal | Token | Dark Mode | Light Mode | Significado |
| :--- | :--- | :--- | :--- | :--- |
| `Nueva` | `--muted` | `#8f8f8f` | `#5f5f5f` | Pendiente de revisión |
| `Guardada` / Sueldo / Marca | `--c-lime` | `#dafa9c` | `#476800` | Interés marcado / salario publicado |
| `Postulada` | `--c-sky` | `#9fd0ff` | `#0f5ea8` | Postulación enviada |
| `Entrevista` | `--c-mint` | `#5fe0b4` | `#04704f` | Avance positivo |
| `Descartada` | `--c-coral` | `#ff8a80` | `#b3261e` | Fuera de foco (tarjeta al `60%` opacidad) |
| Alertas / Cierre próximo | `--c-amber` | `#f5c451` | `#8a5300` | Datos faltantes o cierra en ≤ 5 días |

---

## 4. Tipografía

* **Display y UI (`--font-display` / `--font-text`):** `"Geist", system-ui, -apple-system, "Segoe UI", sans-serif` (`--display-weight: 500`, `--display-tracking: -0.035em`).
* **Código, cifras y tags (`--font-mono`):** `"Geist Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace`.
* **Números tabulares (`tabular-nums`):** aplicados en KPIs (`.kpis dd`), conteos de pestañas/pipeline, sueldos (`.salary`), fechas (`.of__foot`) y ficha técnica (`.facts dd`).

---

## 5. Layout, Breakpoints y Componentes Clave

* **Contenedor máximo:** `1640px` con *gutter* fluido `clamp(16px, 3vw, 40px)`.
* **Barra superior (`.bar`):** `64px` sticky con blur, pestañas `.views` con contadores en vivo y botones *pill* (`999px`).
* **Cabecera del explorador (`.overview`):** Eyebrow con punto lima + título `h1` + *lede* a la izquierda y grilla de **5 KPIs** (`Guardadas`, `Postuladas`, `Entrevistas`, `Cierran en 5 días`, `Sin sueldo`) a la derecha.
* **Explorador (`.explorer`):** Sidebar de filtros de `296px` (sticky en desktop; *drawer* lateral deslizable con `.scrim` en `≤ 1023px`) + grilla responsive `repeat(auto-fill, minmax(min(100%, 340px), 1fr))`.
* **Toolbar:** Botón móvil de filtros con contador, conteo `X de Y ofertas`, chips removibles de filtros activos (`.achips`) y selector de ordenamiento.
* **Tarjetas (`.of`):** Botón stretched en el título (`.of__open::after`) para abrir detalle + botón independiente de guardado rápido (`.save`) en el pie.
* **Modales (`<dialog class="dlg">`):** Detalle de oferta (con selector de estado inline, ficha de 3 columnas, reseña de empresa, enlace copiable y notas con autoguardado) e importación JSON (con accesos directos a `../datos_personales/` y `data/`).
* **Vista Preferencias (`.prefs`):** 6 `fieldset` numerados (`01`–`06`) + panel lateral `.jsoncard` siempre oscuro con resaltado de sintaxis JSON e indicador de estado guardado/sin guardar.

---

## 6. Accesibilidad y Movimiento

* Respetar `@media (prefers-reduced-motion: reduce)` desactivando la animación de entrada `rise` y transiciones de elevación.
* Enlace `.skip-link`, navegación por flechas en pestañas, atajo `/` para enfocar búsqueda, cierre con `Escape` y restauración de foco al cerrar `<dialog>`.
