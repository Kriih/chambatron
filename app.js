/**
 * Punto de entrada de El Chambatron.
 * Conecta el estado, los módulos de dominio, la UI v2, las preferencias y los eventos globales.
 */
(() => {
  const {
    config,
    store,
    ui,
    preferences,
    vigia,
    importer,
    utils,
  } = globalThis.Chambatron;
  const { state } = store;
  const { el } = ui;

  let enterTimer = null;

  // #region Core Render & Detail Dialog
  function render() {
    ui.renderOverview();
    ui.renderSourceFilter();
    ui.renderSkillCloud();
    ui.renderGrid();
  }

  function renderActiveDetail(offer) {
    ui.renderDetailModal(offer);
  }

  function openDetail(id) {
    const offer =
      store.getOffers().find(o => o.id === id) ||
      store.getAllOffers().find(o => o.id === id);
    if (!offer) return;

    state.activeOfferId = id;
    renderActiveDetail(offer);
    if (!el.detailModal.open) {
      el.detailModal.showModal();
    }
  }

  function closeDetail() {
    if (el.detailModal.open) {
      el.detailModal.close();
    }
  }
  // #endregion Core Render & Detail Dialog

  // #region Filter Controls & Mobile Drawer
  function bindSingleFilterGroup(container, filterKey) {
    container.addEventListener("click", event => {
      const btn = event.target.closest("button[data-value]");
      if (!btn) return;
      state.filters[filterKey] = btn.dataset.value;
      ui.renderGrid();
    });
  }

  function bindMultiFilterGroup(container, filterKey) {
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
      ui.renderGrid();
    });
  }

  function resetFilters(keepStatus = false) {
    const prevSort = state.filters.sort;
    const prevStatus = keepStatus ? state.filters.estado : "";
    state.filters = {
      ...store.createDefaultFilters(),
      sort   : prevSort,
      estado : prevStatus,
    };
  }

  function bindFilterEvents() {
    const onSearchInput = utils.debounce(() => {
      state.filters.query = el.searchInput.value;
      ui.renderGrid();
    }, 140);
    el.searchInput.addEventListener("input", onSearchInput);

    bindSingleFilterGroup(el.tipoSegmented, "tipo");
    bindSingleFilterGroup(el.jornadaSegmented, "jornada");

    bindMultiFilterGroup(el.modalidadGroup, "modalidad");
    bindMultiFilterGroup(el.filterSeniority, "seniority");
    bindMultiFilterGroup(el.filterEstadoAcademico, "estadoAcademico");
    bindMultiFilterGroup(el.filterIdioma, "idioma");

    el.filterFuente.addEventListener("change", event => {
      state.filters.fuente = event.target.value;
      ui.renderGrid();
    });

    el.filterMinSalary.addEventListener("change", event => {
      state.filters.minSalary = Number(event.target.value) || 0;
      ui.renderGrid();
    });

    el.sortSelect.addEventListener("change", event => {
      state.filters.sort = event.target.value;
      localStorage.setItem(config.STORAGE.SORT, state.filters.sort);
      ui.renderGrid();
    });

    el.skillCloud.addEventListener("click", event => {
      const btn = event.target.closest("[data-tag]");
      if (!btn) return;
      state.filters.tag = state.filters.tag === btn.dataset.tag ? "" : btn.dataset.tag;
      ui.renderGrid();
    });

    el.statusTabs.addEventListener("click", event => {
      const btn = event.target.closest("[data-estado]");
      if (!btn) return;
      state.filters.estado = btn.dataset.estado;
      ui.renderGrid();
    });

    el.activeChips.addEventListener("click", event => {
      const btn = event.target.closest("[data-remove]");
      if (!btn) return;
      const key = btn.dataset.remove;
      const value = btn.dataset.value;
      if (Array.isArray(state.filters[key])) {
        state.filters[key] = state.filters[key].filter(item => item !== value);
      } else {
        state.filters[key] = key === "minSalary" ? 0 : "";
      }
      ui.renderGrid();
    });

    el.clearFiltersBtn.addEventListener("click", () => {
      resetFilters(true);
      ui.renderGrid();
    });

    el.emptyActionBtn.addEventListener("click", event => {
      if (event.currentTarget.dataset.action === "import") {
        importer.openImportModal(state.activeScope);
        return;
      }
      resetFilters(false);
      ui.renderGrid();
    });

    // Mobile filters drawer
    el.filtersOpenBtn.addEventListener("click", () => ui.setFiltersDrawerOpen(true));
    el.filtersCloseBtn.addEventListener("click", () => ui.setFiltersDrawerOpen(false));
    el.filtersDoneBtn.addEventListener("click", () => ui.setFiltersDrawerOpen(false));
    el.filtersScrim.addEventListener("click", () => ui.setFiltersDrawerOpen(false));
    window.matchMedia("(min-width: 1024px)").addEventListener("change", event => {
      if (event.matches && el.filtersDrawer.classList.contains("is-open")) {
        ui.setFiltersDrawerOpen(false);
      }
    });
  }
  // #endregion Filter Controls & Mobile Drawer

  // #region Navigation, Detail Dialog & Global Events
  function viewFromHash() {
    if (window.location.hash === "#internacional") return "international";
    if (window.location.hash === "#preferencias") return "preferences";
    if (window.location.hash === "#vigia") return "vigia";
    return "offers";
  }

  function switchView(view, { pushHash = true } = {}) {
    state.activeView = view;
    const isPrefs = view === "preferences";
    const isVigia = view === "vigia";
    const isIntl  = view === "international";
    const isOffersView = !isPrefs && !isVigia;

    if (isOffersView) {
      const nextScope = isIntl ? "international" : "local";
      if (state.activeScope !== nextScope) {
        state.activeScope = nextScope;
        closeDetail();
        resetFilters(false);
      }
    }

    el.offersView.hidden = !isOffersView;
    el.preferencesView.hidden = !isPrefs;
    if (el.vigiaView) el.vigiaView.hidden = !isVigia;

    el.tabOffersBtn.setAttribute("aria-selected", String(view === "offers"));
    el.tabIntlBtn.setAttribute("aria-selected", String(isIntl));
    el.tabPrefsBtn.setAttribute("aria-selected", String(isPrefs));
    if (el.tabVigiaBtn) el.tabVigiaBtn.setAttribute("aria-selected", String(isVigia));
    el.resetBtn.disabled = !isOffersView;
    el.exportBtn.disabled = !isOffersView;

    if (isOffersView) {
      el.offersView.classList.remove("is-entering");
      void el.offersView.offsetWidth;
      el.offersView.classList.add("is-entering");
      render();
      clearTimeout(enterTimer);
      enterTimer = setTimeout(() => el.offersView.classList.remove("is-entering"), 1200);
    } else if (isVigia && vigia) {
      vigia.loadVigia();
    }

    const hashMap = {
      offers        : "#ofertas",
      international : "#internacional",
      preferences   : "#preferencias",
      vigia         : "#vigia",
    };
    const nextHash = hashMap[view] || "#ofertas";
    if (pushHash && window.location.hash !== nextHash) {
      window.history.replaceState(null, "", nextHash);
    }
    window.scrollTo({ top: 0 });
  }

  function handleResetOffers() {
    const isIntl = state.activeScope === "international";
    const seedList = store.getSeedOffers(state.activeScope);
    const label = isIntl ? "internacionales" : "nacionales";

    if (
      !window.confirm(
        `¿Restaurar las ${seedList.length} ofertas ${label} base? El listado actual se reemplaza; tus estados y notas se mantienen.`
      )
    ) {
      return;
    }

    store.setOffers(seedList, state.activeScope);
    resetFilters(false);
    store.persist();
    closeDetail();
    render();
    ui.showToast(`Ofertas ${label} restauradas (${seedList.length} cargadas).`);
  }

  function bindDetailDialogEvents() {
    const saveNoteDebounced = utils.debounce(() => {
      if (!state.activeOfferId) return;
      const noteInput = document.getElementById("detailNoteInput");
      if (!noteInput) return;
      store.updateTracking(state.activeOfferId, { note: noteInput.value });
      store.persist();
      const hint = document.getElementById("detailNoteHint");
      if (hint) hint.textContent = "Nota guardada en este navegador.";
    }, 350);

    el.detailModal.addEventListener("input", event => {
      if (event.target.id === "detailNoteInput") {
        const hint = document.getElementById("detailNoteHint");
        if (hint) hint.textContent = "Guardando…";
        saveNoteDebounced();
      }
    });

    el.detailModal.addEventListener("click", async event => {
      if (event.target === el.detailModal || event.target.closest("#closeDetailBtn")) {
        closeDetail();
        return;
      }

      if (event.target.closest("#detailSentBtn") && state.activeOfferId) {
        const currentStatus = store.getTracking(state.activeOfferId).status;
        const nextStatus    = currentStatus === "Postulada" ? "Nueva" : "Postulada";
        store.updateTracking(state.activeOfferId, { status: nextStatus });
        store.persist();
        ui.syncDetailSentButton(nextStatus);
        el.detailModal.querySelectorAll("[data-set-status]").forEach(btn => {
          btn.setAttribute("aria-pressed", String(btn.dataset.setStatus === nextStatus));
        });
        ui.renderOverview();
        ui.renderGrid();
        ui.showToast(
          nextStatus === "Postulada"
            ? "Oferta movida a Postulada."
            : "Oferta devuelta a pendientes."
        );
        return;
      }

      const statusBtn = event.target.closest("[data-set-status]");
      if (statusBtn && state.activeOfferId) {
        const nextStatus = statusBtn.dataset.setStatus;
        store.updateTracking(state.activeOfferId, { status: nextStatus });
        store.persist();
        ui.syncDetailSentButton(nextStatus);
        el.detailModal.querySelectorAll("[data-set-status]").forEach(btn => {
          btn.setAttribute("aria-pressed", String(btn === statusBtn));
        });
        ui.renderOverview();
        ui.renderGrid();
        ui.showToast(`Estado cambiado a ${nextStatus}.`);
        return;
      }

      if (event.target.closest("#detailCopyLinkBtn")) {
        const input = document.getElementById("detailLinkInput");
        if (!input) return;
        const copied = await utils.copyToClipboard(input.value, input);
        ui.showToast(
          copied
            ? "Enlace copiado."
            : "No se pudo copiar; selecciona el enlace y cópialo."
        );
      }
    });

    el.detailModal.addEventListener("close", () => {
      const id = state.activeOfferId;
      const noteInput = document.getElementById("detailNoteInput");
      if (id && noteInput) {
        store.updateTracking(id, { note: noteInput.value });
        store.persist();
      }
      state.activeOfferId = null;
      if (id) {
        const opener = document.querySelector(`[data-open="${CSS.escape(id)}"]`);
        if (opener) opener.focus({ preventScroll: true });
      }
    });
  }

  function bindGlobalEvents() {
    el.themeToggleBtn.addEventListener("click", () => {
      ui.applyTheme(state.theme === "dark" ? "light" : "dark");
    });

    el.brandLink.addEventListener("click", event => {
      event.preventDefault();
      switchView("offers");
    });

    function toggleQuickStatus(id, targetStatus, attrName, onMsg, offMsg) {
      const currentStatus = store.getTracking(id).status;
      const nextStatus    = currentStatus === targetStatus ? "Nueva" : targetStatus;
      store.updateTracking(id, { status: nextStatus });
      store.persist();
      ui.renderOverview();
      ui.renderGrid();
      ui.showToast(nextStatus === targetStatus ? onMsg : offMsg);
      const restoredBtn = document.querySelector(`[${attrName}="${CSS.escape(id)}"]`);
      if (restoredBtn) restoredBtn.focus({ preventScroll: true });
    }

    el.cardGrid.addEventListener("click", event => {
      const saveBtn = event.target.closest("[data-save]");
      if (saveBtn) {
        toggleQuickStatus(
          saveBtn.dataset.save,
          "Guardada",
          "data-save",
          "Oferta guardada.",
          "Oferta quitada de guardadas."
        );
        return;
      }

      const sentBtn = event.target.closest("[data-sent]");
      if (sentBtn) {
        toggleQuickStatus(
          sentBtn.dataset.sent,
          "Postulada",
          "data-sent",
          "Oferta movida a Postulada.",
          "Oferta devuelta a pendientes."
        );
        return;
      }

      const openBtn =
        event.target.closest("[data-open]") ||
        (event.target.closest(".of") && !event.target.closest("button, a")
          ? event.target.closest(".of").querySelector("[data-open]")
          : null);
      if (openBtn) openDetail(openBtn.dataset.open);
    });

    el.resetBtn.addEventListener("click", handleResetOffers);

    const viewTabs = [el.tabOffersBtn, el.tabIntlBtn, el.tabPrefsBtn, el.tabVigiaBtn].filter(Boolean);
    viewTabs.forEach(tab => {
      tab.addEventListener("click", () => switchView(tab.dataset.view));
    });

    const navTabs = document.querySelector(".views");
    if (navTabs) {
      navTabs.addEventListener("keydown", event => {
        if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
        const idx = viewTabs.indexOf(document.activeElement);
        if (idx < 0) return;
        const delta = event.key === "ArrowRight" ? 1 : viewTabs.length - 1;
        const nextTab = viewTabs[(idx + delta) % viewTabs.length];
        nextTab.focus();
        nextTab.click();
      });
    }

    document.addEventListener("keydown", event => {
      if (
        event.key === "/" &&
        !event.target.closest("input, textarea, select, [contenteditable]") &&
        !document.querySelector("dialog[open]") &&
        state.activeView !== "preferences" &&
        state.activeView !== "vigia"
      ) {
        event.preventDefault();
        if (window.matchMedia("(max-width: 1023px)").matches) {
          ui.setFiltersDrawerOpen(true);
        }
        el.searchInput.focus();
      } else if (event.key === "Escape" && el.filtersDrawer.classList.contains("is-open")) {
        ui.setFiltersDrawerOpen(false);
      }
    });

    window.addEventListener("hashchange", () => {
      const next = viewFromHash();
      if (next !== state.activeView) {
        switchView(next, { pushHash: false });
      }
    });
  }
  // #endregion Navigation, Detail Dialog & Global Events

  // #region Bootstrap
  bindFilterEvents();
  bindDetailDialogEvents();
  bindGlobalEvents();
  preferences.bindPreferencesEvents();
  if (vigia) vigia.bindVigiaEvents();
  importer.bindImportExportEvents({
    onImported : targetScope => {
      switchView(targetScope === "international" ? "international" : "offers");
    },
    onPrefsDrop : file => {
      preferences.loadPrefsFile(file);
    },
  });

  store.loadState(ui.applyTheme);
  store.loadExternalOffers(render);
  store.loadCompanies(renderActiveDetail);
  preferences.loadSavedPreferences();
  if (vigia) vigia.loadVigia();

  const initialView = viewFromHash();
  if (initialView === "offers") {
    render();
    enterTimer = setTimeout(() => el.offersView.classList.remove("is-entering"), 1200);
  } else {
    switchView(initialView, { pushHash: false });
  }
  // #endregion Bootstrap
})();
