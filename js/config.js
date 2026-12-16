/**
 * Constantes globales, llaves de persistencia y catálogos de El Chambatron.
 */
(() => {
  const ns = (globalThis.Chambatron = globalThis.Chambatron || {});

  const STORAGE = Object.freeze({
    OFFERS            : "chambatron_offers_v7",
    OFFERS_INTL       : "chambatron_offers_intl_v1",
    SEED_VERSION      : "chambatron_seed_v1",
    SEED_INTL_VERSION : "chambatron_seed_intl_v1",
    TRACKING          : "chambatron_tracking_v1",
    THEME             : "chambatron_theme_v1",
    PREFS             : "chambatron_preferences_v1",
    SORT              : "chambatron_sort_v1",
  });

  const SEEDS = Object.freeze({
    CURRENT_LOCAL_TAG : "demo-mock-v1",
    CURRENT_INTL_TAG  : "internacionales-v1",
  });

  const SOON_DAYS = 5;

  const STATUSES = Object.freeze([
    "Nueva",
    "Guardada",
    "Postulada",
    "Entrevista",
    "Descartada",
  ]);

  const KNOWN_SOURCES = Object.freeze([
    "Get on Board",
    "LinkedIn",
    "Trabajando.cl",
    "Computrabajo",
    "Indeed",
    "FirstJob",
    "Bolsa Universitaria",
    "Prácticas para Chile",
  ]);

  const INTERNATIONAL_SOURCES = Object.freeze([
    "We Work Remotely",
    "Remotive",
    "Remote OK",
    "Himalayas",
    "Wellfound",
    "Work at a Startup (YC)",
    "Jobicy",
    "LinkedIn Global",
  ]);

  const SCOPE_COPY = Object.freeze({
    local : Object.freeze({
      file  : "ofertas.acumuladas.json",
      title : "Ofertas en Chile",
      lede  : n =>
        `${n} ${n === 1 ? "oferta" : "ofertas"} que tu agente de IA encontró a partir de tu CV, en ${KNOWN_SOURCES.length} bolsas de empleo de Chile.`,
    }),
    international : Object.freeze({
      file  : "ofertas.internacionales.json",
      title : "Ofertas internacionales",
      lede  : n =>
        `${n} ${n === 1 ? "vacante remota" : "vacantes remotas"} fuera de Chile, en un listado aparte de tu búsqueda nacional. ${INTERNATIONAL_SOURCES.length} fuentes configuradas.`,
    }),
  });

  const CURRENCY_RATES = Object.freeze({
    USD : 950,
    EUR : 1030,
  });

  const DEFAULT_PREFS_LISTS = Object.freeze({
    TIPO_OPORTUNIDAD : ["Práctica", "Trabajo"],
    JORNADA          : ["Tiempo completo", "Tiempo parcial"],
    MODALIDADES      : ["Remoto", "Híbrido", "Presencial"],
    SENIORITY        : ["Práctica", "Junior"],
    IDIOMAS          : [
      "Español",
      "Inglés técnico",
      "Inglés intermedio",
      "Inglés avanzado",
    ],
  });

  const WARNING_ICON_SVG =
    '<svg class="i" aria-hidden="true"><use href="#i-alert"/></svg>';

  ns.config = Object.freeze({
    STORAGE,
    SEEDS,
    SOON_DAYS,
    STATUSES,
    KNOWN_SOURCES,
    INTERNATIONAL_SOURCES,
    SCOPE_COPY,
    CURRENCY_RATES,
    DEFAULT_PREFS_LISTS,
    WARNING_ICON_SVG,
  });
})();
