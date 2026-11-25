/**
 * Punto de entrada de El Chambatron.
 * Conecta el estado, los módulos de dominio, la UI, las preferencias y los eventos globales.
 */
(() => {
  const {
    offers      : offerDomain,
    store,
    ui,
    preferences,
    importer,
  } = globalThis.Chambatron;
  const { state } = store;
  const { el } = ui;

  // #region Core Render & Detail Modal
  function render() {
    ui.renderSourceFilter();
    ui.renderStatusTabs();
    ui.renderSkillCloud();
    ui.renderGrid();
  }

  function renderActiveDetail(offer) {
    ui.renderDetailModal(offer, { onTrackingChange: render });
  }

  function openDetail(id) {
    const offer =
      store.getOffers().find(o => o.id === id) ||
      store.getAllOffers().find(o => o.id === id);
    if (!offer) return;
    state.activeOfferId = id;
    renderActiveDetail(offer);
    el.detailModalBackdrop.hidden = false;
  }

  function closeDetail() {
    state.activeOfferId = null;
    el.detailModalBackdrop.hidden = true;
  }
  // #endregion Core Render & Detail Modal

  // #region Filter Controls
  function bindButtonGroup(container, filterKey, activeClass = "active") {
    container.addEventListener("click", event => {
      const btn = event.target.closest("button[data-value]");
      if (!btn) return;
      container.querySelectorAll("button").forEach(b => b.classList.remove(activeClass));
      btn.classList.add(activeClass);
      state.filters[filterKey] = btn.dataset.value;
      render();
    });
  }

  function syncMultiButtonGroup(container, selectedValues, activeClass = "active") {
    const selected = new Set(selectedValues || []);
    container.querySelectorAll("button[data-value]").forEach(btn => {
      const val = btn.dataset.value;
      const isActive = val === "" ? selected.size === 0 : selected.has(val);
      btn.classList.toggle(activeClass, isActive);
      btn.setAttribute("aria-pressed", String(isActive));
    });
  }

  function bindMultiButtonGroup(container, filterKey, activeClass = "active") {
    container.addEventListener("click", event => {
      const btn = event.target.closest("button[data-value]");
      if (!btn) return;
      const val = btn.dataset.value;
      const current = new Set(state.filters[filterKey] || []);
      if (val === "") {
        current.clear();
      } else if (current.has(val)) {
        current.delete(val);
      } else {
        current.add(val);
      }
      state.filters[filterKey] = [...current];
      syncMultiButtonGroup(container, state.filters[filterKey], activeClass);
      render();
    });
  }

  function resetFilters() {
    state.filters = store.createDefaultFilters();
    el.searchInput.value = "";
    syncMultiButtonGroup(el.filterSeniority, []);
    syncMultiButtonGroup(el.filterEstadoAcademico, []);
    syncMultiButtonGroup(el.filterIdioma, []);
    el.filterFuente.value = "";
    el.filterMinSalary.value = "0";
    el.sortSelect.value = "recent";
    [el.tipoSegmented, el.jornadaSegmented, el.modalidadGroup].forEach(group => {
      group.querySelectorAll("button").forEach((btn, idx) => btn.classList.toggle("active", idx === 0));
    });
  }

  function bindFilterEvents() {
    el.searchInput.addEventListener("input", event => {
      state.filters.query = event.target.value;
      render();
    });

    bindButtonGroup(el.tipoSegmented, "tipo");
    bindButtonGroup(el.jornadaSegmented, "jornada");
    bindButtonGroup(el.modalidadGroup, "modalidad");

    bindMultiButtonGroup(el.filterSeniority, "seniority");
    bindMultiButtonGroup(el.filterEstadoAcademico, "estadoAcademico");
    bindMultiButtonGroup(el.filterIdioma, "idioma");

    el.filterFuente.addEventListener("change", event => {
      state.filters.fuente = event.target.value;
      render();
    });

    el.filterMinSalary.addEventListener("change", event => {
      state.filters.minSalary = Number(event.target.value) || 0;
      render();
    });

    el.sortSelect.addEventListener("change", event => {
      state.filters.sort = event.target.value;
      render();
    });

    el.skillCloud.addEventListener("click", event => {
      const btn = event.target.closest("[data-tag]");
      if (!btn) return;
      state.filters.tag = state.filters.tag === btn.dataset.tag ? "" : btn.dataset.tag;
      render();
    });

    el.statusTabs.addEventListener("click", event => {
      const btn = event.target.closest("[data-estado]");
      if (!btn) return;
      state.filters.estado = btn.dataset.estado;
      render();
    });

    el.clearFiltersBtn.addEventListener("click", () => {
      resetFilters();
      render();
    });
  }
  // #endregion Filter Controls

  // #region Navigation, Reset & Global Events
  function switchView(view) {
    state.activeView = view;
    const showPrefs = view === "preferences";
    const isIntl = view === "international";

    if (!showPrefs) {
      const nextScope = isIntl ? "international" : "local";
      if (state.activeScope !== nextScope) {
        state.activeScope = nextScope;
        closeDetail();
        resetFilters();
        render();
      } else {
        ui.renderScopeHeader();
      }
    }

    el.offersView.hidden = showPrefs;
    el.preferencesView.hidden = !showPrefs;
    el.tabOffersBtn.classList.toggle("active", view === "offers");
    el.tabIntlBtn.classList.toggle("active", isIntl);
    el.tabPrefsBtn.classList.toggle("active", showPrefs);
  }

  function handleResetOffers() {
    if (state.activeScope === "international") {
      store.setOffers(store.getSeedOffers("international"), "international");
      resetFilters();
      store.persist();
      closeDetail();
      switchView("international");
      render();
      ui.showToast(`Ofertas internacionales restauradas (${store.getOffers("international").length} cargadas).`);
      return;
    }

    store.setOffers(store.getSeedOffers("local"), "local");
    state.tracking = {};
    resetFilters();
    store.persist();
    closeDetail();
    switchView("offers");
    render();
    ui.showToast(`Ofertas restauradas (${store.getOffers("local").length} cargadas).`);
  }

  function bindGlobalEvents() {
    el.themeToggleBtn.addEventListener("click", () => {
      ui.applyTheme(state.theme === "dark" ? "light" : "dark");
    });

    el.cardGrid.addEventListener("click", event => {
      const intlBtn = event.target.closest('[data-action="open-intl-import"]');
      if (intlBtn) {
        importer.openImportModal("international");
        return;
      }
      const card = event.target.closest(".offer-card");
      if (!card) return;
      openDetail(card.dataset.id);
    });

    el.cardGrid.addEventListener("keydown", event => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const card = event.target.closest(".offer-card");
      if (!card) return;
      event.preventDefault();
      openDetail(card.dataset.id);
    });

    el.closeDetailBtn.addEventListener("click", closeDetail);
    el.detailModalBackdrop.addEventListener("click", event => {
      if (event.target === el.detailModalBackdrop) closeDetail();
    });

    el.resetBtn.addEventListener("click", handleResetOffers);

    el.tabOffersBtn.addEventListener("click", () => switchView("offers"));
    el.tabIntlBtn.addEventListener("click", () => switchView("international"));
    el.tabPrefsBtn.addEventListener("click", () => switchView("preferences"));
    el.backToOffersBtn.addEventListener("click", () =>
      switchView(state.activeScope === "international" ? "international" : "offers")
    );

    document.addEventListener("keydown", event => {
      if (
        event.key === "/" &&
        !el.offersView.hidden &&
        document.activeElement.tagName !== "INPUT" &&
        document.activeElement.tagName !== "TEXTAREA"
      ) {
        event.preventDefault();
        el.searchInput.focus();
      } else if (event.key === "Escape") {
        if (!el.importModalBackdrop.hidden) importer.closeImportModal();
        else if (!el.detailModalBackdrop.hidden) closeDetail();
      }
    });
  }
  // #endregion Navigation, Reset & Global Events

  // #region Bootstrap
  bindFilterEvents();
  bindGlobalEvents();
  preferences.bindPreferencesEvents();
  importer.bindImportExportEvents({
    onImported : targetScope => {
      switchView(targetScope === "international" ? "international" : "offers");
      render();
    },
  });

  store.loadState(ui.applyTheme);
  store.loadExternalOffers(render);
  store.loadCompanies(renderActiveDetail);
  preferences.loadSavedPreferences();
  render();
  // #endregion Bootstrap
})();
