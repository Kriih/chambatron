/**
 * Constantes globales, llaves de persistencia y catálogos de El Chambatron.
 */
(() => {
  const ns = (globalThis.Chambatron = globalThis.Chambatron || {});

  const STORAGE = Object.freeze({
    OFFERS            : "chambatron_offers_v6",
    OFFERS_INTL       : "chambatron_offers_intl_v1",
    SEED_VERSION      : "chambatron_seed_v1",
    SEED_INTL_VERSION : "chambatron_seed_intl_v1",
    TRACKING          : "chambatron_tracking_v1",
    THEME             : "chambatron_theme_v1",
    PREFS             : "chambatron_preferences_v1",
  });

  const SEEDS = Object.freeze({
    CURRENT_LOCAL_TAG : "demo-mock-v1",
    CURRENT_INTL_TAG  : "internacionales-v1",
  });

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
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>' +
    '<line x1="12" y1="9" x2="12" y2="13"/>' +
    '<line x1="12" y1="17" x2="12.01" y2="17"/>' +
    "</svg>";

  ns.config = Object.freeze({
    STORAGE,
    SEEDS,
    STATUSES,
    KNOWN_SOURCES,
    INTERNATIONAL_SOURCES,
    CURRENCY_RATES,
    DEFAULT_PREFS_LISTS,
    WARNING_ICON_SVG,
  });
})();
