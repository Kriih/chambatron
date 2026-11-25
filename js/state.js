/**
 * Estado centralizado de la aplicación y capa de persistencia (localStorage + API externa).
 */
(() => {
  const ns = (globalThis.Chambatron = globalThis.Chambatron || {});
  const { config, offers: offerDomain, utils } = ns;

  // #region State & Accessors
  function createDefaultFilters() {
    return {
      query           : "",
      tipo            : "",
      jornada         : "",
      modalidad       : "",
      seniority       : [],
      estadoAcademico : [],
      idioma          : [],
      fuente          : "",
      estado          : "",
      minSalary       : 0,
      tag             : "",
      sort            : "recent",
    };
  }

  const state = {
    offersByScope : {
      local         : [],
      international : [],
    },
    externalSeeds : {
      local         : null,
      international : null,
    },
    activeScope    : "local",
    activeView     : "offers",
    companiesByKey : new Map(),
    tracking       : {},
    activeOfferId  : null,
    theme          : "dark",
    filters        : createDefaultFilters(),
  };

  function getOffers(scope = state.activeScope) {
    return state.offersByScope[scope] || [];
  }

  function setOffers(list, scope = state.activeScope) {
    state.offersByScope[scope] = Array.isArray(list) ? list : [];
  }

  function getSeedOffers(scope = state.activeScope) {
    const external = state.externalSeeds[scope];
    if (Array.isArray(external) && external.length > 0) {
      return external;
    }
    return scope === "international"
      ? offerDomain.getInitialInternationalOffers(window)
      : offerDomain.getInitialOffers(window);
  }

  function getAllOffers() {
    return [...state.offersByScope.local, ...state.offersByScope.international];
  }

  function getTracking(id) {
    return state.tracking[id] || { status: "Nueva", note: "" };
  }

  function updateTracking(id, patch) {
    state.tracking[id] = { ...getTracking(id), ...patch };
  }

  function findCompanyReview(companyName) {
    return offerDomain.findCompanyReview(state.companiesByKey, companyName);
  }
  // #endregion State & Accessors

  // #region Persistence & Hydration
  function loadOptionalScript(src) {
    return new Promise(resolve => {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.head.appendChild(script);
    });
  }

  function hydrateScope(options) {
    const {
      scope,
      storageKey,
      seedVersionKey,
      currentTag,
      seedOffers,
      mergeOnlyIfSeedNonEmpty,
    } = options;

    const savedRaw = localStorage.getItem(storageKey);
    const lastSeed = localStorage.getItem(seedVersionKey);

    if (!savedRaw) {
      setOffers(seedOffers, scope);
      localStorage.setItem(seedVersionKey, currentTag);
      return;
    }

    const parsedSaved = JSON.parse(savedRaw);
    const shouldMerge =
      lastSeed !== currentTag &&
      (!mergeOnlyIfSeedNonEmpty || seedOffers.length > 0);

    if (shouldMerge) {
      const merged = offerDomain.mergeOfferLists(parsedSaved, seedOffers);
      setOffers(merged, scope);
      localStorage.setItem(storageKey, JSON.stringify(merged));
      localStorage.setItem(seedVersionKey, currentTag);
      return;
    }

    setOffers(parsedSaved, scope);
  }

  function applyExternalScope(scope, externalList, storageKey, seedVersionKey) {
    if (!Array.isArray(externalList) || externalList.length === 0) {
      return false;
    }

    state.externalSeeds[scope] = externalList;
    const signature = offerDomain.computeOffersSignature(externalList);
    const currentList = getOffers(scope);
    const lastSeed = localStorage.getItem(seedVersionKey);

    const replaceDemoOnly =
      scope === "local" &&
      offerDomain.isOnlyMockOffers(currentList, offerDomain.getMockOffers(window));

    if (replaceDemoOnly || currentList.length === 0) {
      setOffers(externalList, scope);
      localStorage.setItem(storageKey, JSON.stringify(externalList));
      localStorage.setItem(seedVersionKey, signature);
      return true;
    }

    if (lastSeed !== signature) {
      const merged = offerDomain.mergeOfferLists(currentList, externalList);
      setOffers(merged, scope);
      localStorage.setItem(storageKey, JSON.stringify(merged));
      localStorage.setItem(seedVersionKey, signature);
      return true;
    }

    return false;
  }

  function loadState(onApplyTheme) {
    const savedTheme = localStorage.getItem(config.STORAGE.THEME);
    onApplyTheme(savedTheme === "light" ? "light" : "dark");

    const savedSort = localStorage.getItem(config.STORAGE.SORT);
    if (savedSort) {
      state.filters.sort = savedSort;
    }

    const seedOffers = offerDomain.getInitialOffers(window);
    const seedIntlOffers = offerDomain.getInitialInternationalOffers(window);

    try {
      const savedTracking = localStorage.getItem(config.STORAGE.TRACKING);
      state.tracking = savedTracking ? JSON.parse(savedTracking) : {};

      hydrateScope({
        scope                   : "local",
        storageKey              : config.STORAGE.OFFERS,
        seedVersionKey          : config.STORAGE.SEED_VERSION,
        currentTag              : config.SEEDS.CURRENT_LOCAL_TAG,
        seedOffers              : seedOffers,
        mergeOnlyIfSeedNonEmpty : false,
      });

      hydrateScope({
        scope                   : "international",
        storageKey              : config.STORAGE.OFFERS_INTL,
        seedVersionKey          : config.STORAGE.SEED_INTL_VERSION,
        currentTag              : config.SEEDS.CURRENT_INTL_TAG,
        seedOffers              : seedIntlOffers,
        mergeOnlyIfSeedNonEmpty : true,
      });
    } catch (_) {
      setOffers(seedOffers, "local");
      setOffers(seedIntlOffers, "international");
      state.tracking = {};
    }
  }

  async function loadExternalOffers(onUpdated) {
    let localOffers = [];
    let intlOffers = [];

    if (utils.isHttpRuntime()) {
      try {
        const res = await fetch("/api/ofertas", { cache: "no-store" });
        if (!res.ok) return;
        const payload = await res.json();
        if (!payload || !payload.ok) return;
        localOffers = offerDomain.extractOfferArray(payload.local);
        intlOffers = offerDomain.extractOfferArray(payload.international);
      } catch (_) {
        return;
      }
    } else {
      await Promise.all([
        loadOptionalScript("../datos_personales/ofertas.acumuladas.js"),
        loadOptionalScript("../datos_personales/ofertas.internacionales.js"),
      ]);
      localOffers = offerDomain.extractOfferArray(window.CHAMBATRON_ACUMULADAS_DATA);
      intlOffers = offerDomain.extractOfferArray(window.CHAMBATRON_INTERNACIONALES_DATA);
    }

    const changedLocal = applyExternalScope(
      "local",
      localOffers,
      config.STORAGE.OFFERS,
      config.STORAGE.SEED_VERSION
    );
    const changedIntl = applyExternalScope(
      "international",
      intlOffers,
      config.STORAGE.OFFERS_INTL,
      config.STORAGE.SEED_INTL_VERSION
    );

    if ((changedLocal || changedIntl) && typeof onUpdated === "function") {
      onUpdated();
    }
  }

  function persist() {
    localStorage.setItem(config.STORAGE.OFFERS, JSON.stringify(getOffers("local")));
    localStorage.setItem(config.STORAGE.OFFERS_INTL, JSON.stringify(getOffers("international")));
    localStorage.setItem(config.STORAGE.TRACKING, JSON.stringify(state.tracking));
  }

  async function loadCompanies(onActiveOfferRefresh) {
    const demoCompanies = window.CHAMBATRON_EMPRESAS_DATA;
    if (demoCompanies) {
      state.companiesByKey = offerDomain.buildCompaniesIndex(demoCompanies);
    }

    if (utils.isHttpRuntime()) {
      try {
        const res = await fetch("/api/empresas", { cache: "no-store" });
        if (!res.ok) return;
        const payload = await res.json();
        if (!payload || !payload.data) return;

        state.companiesByKey = offerDomain.buildCompaniesIndex(payload.data);
        if (state.activeOfferId && typeof onActiveOfferRefresh === "function") {
          const active = getAllOffers().find(o => o.id === state.activeOfferId);
          if (active) onActiveOfferRefresh(active);
        }
      } catch (_) {}
      return;
    }

    const loaded = await loadOptionalScript("../datos_personales/empresas.js");
    if (!loaded || !window.CHAMBATRON_EMPRESAS_DATA) return;

    const personalIndex = offerDomain.buildCompaniesIndex(window.CHAMBATRON_EMPRESAS_DATA);
    personalIndex.forEach((entry, key) => state.companiesByKey.set(key, entry));
    if (state.activeOfferId && typeof onActiveOfferRefresh === "function") {
      const active = getAllOffers().find(o => o.id === state.activeOfferId);
      if (active) onActiveOfferRefresh(active);
    }
  }
  // #endregion Persistence & Hydration

  ns.store = Object.freeze({
    state,
    createDefaultFilters,
    getOffers,
    setOffers,
    getSeedOffers,
    getAllOffers,
    getTracking,
    updateTracking,
    findCompanyReview,
    loadState,
    loadExternalOffers,
    persist,
    loadCompanies,
  });
})();
