/**
 * Lógica pura de dominio para ofertas, empresas, normalización, filtros y orden.
 * Este módulo no accede al DOM ni a localStorage para mantenerse fácilmente testeable.
 */
(() => {
  const ns = (globalThis.Chambatron = globalThis.Chambatron || {});
  const { config, utils } = ns;

  // #region Field Validation & Formatting
  const CLOSING_SOON_DAYS = 5;
  const MS_PER_DAY        = 1000 * 60 * 60 * 24;

  function isSalaryMissing(offer) {
    const sal = offer.rango_salarial;
    if (!sal) return true;
    if (typeof sal === "string") return utils.isUnsetText(sal);
    const hasNumeric =
      (typeof sal.min === "number" && sal.min > 0) ||
      (typeof sal.max === "number" && sal.max > 0);
    if (hasNumeric) return false;
    return utils.isUnsetText(sal.texto);
  }

  function isFreqMissing(offer) {
    if (String(offer.modalidad || "").toLowerCase() !== "híbrido") return false;
    const freq = String(offer.frecuencia_presencial || "").trim();
    return !freq || /por definir|no especificad/i.test(freq);
  }

  function isDurationMissing(offer) {
    const duration = String(offer.duracion || "").trim();
    return !duration || /no especificad|por definir|por convenir/i.test(duration);
  }

  function getMissingFields(offer) {
    const missing = [];
    if (isSalaryMissing(offer)) missing.push("sueldo");
    if (isFreqMissing(offer)) missing.push("días presenciales");
    if (!String(offer.fecha_cierre || "").trim()) missing.push("fecha de cierre");
    if (isDurationMissing(offer)) missing.push("duración");
    if (utils.safeUrl(offer.link) === "#") missing.push("enlace");
    if (!String(offer.resumen || "").trim()) missing.push("resumen");
    return missing;
  }

  function getMissingFieldsForCard(offer) {
    return getMissingFields(offer).filter(field => field !== "sueldo");
  }

  function getCreatedDate(offer) {
    return offer.fecha_creacion || offer.fecha_publicacion || "";
  }

  function daysUntilDate(dateStr, nowMs = Date.now()) {
    const date = utils.parseIsoDate(dateStr);
    if (!date) return null;
    const today = new Date(nowMs);
    today.setHours(0, 0, 0, 0);
    return Math.round((date.getTime() - today.getTime()) / MS_PER_DAY);
  }

  function isClosingSoon(fechaCierre, nowMs = Date.now()) {
    const diffDays = daysUntilDate(fechaCierre, nowMs);
    return diffDays !== null && diffDays >= 0 && diffDays <= CLOSING_SOON_DAYS;
  }

  function getClosingInfo(offer, nowMs = Date.now()) {
    const days = daysUntilDate(offer.fecha_cierre, nowMs);
    if (days === null) return { text: "Sin fecha de cierre", cls: "" };
    if (days < 0) return { text: `Cerró el ${utils.formatDateEs(offer.fecha_cierre)}`, cls: "past" };
    if (days === 0) return { text: "Cierra hoy", cls: "soon" };
    if (days <= CLOSING_SOON_DAYS) {
      return { text: `Cierra en ${days} ${days === 1 ? "día" : "días"}`, cls: "soon" };
    }
    return { text: `Cierra el ${utils.formatDateEs(offer.fecha_cierre)}`, cls: "" };
  }

  function formatModalidad(offer) {
    const mod = offer.modalidad || "";
    const freq = offer.frecuencia_presencial || "";
    if (!freq || mod.toLowerCase() === "remoto" || utils.isUnsetText(freq)) return mod;
    return `${mod} · ${freq}`;
  }

  function salaryClpApprox(offer) {
    const sal = offer.rango_salarial;
    if (!sal) return 0;
    let val = typeof sal.max === "number"
      ? sal.max
      : (typeof sal.min === "number" ? sal.min : 0);
    if (!val) return 0;
    if (/anual|año|year|yr/i.test(String(sal.periodo || ""))) {
      val = val / 12;
    }
    const currency = String(sal.moneda || "").toUpperCase();
    const rate = config.CURRENCY_RATES[currency];
    return rate ? val * rate : val;
  }

  function formatSalary(offer) {
    const sal = offer.rango_salarial;
    if (!sal) return "Sueldo no especificado";
    if (typeof sal === "string") return sal || "Sueldo no especificado";
    return sal.texto || "Sueldo no especificado";
  }
  // #endregion Field Validation & Formatting

  // #region Companies Index
  function normalizeCompanyKey(name) {
    return String(name ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/\b(s\.a\.|spa|ltda\.?|llc|inc\.?|chile)\b/g, "")
      .replace(/[^a-z0-9]/g, "");
  }

  function buildCompaniesIndex(rawPayload) {
    const list = Array.isArray(rawPayload)
      ? rawPayload
      : (rawPayload && Array.isArray(rawPayload.empresas) ? rawPayload.empresas : []);
    const map = new Map();
    list.forEach(entry => {
      if (!entry || !entry.nombre) return;
      const keys = [
        entry.nombre,
        ...(Array.isArray(entry.aliases) ? entry.aliases : []),
      ];
      keys.forEach(rawKey => {
        const norm = normalizeCompanyKey(rawKey);
        if (norm) map.set(norm, entry);
      });
    });
    return map;
  }

  function findCompanyReview(companiesByKey, companyName) {
    const key = normalizeCompanyKey(companyName);
    if (!key) return null;
    return companiesByKey.get(key) || null;
  }
  // #endregion Companies Index

  // #region Seed Data, Merging & Parsing
  function extractOfferArray(raw) {
    if (Array.isArray(raw)) return raw;
    if (raw && Array.isArray(raw.ofertas)) return raw.ofertas;
    return [];
  }

  function getMockOffers(root = globalThis) {
    return extractOfferArray(root.CHAMBATRON_MOCK_DATA);
  }

  function getInitialOffers(root = globalThis) {
    const candidates = [
      root.CHAMBATRON_ACUMULADAS_DATA,
      root.CHAMBATRON_RUN2_DATA,
      root.CHAMBATRON_RUN_DATA,
    ];
    for (const candidate of candidates) {
      const items = extractOfferArray(candidate);
      if (items.length > 0) return items;
    }
    return getMockOffers(root);
  }

  function getInitialInternationalOffers(root = globalThis) {
    return extractOfferArray(root.CHAMBATRON_INTERNACIONALES_DATA);
  }

  function computeOffersSignature(list) {
    const items = Array.isArray(list) ? list : [];
    if (items.length === 0) return "empty";
    const firstId = String(items[0]?.id || "");
    const lastId = String(items[items.length - 1]?.id || "");
    const idsHash = items
      .map(item => String(item?.id || ""))
      .sort()
      .join("|");
    return `ext-${items.length}-${firstId}-${lastId}-${idsHash.length}`;
  }

  function isOnlyMockOffers(list, mockList) {
    const items = Array.isArray(list) ? list : [];
    const mocks = Array.isArray(mockList) ? mockList : [];
    if (items.length === 0 || mocks.length === 0) return false;
    const mockIds = new Set(mocks.map(item => item?.id).filter(Boolean));
    return items.every(item => mockIds.has(item?.id));
  }

  function cleanOfferLink(link) {
    return String(link || "").split("#")[0].split("?")[0].trim();
  }

  function mergeOfferLists(existing, incoming) {
    const map = new Map();
    const linkToId = new Map();

    (existing || []).forEach(offer => {
      if (!offer || !offer.id) return;
      map.set(offer.id, offer);
      const clean = cleanOfferLink(offer.link);
      if (clean) linkToId.set(clean, offer.id);
    });

    (incoming || []).forEach(offer => {
      if (!offer || !offer.id) return;
      const clean = cleanOfferLink(offer.link);
      const targetId = (clean && linkToId.get(clean)) || offer.id;
      if (clean) linkToId.set(clean, targetId);
      map.set(targetId, { ...offer, id: targetId });
    });

    return [...map.values()];
  }

  function normalizeImportedOffer(item, idx) {
    if (!item || !item.cargo || !item.empresa) {
      throw new Error(`Oferta #${idx + 1} incompleta: se requiere "cargo" y "empresa".`);
    }
    return {
      id                    : item.id || `imp-${Date.now()}-${idx}`,
      cargo                 : String(item.cargo),
      empresa               : String(item.empresa),
      modalidad             : item.modalidad || "Remoto",
      frecuencia_presencial : item.frecuencia_presencial || "",
      ubicacion             : item.ubicacion || "No especificada",
      rango_salarial        : item.rango_salarial || { texto: "No especificado" },
      seniority             : item.seniority || "No especificado",
      tipo_oportunidad      : item.tipo_oportunidad || "Trabajo",
      jornada               : item.jornada || "Tiempo completo",
      estado_academico      : item.estado_academico || "Indistinto",
      idioma_requerido      : item.idioma_requerido || "Español",
      duracion              : item.duracion || "No especificada",
      tags                  : Array.isArray(item.tags) ? item.tags.map(String) : [],
      nota_agente           : item.nota_agente || "",
      resumen               : item.resumen || "",
      link                  : item.link || "",
      fecha_creacion        : item.fecha_creacion || item.fecha_publicacion || "",
      fecha_cierre          : item.fecha_cierre || "",
      fuente                : item.fuente || "",
    };
  }

  function parseJsonOffers(rawText) {
    const data = JSON.parse(rawText);
    const items = Array.isArray(data)
      ? data
      : (data && Array.isArray(data.ofertas) ? data.ofertas : null);
    if (!items) {
      throw new Error('El archivo debe contener un arreglo o la propiedad "ofertas".');
    }
    return items.map(normalizeImportedOffer);
  }

  function detectScopeFromRawJson(rawText) {
    try {
      const parsed = JSON.parse(rawText);
      const alcance = String(parsed?.alcance || "").toLowerCase();
      if (alcance === "internacional" || alcance === "international") return "international";
      if (alcance === "nacional" || alcance === "local") return "local";
    } catch (_) {}
    return null;
  }
  // #endregion Seed Data, Merging & Parsing

  // #region Filtering, Sorting & Aggregations
  function buildSearchHaystack(offer) {
    return [
      offer.cargo,
      offer.empresa,
      offer.fuente,
      offer.ubicacion,
      offer.modalidad,
      offer.frecuencia_presencial,
      offer.seniority,
      offer.tipo_oportunidad,
      offer.jornada,
      offer.estado_academico,
      offer.idioma_requerido,
      offer.duracion,
      offer.nota_agente,
      offer.resumen,
      ...(offer.tags || []),
    ]
      .join(" ")
      .toLowerCase();
  }

  function matchesFilters(offer, filters, tracking, query) {
    if (filters.tipo && offer.tipo_oportunidad !== filters.tipo) return false;
    if (filters.jornada && offer.jornada !== filters.jornada) return false;
    const modalidades = Array.isArray(filters.modalidad)
      ? filters.modalidad
      : filters.modalidad
        ? [filters.modalidad]
        : [];
    if (modalidades.length > 0 && !modalidades.includes(offer.modalidad)) return false;
    if (filters.seniority.length > 0 && !filters.seniority.includes(offer.seniority)) return false;
    if (
      filters.estadoAcademico.length > 0 &&
      !filters.estadoAcademico.includes(offer.estado_academico)
    ) {
      return false;
    }
    if (
      filters.idioma.length > 0 &&
      !filters.idioma.some(lang =>
        String(offer.idioma_requerido || "").toLowerCase().includes(lang.toLowerCase())
      )
    ) {
      return false;
    }
    if (filters.fuente && offer.fuente !== filters.fuente) return false;
    if (filters.estado) {
      if (tracking.status !== filters.estado) return false;
    } else if (!filters.includeSent && tracking.status === "Postulada") {
      return false;
    }
    if (filters.minSalary > 0 && salaryClpApprox(offer) < filters.minSalary) return false;
    if (filters.tag && !(offer.tags || []).includes(filters.tag)) return false;
    if (query && !buildSearchHaystack(offer).includes(query)) return false;
    return true;
  }

  function compareOffers(a, b, sortKey) {
    if (sortKey === "closing-soon") {
      const ca = a.fecha_cierre || "9999-12-31";
      const cb = b.fecha_cierre || "9999-12-31";
      return ca.localeCompare(cb);
    }
    if (sortKey === "salary-desc") return salaryClpApprox(b) - salaryClpApprox(a);
    if (sortKey === "salary-asc") return salaryClpApprox(a) - salaryClpApprox(b);
    if (sortKey === "company") return (a.empresa || "").localeCompare(b.empresa || "");
    return String(getCreatedDate(b)).localeCompare(String(getCreatedDate(a)));
  }

  function filterAndSortOffers(offers, filters, getTrackingFn) {
    const query = filters.query.trim().toLowerCase();
    return offers
      .filter(offer => matchesFilters(offer, filters, getTrackingFn(offer.id), query))
      .sort((a, b) => compareOffers(a, b, filters.sort));
  }

  function getActiveFilterCount(filters) {
    const modalidadCount = Array.isArray(filters.modalidad)
      ? filters.modalidad.length
      : filters.modalidad
        ? 1
        : 0;
    return (
      (filters.query ? 1 : 0) +
      (filters.tipo ? 1 : 0) +
      (filters.jornada ? 1 : 0) +
      modalidadCount +
      (filters.seniority?.length || 0) +
      (filters.estadoAcademico?.length || 0) +
      (filters.idioma?.length || 0) +
      (filters.fuente ? 1 : 0) +
      (filters.minSalary > 0 ? 1 : 0) +
      (filters.tag ? 1 : 0)
    );
  }

  function hasActiveFilters(filters) {
    return getActiveFilterCount(filters) > 0 || Boolean(filters.estado);
  }

  function countOffersByStatus(offers, getTrackingFn) {
    const counts = { "" : 0 };
    config.STATUSES.forEach(status => {
      counts[status] = 0;
    });
    offers.forEach(offer => {
      const st = getTrackingFn(offer.id).status;
      if (counts[st] !== undefined) counts[st]++;
      if (st !== "Postulada") counts[""]++;
    });
    return counts;
  }

  function getTopSkillTags(offers, limit = 14) {
    const counts = new Map();
    offers.forEach(offer => {
      (offer.tags || []).forEach(tag => {
        counts.set(tag, (counts.get(tag) || 0) + 1);
      });
    });
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, limit)
      .map(([tag]) => tag);
  }

  function getAvailableSources(offers, scope) {
    const baseSources = scope === "international"
      ? config.INTERNATIONAL_SOURCES
      : config.KNOWN_SOURCES;
    const extraSources = [
      ...new Set(offers.map(offer => String(offer.fuente || "").trim()).filter(Boolean)),
    ]
      .filter(src => !baseSources.includes(src))
      .sort((a, b) => a.localeCompare(b));
    return [...baseSources, ...extraSources];
  }
  // #endregion Filtering, Sorting & Aggregations

  ns.offers = Object.freeze({
    isSalaryMissing,
    isFreqMissing,
    isDurationMissing,
    getMissingFields,
    getMissingFieldsForCard,
    getCreatedDate,
    daysUntilDate,
    isClosingSoon,
    getClosingInfo,
    formatModalidad,
    salaryClpApprox,
    formatSalary,
    normalizeCompanyKey,
    buildCompaniesIndex,
    findCompanyReview,
    extractOfferArray,
    getMockOffers,
    getInitialOffers,
    getInitialInternationalOffers,
    computeOffersSignature,
    isOnlyMockOffers,
    mergeOfferLists,
    parseJsonOffers,
    detectScopeFromRawJson,
    filterAndSortOffers,
    getActiveFilterCount,
    hasActiveFilters,
    countOffersByStatus,
    getTopSkillTags,
    getAvailableSources,
  });
})();
