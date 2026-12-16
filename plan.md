# Plan: El Chambatron

> Interfaz sobria y adaptable para explorar, filtrar y hacer seguimiento de ofertas laborales en formato JSON, a partir del CV de cualquier postulante.

## 0. Cómo clonar y organizar tus archivos personales (Privacidad)

> **Importante:** al clonar este repositorio, hazlo **dentro de una carpeta contenedora** (por ejemplo, `busqueda-laboral/el-chambatron/`) para dejar toda tu **información personal fuera del repositorio** y evitar subir datos privados a GitHub por accidente.

Estructura recomendada:

```text
busqueda-laboral/              ← Carpeta contenedora (NO es un repo Git)
├── cv.pdf                     ← Tu CV personal (fuera del repo)
├── perfil.usuario.json        ← Tu perfil estructurado (fuera del repo)
├── datos_personales/          ← Creada automáticamente por server.py si no existe
│   ├── ofertas.acumuladas.json
│   ├── ofertas.internacionales.json
│   ├── empresas.json
│   └── preferencias.json
└── el-chambatron/             ← Repositorio clonado (código y datos genéricos)
    ├── index.html
    ├── server.py
    ├── data/
    └── ...
```

- **Fuera de la carpeta del repositorio (`../`)**: guarda tus CVs (`cv.pdf`, `cv.html`), tu perfil (`../perfil.usuario.json`) y la carpeta **`../datos_personales/`** donde `server.py` lee y persiste automáticamente tus ofertas acumuladas (`ofertas.acumuladas.json`, `ofertas.internacionales.json`), empresas (`empresas.json`) y preferencias (`preferencias.json`). Si `../datos_personales/` no existe al clonar el repo, `server.py` la crea automáticamente con archivos base vacíos.
- **Dentro de la carpeta del repositorio**: solo vive el código de la aplicación y los datos genéricos de demostración (`data/ofertas.mock.*`, `data/ofertas.extra.json`, `data/empresas.*`).

---

## 1. Objetivo y flujo de trabajo (2 archivos JSON)
Crear una aplicación web limpia y sin dependencias para gestionar ofertas laborales curadas en archivos `.json`, desacoplando el perfil del postulante del listado de ofertas para que el proceso sea 100% reutilizable con cualquier CV.

**Flujo completo cada vez que se entregue un CV nuevo:**
1. **CV → `perfil.<nombre>.json` (Input del agente):**
   - El agente lee el CV entregado (PDF, HTML, Markdown o texto) y genera primero un JSON estructurado del postulante siguiendo el esquema de la **Sección 2**.
   - Se separan explícitamente las skills con evidencia práctica vs. las secundarias/académicas, y se dejan en `null` las preferencias no presentes en el CV (sueldo mínimo, jornada, duración, disponibilidad o zonas adicionales) para que el usuario las revise o complete antes de buscar.
2. **`perfil.<nombre>.json` → `ofertas.<nombre>.json` (Output del agente):**
   - Usando ese `perfil.json` confirmado (y `preferencias.json`) como entrada, el agente busca ofertas laborales reales y genera el archivo de ofertas siguiendo el esquema de la **Sección 3**.
   - **Regla acumulativa (no borrar ofertas previas):** cada nueva búsqueda **conserva todas las ofertas anteriores** acumuladas en `../datos_personales/ofertas.acumuladas.json` (fuera del repositorio) y fusiona solo las nuevas (deduplicando por `id` / `link`), salvo que el usuario pida explícitamente limpiar o reemplazar.
   - **Registro persistente de empresas (`../datos_personales/empresas.json`):** se mantiene sin borrarse entre corridas; si una empresa ya existe (por nombre o alias), se reutiliza sin duplicarla.
   - **Criterio de afinidad por habilidades y área (sin exigir título exacto ni limitar al stack actual):** salvo que el usuario indique lo contrario, **no** exigir que el aviso mencione explícitamente la carrera exacta (ej. no exigir "Ingeniería Civil Informática") ni restringirse solo a las skills actuales del CV. Guiarse por las **habilidades y tareas afines** (Informática, Software Engineer, Analista Programador, Datos/BI, QA, Cloud/DevOps, Ciberseguridad, Soporte TI, IA, Automatización), aceptando incluso avisos que nombren carreras cercanas (Técnico TI, Industrial, Comercial, etc.) o herramientas nuevas por aprender, indicando en `nota_agente` qué aporta el perfil y qué implicaría aprender.
   - En `nota_agente` justifica la selección considerando fortalezas, afinidad con la carrera y restricciones del perfil.
   - Si un aviso no publica sueldo o `fecha_cierre`, se deja explícitamente vacío / `"No especificado"` sin inventar datos.
3. **`ofertas.<nombre>.json` → Interfaz web (`index.html`):**
   - El usuario adjunta o arrastra el archivo de ofertas en El Chambatron (en modo *Fusionar* o *Reemplazar*) para filtrar, revisar resumen/link al hacer clic y registrar su seguimiento local.

### Disparador rápido: `"buscame pega"` / `"búscame pega"`
Cuando el usuario escriba **`"buscame pega"`** (o equivalente), el agente **no busca de inmediato a ciegas**: primero hace una entrevista breve con las preguntas necesarias para afinar la corrida (omitiendo lo que ya esté definido si se reutiliza un `perfil.<nombre>.json` guardado):

1. **Perfil / CV base:** ¿Usamos un CV o `perfil.json` ya guardado, o quieres pasarme uno nuevo / describir otro perfil?
2. **Tipo y jornada:** ¿Buscas **práctica**, **trabajo** o **ambos**? ¿**Tiempo completo**, **tiempo parcial** o cualquiera?
3. **Modalidad y ubicación:** ¿Solo **remoto**, **híbrido** o también **presencial**? Si aceptas híbrido o presencial: ¿en qué **ciudades/regiones** y hasta **cuántos días presenciales por semana** te sirven?
4. **Enfoque y nivel:** ¿Buscamos de forma amplia cualquier rol **afín a tu carrera** (aunque pida tecnologías nuevas que puedas aprender) o prefieres acotar a áreas/stacks específicos? ¿Qué **seniority** (`Práctica`, `Junior`, `Semi-Senior`, etc.)?
5. **Restricciones prácticas (opcionales):**
   - ¿Algún **sueldo mínimo** o incluimos también avisos sin sueldo publicado?
   - ¿Incluimos ofertas en **inglés** o solo en español?
   - ¿Alguna **duración o fecha de inicio** necesaria (especialmente en prácticas)?
6. **Alcance y fuentes:** ¿Buscamos en **todas las fuentes accesibles** o en algunas específicas? ¿Cuántas ofertas aproximadas quieres en este lote? *(Y si tienes avisos copiados desde portales con login como la bolsa laboral de tu universidad, puedes pegarlos para sumarlos al mismo JSON).*

> **Regla de agilidad:** si ya existe un `preferencias.json` (generado desde la pestaña **Preferencias** de la interfaz) o un `../perfil.usuario.json` (o `perfil.<usuario>.json`) confirmado, el agente lee esos archivos primero, resume las preferencias en 2 líneas y solo pregunta si el usuario quiere ajustar algo para esa corrida puntual.

---

## 2. Esquema 1: Perfil del postulante (`perfil.<nombre>.json` — Input para el agente)

Estructura estándar a generar cada vez que se reciba un CV:

```json
{
  "version": "1.0",
  "fuente_cv": "nombre-del-archivo-cv",
  "candidato": {
    "nombre": "string",
    "titular": "string",
    "ubicacion_base": "string",
    "links": {
      "linkedin": "string | null",
      "github": "string | null",
      "portafolio": "string | null"
    }
  },
  "educacion": {
    "estado_academico": "Estudiante | Egresado | Titulado | Indistinto",
    "detalle_estado": "string",
    "carrera": "string",
    "institucion": "string"
  },
  "busqueda": {
    "tipo_oportunidad": ["Práctica | Trabajo"],
    "roles_objetivo": ["string"],
    "roles_adyacentes_viables": ["string"],
    "seniority": ["Práctica | Junior | Semi-Senior | Senior"],
    "modalidades_aceptadas": ["Remoto | Híbrido | Presencial"],
    "zonas_presenciales": ["string"],
    "jornada": "Tiempo completo | Tiempo parcial | null",
    "duracion_deseada": "string | null",
    "expectativa_salarial_min_clp": "number | null",
    "disponibilidad_inicio": "string | null"
  },
  "idiomas": [
    {
      "idioma": "string",
      "nivel": "string",
      "certificacion": "string | null"
    }
  ],
  "skills": {
    "principales_con_evidencia": ["string"],
    "secundarias_o_academicas": ["string"]
  },
  "experiencia_resumida": {
    "meses_industria_aprox": "number",
    "anos_docencia_ayudantias": "number",
    "hitos": [
      {
        "rol": "string",
        "organizacion": "string",
        "periodo": "string",
        "enfoque": "string"
      }
    ],
    "proyectos_destacados": [
      {
        "nombre": "string",
        "periodo": "string",
        "stack": ["string"],
        "enfoque": "string"
      }
    ]
  },
  "fortalezas_clave": ["string"],
  "restricciones_a_verificar": ["string"]
}
```

**Reglas al generar `perfil.<usuario>.json`:**
- Extraer únicamente hechos presentes en el CV; no asumir expectativas salariales, fechas ni disponibilidad de traslado si no están indicadas (`null`).
- Mostrar el `perfil.json` al usuario y guardarlo **fuera del repositorio** (por ejemplo, `../perfil.usuario.json`) para confirmar o completar los campos en `null` antes de ejecutar la búsqueda de ofertas.
- Mantener la estructura generalizable a cualquier rubro (no exclusiva de informática).

---

## 3. Esquema 2: Ofertas laborales (`ofertas.<nombre>.json` — Input para la interfaz)

Cada oferta laboral dentro del arreglo `"ofertas"` incluye:

| Campo | Tipo | Visible en tarjeta | Visible solo al hacer clic |
| :--- | :--- | :---: | :---: |
| `id` | `string` | No (identificador) | No |
| `cargo` | `string` | Sí | Sí |
| `empresa` | `string` | Sí | Sí |
| `modalidad` | `"Remoto" \| "Híbrido" \| "Presencial"` | Sí | Sí |
| `frecuencia_presencial` | `string` (ej. `"100% remoto"`, `"2 días/semana"`, `"5 días/semana"`) | Sí | Sí |
| `ubicacion` | `string` | Sí | Sí |
| `rango_salarial` | `{ min, max, moneda, periodo, texto }` | Sí | Sí |
| `seniority` | `string` (`Práctica`, `Junior`, `Semi-Senior`, `Senior`) | Sí | Sí |
| `tipo_oportunidad` | `"Trabajo" \| "Práctica"` | Sí | Sí |
| `jornada` | `"Tiempo completo" \| "Tiempo parcial"` | Sí | Sí |
| `estado_academico` | `string` (`Estudiante`, `Egresado`, `Titulado`, `Indistinto`) | Sí | Sí |
| `idioma_requerido` | `string` (ej. `"Español"`, `"Inglés técnico"`, `"Inglés intermedio"`, `"Inglés avanzado"`) | Sí | Sí |
| `duracion` | `string` (ej. `"Indefinido"`, `"3 a 6 meses"`, `"Plazo fijo 6 meses"`) | Sí | Sí |
| `tags` | `string[]` (skills / tecnologías) | Sí | Sí |
| `nota_agente` | `string` (justificación de selección según `perfil.json`) | Sí | Sí |
| `fecha_creacion` | `string` (`YYYY-MM-DD`, fecha de publicación/creación de la oferta) | Sí | Sí |
| `fecha_cierre` | `string` (`YYYY-MM-DD` o `""` si no especifica cierre) | Sí | Sí |
| `resumen` | `string` (descripción detallada) | **No** | **Sí** |
| `link` | `string` (URL de postulación) | **No** | **Sí** |
| `fuente` | `string` (una de las 8 fuentes definidas) | Sí | Sí |

---

## 4. Funcionalidades de la interfaz

- **Búsqueda y filtros combinables:**
  - Búsqueda por texto libre (cargo, empresa, skills, ubicación, duración, idioma, resumen).
  - Filtros por tipo (`Trabajo` / `Práctica`), jornada (`Tiempo completo` / `Tiempo parcial`), modalidad, seniority, estado académico, idioma requerido, fuente, sueldo mínimo aproximado, skills/tags y estado de postulación.
  - Ordenamiento: más recientes (`fecha_creacion`), cierre más próximo (`fecha_cierre`), mayor salario, menor salario y empresa (A–Z).
- **Alertas visuales de datos faltantes (signo amarillo):**
  - Si a una oferta le falta algún dato importante (sueldo, días presenciales en modalidad híbrida, fecha de cierre, duración, enlace o resumen), se muestra un indicador amarillo de advertencia en la tarjeta y en el modal de detalle señalando exactamente qué falta.
- **Vista de detalle bajo demanda:**
  - Al hacer clic en una tarjeta se abre el modal centrado con toda la ficha y se revelan el `resumen` completo, el `link` directo de postulación y la **reseña general de la empresa** (si existe en `data/empresas.json`).
- **Registro persistente de empresas (`data/empresas.json`):**
  - Lista acumulativa que **no se borra entre corridas** ni al cambiar de archivo de ofertas.
  - Almacenada por empresa (con `aliases` normalizados) para evitar duplicados si ya está registrada; cada nueva corrida solo agrega empresas nuevas o actualiza fuentes vistas.
- **Seguimiento local (`localStorage`):**
  - Estados por oferta: `Nueva`, `Guardada`, `Postulada`, `Entrevista`, `Descartada`.
  - Notas personales por oferta.
- **Pestaña de Preferencias (`preferencias.json`):**
  - Botón **Preferencias** en la barra superior que abre el formulario completo con las 6 preguntas del flujo `"buscame pega"`.
  - Vista previa en tiempo real de `preferencias.json`, guardado directo en disco dentro de la carpeta del proyecto (`el Chambatron/preferencias.json` vía `server.py`), carga automática desde disco al abrir la app, copiado rápido y respaldo por descarga si se abre sin servidor.
- **Importación / Exportación JSON:**
  - Adjuntar `.json` arrastrando sobre la ventana, mediante selector de archivo o pegado directo.
  - Modo **Fusionar** (conserva estados y notas existentes) o **Reemplazar**.
  - Exportar copia de respaldo con ofertas + estados actuales.

---

## 5. Fuentes de búsqueda (8 nacionales + 8 internacionales)

### 5.1 Fuentes nacionales — Chile (8 fuentes)

Fuentes definidas para buscar y curar ofertas en Chile (adaptables a la región del usuario y modalidad remota):

| # | Fuente | Fortaleza principal | Consideraciones al curar |
| :-: | :--- | :--- | :--- |
| 1 | **Get on Board** (`getonbrd.com`) | Mejor portal tech/remoto en Chile y LATAM; datos estructurados y sueldos frecuentes. | Tiene API pública; menos volumen de empresas tradicionales en regiones. |
| 2 | **LinkedIn** (`linkedin.com/jobs`) | Mayor volumen general en tecnología, empresas medianas/grandes y remoto/híbrido. | Restricciones de acceso sin sesión; complementar con avisos revisados con cuenta iniciada. |
| 3 | **Trabajando.cl** (`trabajando.cl`) | Muy fuerte en empresas chilenas tradicionales, prácticas y polos industriales en regiones y Santiago. | Suele omitir sueldo; deduplicar avisos replicados en bolsas universitarias. |
| 4 | **Computrabajo** (`cl.computrabajo.com`) | Alto volumen local en múltiples ciudades y comunas de Chile. | Mayor ruido y descripciones menos detalladas; requiere buen filtrado del agente. |
| 5 | **Indeed** (`cl.indeed.com`) | Buen agregador de portales y páginas corporativas a nivel regional y remoto. | Protección anti-bot fuerte y duplicados con otros portales (deduplicar por empresa + cargo). |
| 6 | **FirstJob** (`firstjob.me`) | Especializado en prácticas profesionales y primeros empleos en Chile (banca, retail, fintechs, consultoras). | Muy útil para perfiles estudiante/junior; revisar si el aviso exige seguro escolar. |
| 7 | **Bolsa Universitaria** (portal laboral institucional) | Bolsas oficiales de universidades e institutos con vacantes exclusivas y alta tasa de respuesta para estudiantes y egresados. | Requiere sesión institucional (el usuario puede pegar/exportar avisos para que el agente los estructure). |
| 8 | **Prácticas para Chile** (`practicasparachile.cl`) | Portal oficial del Servicio Civil para prácticas en ministerios y servicios públicos en todo Chile. | Enfocado en sector público; suelen tener fechas de cierre estrictas y requisitos documentales. |

### 5.2 Fuentes internacionales — Global / LATAM (8 fuentes)

Apartado independiente en la interfaz (`Internacional`) respaldado en `data/ofertas.internacionales.json` (acumulativo sin mezclarse con las ofertas nacionales):

| # | Fuente | Fortaleza principal | Consideraciones desde Chile |
| :-: | :--- | :--- | :--- |
| 1 | **We Work Remotely** (`weworkremotely.com`) | Uno de los portales remotos más confiables en programación, DevOps y producto; etiqueta *"Anywhere in the World"* y *"LATAM"*. | Menos volumen de prácticas; fuerte en full-time en inglés. |
| 2 | **Remotive** (`remotive.com`) | 100% tech remoto (Software, Data, QA, DevOps), muy curado y con filtro directo por `Worldwide` / `LATAM`. | Volumen moderado pero alta calidad y pocos avisos fantasma. |
| 3 | **Remote OK** (`remoteok.com`) | Alto volumen de startups globales, tags técnicos claros y sueldos frecuentes en USD. | Filtrar `US Only` para quedarse solo con `Worldwide` / `LATAM`. |
| 4 | **Himalayas** (`himalayas.app`) | Filtro por zona horaria (compatible con `UTC-3`/`UTC-4`), fichas limpias de empresas y enlaces a ATS. | Verificar requisitos de residencia/visa en el ATS de origen. |
| 5 | **Wellfound** (`wellfound.com`) | Mejor directorio de startups internacionales; suele publicar sueldo en USD + equity y acepta *Intern / Junior / New Grad*. | Confirmar contratación remota para LATAM (contractor / EOR). |
| 6 | **Work at a Startup (YC)** (`workatastartup.com`) | Vacantes directas de startups respaldadas por Y Combinator, con alta velocidad de aprendizaje y sueldos competitivos. | Procesos técnicos exigentes y casi 100% en inglés. |
| 7 | **Jobicy** (`jobicy.com`) | 100% remoto con filtro limpio por región (`LATAM` / `Anywhere`), seniority y sueldos en USD frecuentes. | Filtrar bien por áreas tech dentro del catálogo general. |
| 8 | **LinkedIn Global** (`linkedin.com/jobs`) | Mayor volumen de empresas de EE.UU. y Europa contratando remoto en `"Latin America"` o `"Worldwide"`. | Aplicar filtro regional explícito para evitar vacantes restringidas a EE.UU./UE. |

---

## 6. Diseño y stack elegidos

- **Stack:** HTML + CSS + JS puro (sin build ni dependencias) + servidor local mínimo en biblioteca estándar de Python ([server.py](server.py)) para servir la app en `http://localhost:4100/` y escribir `preferencias.json` directamente en la carpeta.
- **Estilo:** Sidebar fija de filtros a la izquierda, pestañas por estado, grilla de tarjetas en 2 columnas y modal centrado al hacer clic, con **tema oscuro por defecto** y botón en la barra superior para alternar entre modo oscuro y modo claro.
- **Mockups descartados:** Mockup 1 (lista compacta con drawer) y Mockup 3 (Vite + React + TypeScript).

---

## 7. Próximos pasos
1. Guardar o ajustar `../perfil.usuario.json` (fuera de la carpeta del repositorio, completando los campos `null` de `busqueda`).
2. Usar `../perfil.usuario.json` como input del agente para generar lotes de ofertas reales (`data/ofertas.usuario.json` o `data/ofertas.acumuladas.json`) y cargarlos en la interfaz.
3. Iterar sobre filtros o fuentes de búsqueda según lo que vayas necesitando en uso real.
