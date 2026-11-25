# Manual de Diseño — El Chambatron

> **Versión:** 1.0  
> **Paradigma:** *Precision Productivity UI* (Functional Minimalism — referentes: Linear, GitHub Primer, Vercel Geist)  
> **Tema por defecto:** Dark Mode (`data-theme="dark"`), con soporte completo para Light Mode (`data-theme="light"`).

---

## 1. Principios de Diseño

1. **Escaneabilidad primero:** El usuario compara decenas de ofertas en minutos. La jerarquía visual prioriza en este orden: **Cargo → Empresa y Sueldo → Estado / Alertas → Metadatos → Tags**.
2. **Estructura por superficies y bordes `1px`:** La separación entre bloques se logra mediante contraste tonal entre capas y bordes finos de `1px`, reservando las sombras pronunciadas únicamente para elementos flotantes (modales, *toast*, *drop overlay*).
3. **Color estrictamente semántico:** Ningún color es decorativo. Cada acento comunica acción primaria, estado del pipeline o advertencia de datos faltantes.
4. **Densidad controlada:** Múltiples filtros y metadatos sin sobrecarga visual, apoyados en una grilla base de `4px` y números tabulares (`tabular-nums`) para sueldos, conteos y fechas.
5. **Cero fricción y cero dependencias:** Todo el sistema opera con variables CSS nativas (`:root`), sin frameworks externos ni paso de compilación.

---

## 2. Identidad y Uso del Logo

* **Archivo maestro:** `logo.png` (`1024×1024` PNG, proporción `1:1`).
* **Simbolismo:** Pala geométrica inclinada a 45° hacia arriba-derecha (impulso y búsqueda activa) en azul eléctrico (`#60A5FA` → `#2563EB`) sobre pizarra oscura (`#0B0F17`), con chispa ámbar (`#FBBF24`) en la punta (hallazgo de oportunidades).
* **Reglas de aplicación:**
  * **Navbar:** `32×32px`, `border-radius: 8px` (`--radius-sm`), borde `1px solid var(--border)` y separación de `10px` respecto al *wordmark* `El Chambatron`.
  * **Favicon / Touch Icon:** `logo.png` sin texto adicional para mantener legibilidad a `16×16px` y `32×32px`.
  * **Prohibido:** Distorsionar la proporción `1:1`, rotar el ícono, superponer texto encima o aplicar filtros que alteren el azul de marca.

---

## 3. Sistema de Color (Tokens Semánticos)

### 3.1 Superficies y Neutrales (Base *Cold Slate*)

| Token CSS | Rol | Dark Mode (Default) | Light Mode |
| :--- | :--- | :--- | :--- |
| `--bg` | Canvas / fondo de página | `#0B0F17` | `#F8FAFC` |
| `--surface` | Tarjetas, sidebar, modales | `#121824` | `#FFFFFF` |
| `--surface-subtle` | Inputs, badges neutros, bloques internos | `#182030` | `#F1F5F9` |
| `--surface-hover` | Estado hover de tarjetas y controles | `#1E283B` | `#E8EEF5` |
| `--navbar-bg` | Barra superior translúcida con blur | `rgba(11, 15, 23, 0.88)` | `rgba(255, 255, 255, 0.90)` |
| `--border` | Bordes y separadores `1px` | `#232E42` | `#E2E8F0` |
| `--border-strong` | Bordes en hover, activos y modales | `#33415C` | `#CBD5E1` |
| `--divider-soft` | Divisores internos sutiles (footer de tarjeta) | `rgba(241, 245, 249, 0.06)` | `#F1F5F9` |

### 3.2 Tipografía / Tintas (`ink`)

| Token CSS | Rol | Dark Mode | Light Mode | Contraste objetivo |
| :--- | :--- | :--- | :--- | :--- |
| `--ink` | Títulos, cargos, valores primarios | `#F1F5F9` | `#0F172A` | AAA (≥ 12:1) |
| `--ink-secondary` | Cuerpo, empresas, etiquetas de filtros | `#94A3B8` | `#475569` | AA (≥ 5.5:1) |
| `--ink-muted` | Hints, placeholders, metadatos pasivos | `#64748B` | `#64748B` | AA (≥ 4.5:1 en texto grande / iconos) |

### 3.3 Color de Marca (*Chambatron Blue* + *Spark Amber*)

| Token CSS | Rol | Dark Mode | Light Mode |
| :--- | :--- | :--- | :--- |
| `--accent` | Links, énfasis, foco, pill activa | `#60A5FA` | `#1D4ED8` |
| `--accent-btn` | Fondo de botón primario | `#2563EB` | `#1D4ED8` |
| `--accent-btn-hover` | Hover de botón primario | `#1D4ED8` | `#1E40AF` |
| `--accent-soft` | Superficie tintada de énfasis | `rgba(96, 165, 250, 0.12)` | `#EFF6FF` |
| `--accent-border` | Borde de elementos destacados | `rgba(96, 165, 250, 0.34)` | `#BFDBFE` |
| `--amber` | **Chispa de atención:** datos faltantes / cierre próximo | `#FBBF24` | `#B45309` |
| `--amber-soft` | Fondo de alerta amarilla | `rgba(251, 191, 36, 0.12)` | `#FFFBEB` |
| `--amber-border` | Borde de alerta amarilla | `rgba(251, 191, 36, 0.34)` | `#FDE68A` |

### 3.4 Semántica del Pipeline de Postulación

Regla clave: **`amber` se reserva exclusivamente para advertencias y urgencias** (datos faltantes, fecha de cierre próxima), nunca para un estado de seguimiento normal.

| Estado / Uso | Familia | Dark Mode | Light Mode | Significado |
| :--- | :--- | :--- | :--- | :--- |
| `Nueva` | Neutral Slate | `#94A3B8` sobre `rgba(148,163,184,0.12)` | `#475569` sobre `#F1F5F9` | Pendiente de revisión |
| `Guardada` | Brand Blue | `#60A5FA` sobre `--accent-soft` | `#1D4ED8` sobre `--accent-soft` | Marcada con interés |
| `Postulada` | Violet | `#A78BFA` sobre `--violet-soft` | `#6D28D9` sobre `--violet-soft` | Enviada, en espera externa |
| `Entrevista` | Emerald | `#34D399` sobre `--emerald-soft` | `#047857` sobre `--emerald-soft` | Avance positivo / éxito |
| `Descartada` | Soft Rose + Opacidad `0.56` | `#F87171` sobre `--red-soft` | `#B91C1C` sobre `--red-soft` | Fuera de foco |
| **Tipo: Trabajo** | Brand Blue | `--accent` / `--accent-soft` | `--accent` / `--accent-soft` | Empleo formal |
| **Tipo: Práctica** | Violet | `--violet` / `--violet-soft` | `--violet` / `--violet-soft` | Práctica profesional |
| **Sueldo publicado** | Emerald | `--emerald` (`#34D399`) | `--emerald` (`#047857`) | Dato salarial confirmado |

---

## 4. Tipografía

* **UI / Sans (`--font-sans`):** `"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`
* **Código / JSON (`--font-mono`):** `"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`

| Nivel | Tamaño | Peso | Line-height | Tracking | Uso |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Page Title** | `20px` | `700` | `1.25` | `-0.02em` | Encabezado de vistas (`Preferencias`) |
| **App / Modal Title** | `18px` | `700` | `1.3` | `-0.02em` | `El Chambatron` en navbar, título de modal |
| **Card Title** | `16px` | `700` | `1.3` | `-0.015em` | Nombre del cargo en tarjeta |
| **Section Title** | `14px–15px` | `700` | `1.35` | `-0.01em` | `Filtros`, `fieldset legend`, preview JSON |
| **Body** | `14px` | `400` | `1.5` | `0` | Texto base y descripciones largas (`1.65` en resumen) |
| **UI Control** | `13px` | `500–600` | `1.4` | `0` | Botones, selects, inputs, tabs de estado |
| **Metadata / Label** | `12px` | `500–600` | `1.4` | `0` | Labels de filtros, ubicación, detalles de tarjeta |
| **Badge / Eyebrow** | `11px` | `600–700` | `1.3` | `0.02–0.04em` | Pills de estado, tags, títulos en mayúscula |

**Regla numérica:** Aplicar `font-variant-numeric: tabular-nums` en sueldos (`.card-salary`), contadores (`.status-tab-count`, `#resultsCount`), fechas (`.card-dates`) y celdas de ficha (`.fact-cell strong`).

---

## 5. Espaciado, Grilla, Radios y Elevación

### 5.1 Escala de Espaciado (base `4px`)
* `--space-1`: `4px` (micro gaps, padding interno de `code`)
* `--space-2`: `8px` (gaps entre botones, chips y pills)
* `--space-3`: `12px` (bloques internos de tarjetas y toolbars)
* `--space-4`: `16px` (gap entre tarjetas y secciones)
* `--space-5`: `20px` (padding de modales y tarjetas de formulario)
* `--space-6`: `24px` (padding principal del layout y gap entre columnas)

### 5.2 Grilla y Breakpoints
* **Ancho máximo del contenedor:** `1320px` centrado.
* **Vista Ofertas:** `280px minmax(0, 1fr)` (sidebar fija + grilla de tarjetas en 2 columnas).
* **Vista Preferencias:** `minmax(0, 1fr) 390px` (formulario + panel lateral fijo con vista previa JSON).
* **Breakpoints responsivos:**
  * `≤ 1024px`: Colapsa layout principal a `1fr`; sidebars dejan de ser `sticky`.
  * `≤ 700px`: Grilla de tarjetas, grillas de formulario y celdas de ficha pasan a `1fr`.

### 5.3 Radios de Borde
* `--radius-xs`: `6px` (chips de skill, badges, botones internos de *segmented control*)
* `--radius-sm`: `8px` (botones, inputs, selects, logo navbar, celdas de ficha)
* `--radius`: `12px` (tarjetas de oferta, sidebar, tarjetas de preferencias)
* `--radius-lg`: `14px` (modales)
* `--radius-pill`: `999px` (pills de estado, filtros toggle, tabs de estado)

### 5.4 Elevación y Z-Index
* **Nivel 0 (Canvas):** `--bg`, sin sombra.
* **Nivel 1 (Superficie):** `--surface` + `1px solid var(--border)` + `--shadow-sm`.
* **Nivel 2 (Hover interactivo):** `--surface-hover` + `border-color: var(--accent-border)` + `--shadow-hover` + `translateY(-1px)`.
* **Nivel 3 (Overlay / Modal / Toast):** `--shadow-md` + `backdrop-filter: blur(4px)`.
* **Capas `z-index`:** Navbar `20` → Modal `50` → Global Drop Overlay `90` → Toast `100`.

---

## 6. Catálogo de Componentes y Estados

### 6.1 Botones
* **Altura estándar:** `36px` (`padding: 0 14px`, `radius: 8px`).
* **Variantes:**
  * `.btn-primary`: Acción principal única por zona (`Adjuntar JSON`, `Guardar preferencias.json`, `Abrir postulación`).
  * `.btn-outline`: Acciones secundarias (`Modo claro`, `Exportar JSON`, `Restaurar mock`, `Copiar JSON`).
  * `.btn-text`: Acciones ligeras de limpieza o reinicio (`Limpiar`, `Restablecer formulario`).

### 6.2 Tarjeta de Oferta (`.offer-card`)
Estructura fija de arriba hacia abajo para lectura predecible:
1. **Cabecera:** Empresa + badge de fuente (izquierda) | ícono de alerta amarilla si aplica + pill de estado (derecha).
2. **Identidad:** Título del cargo (`16px` bold) + Sueldo (`emerald`, o `amber` si falta).
3. **Alerta condicional:** Banner `.missing-warning` solo cuando faltan campos clave.
4. **Badges estructurales:** Tipo (`Trabajo`/`Práctica`), modalidad, seniority, jornada.
5. **Contexto:** Ubicación, idioma, estado académico y duración.
6. **Bloque del agente (`.agent-box`):** Borde izquierdo de `3px solid var(--accent)` justificando el encaje.
7. **Skills (`.card-tags`):** Anclados al fondo (`margin-top: auto`).
8. **Pie (`.card-foot`):** Fechas de publicación y cierre (en `amber` si cierra pronto) + CTA `Ver detalle →`.

### 6.3 Controles de Filtro y Formularios
* **Segmented Control (`.segmented`):** Para selecciones excluyentes de 2–3 opciones (`Tipo`, `Jornada`).
* **Toggle Pills (`.toggle-pill` / `.check-pill`):** Para selecciones múltiples (`Modalidad`, `Seniority`, `Idioma`, `Fuentes`). Estado activo en `--accent-soft` + `--accent-border` + `--accent`.
* **Skill Chips (`.skill-chip`):** Radio `6px`; estado activo de alto contraste (`--chip-active-bg` / `--chip-active-ink`).

---

## 7. Movimiento y Accesibilidad

* **Duración estándar:** `150ms ease` (`--duration-fast`) para cambios de color, fondo, borde y micro-elevación.
* **Foco visible (`:focus-visible`):** Anillo uniforme `0 0 0 3px var(--focus-ring)` en todos los elementos interactivos navegables por teclado (botones, links, selects, inputs, tarjetas, zona de *drop*).
* **Movimiento reducido:** Respetar `@media (prefers-reduced-motion: reduce)` desactivando transiciones y desplazamientos `transform`.
* **Semántica HTML/ARIA:** Mantener `role="tablist"`, `aria-pressed`, `role="dialog"`, `aria-modal="true"` y `aria-live="polite"` en resultados dinámicos.

---

## 8. Qué Hacer y Qué Evitar

| Hacer (Do) | Evitar (Don't) |
| :--- | :--- |
| Usar `--amber` solo para alertas de datos faltantes y cierres próximos. | Mezclar `--amber` como color de estado `Guardada` o decoración. |
| Mantener máximo **1 botón primario** por grupo de acciones. | Poner múltiples botones azules compitiendo en la misma barra. |
| Usar `tabular-nums` en sueldos, fechas y contadores. | Dejar cifras proporcionales que se desalinean entre tarjetas. |
| Preferir bordes de `1px` y contraste entre `--bg` / `--surface` / `--surface-subtle`. | Agregar gradientes llamativos o sombras difusas sobre las tarjetas en reposo. |
