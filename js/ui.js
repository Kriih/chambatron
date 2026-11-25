/**
 * Caché de elementos DOM y funciones de renderizado de la interfaz principal.
 */
(() => {
  const ns = (globalThis.Chambatron = globalThis.Chambatron || {});
  const { config, offers: offerDomain, store, utils } = ns;

  // #region DOM Cache
  const el = {
    tabOffersBtn          : document.getElementById("tabOffersBtn"),
    tabIntlBtn            : document.getElementById("tabIntlBtn"),
    tabPrefsBtn           : document.getElementById("tabPrefsBtn"),
    offersView            : document.getElementById("offersView"),
    intlScopeBanner       : document.getElementById("intlScopeBanner"),
    intlScopeSub          : document.getElementById("intlScopeSub"),
    intlImportBtn         : document.getElementById("intlImportBtn"),
    preferencesView       : document.getElementById("preferencesView"),
    backToOffersBtn       : document.getElementById("backToOffersBtn"),
    prefsForm             : document.getElementById("prefsForm"),
    prefNombre            : document.getElementById("prefNombre"),
    prefCvRef             : document.getElementById("prefCvRef"),
    prefEstadoAcademico   : document.getElementById("prefEstadoAcademico"),
    prefUbicaciones       : document.getElementById("prefUbicaciones"),
    prefMaxDias           : document.getElementById("prefMaxDias"),
    prefRoles             : document.getElementById("prefRoles"),
    prefRolesAdyacentes   : document.getElementById("prefRolesAdyacentes"),
    prefAbiertoAprender   : document.getElementById("prefAbiertoAprender"),
    prefSueldoMin         : document.getElementById("prefSueldoMin"),
    prefIncluirSinSueldo  : document.getElementById("prefIncluirSinSueldo"),
    prefDuracion          : document.getElementById("prefDuracion"),
    prefInicio            : document.getElementById("prefInicio"),
    prefFuentesGroup      : document.getElementById("prefFuentesGroup"),
    prefFuentesIntlGroup  : document.getElementById("prefFuentesIntlGroup"),
    prefCantidad          : document.getElementById("prefCantidad"),
    prefNotas             : document.getElementById("prefNotas"),
    prefsSavedBadge       : document.getElementById("prefsSavedBadge"),
    savePrefsBtn          : document.getElementById("savePrefsBtn"),
    copyPrefsBtn          : document.getElementById("copyPrefsBtn"),
    loadPrefsBtn          : document.getElementById("loadPrefsBtn"),
    loadPrefsInput        : document.getElementById("loadPrefsInput"),
    clearPrefsBtn         : document.getElementById("clearPrefsBtn"),
    prefsJsonPreview      : document.getElementById("prefsJsonPreview"),
    themeToggleBtn        : document.getElementById("themeToggleBtn"),
    searchInput           : document.getElementById("searchInput"),
    tipoSegmented         : document.getElementById("tipoSegmented"),
    jornadaSegmented      : document.getElementById("jornadaSegmented"),
    modalidadGroup        : document.getElementById("modalidadGroup"),
    filterSeniority       : document.getElementById("filterSeniority"),
    filterEstadoAcademico : document.getElementById("filterEstadoAcademico"),
    filterIdioma          : document.getElementById("filterIdioma"),
    filterFuente          : document.getElementById("filterFuente"),
    filterMinSalary       : document.getElementById("filterMinSalary"),
    skillCloud            : document.getElementById("skillCloud"),
    clearFiltersBtn       : document.getElementById("clearFiltersBtn"),
    statusTabs            : document.getElementById("statusTabs"),
    resultsCount          : document.getElementById("resultsCount"),
    sortSelect            : document.getElementById("sortSelect"),
    cardGrid              : document.getElementById("cardGrid"),
    detailModalBackdrop   : document.getElementById("detailModalBackdrop"),
    detailEyebrow         : document.getElementById("detailEyebrow"),
    detailTitle           : document.getElementById("detailTitle"),
    detailBody            : document.getElementById("detailBody"),
    closeDetailBtn        : document.getElementById("closeDetailBtn"),
    openImportBtn         : document.getElementById("openImportBtn"),
    importModalBackdrop   : document.getElementById("importModalBackdrop"),
    closeImportBtn        : document.getElementById("closeImportBtn"),
    cancelImportBtn       : document.getElementById("cancelImportBtn"),
    fileDrop              : document.getElementById("fileDrop"),
    fileInput             : document.getElementById("fileInput"),
    dataFilesBox          : document.getElementById("dataFilesBox"),
    dataFilesList         : document.getElementById("dataFilesList"),
    pasteJson             : document.getElementById("pasteJson"),
    submitPasteBtn        : document.getElementById("submitPasteBtn"),
    importError           : document.getElementById("importError"),
    exportBtn             : document.getElementById("exportBtn"),
    resetBtn              : document.getElementById("resetBtn"),
    globalDropOverlay     : document.getElementById("globalDropOverlay"),
    toast                 : document.getElementById("toast"),
  };
  // #endregion DOM Cache

  // #region Theme & Toast
  let toastTimer = null;

  function applyTheme(theme) {
    store.state.theme = theme === "light" ? "light" : "dark";
    document.documentElement.dataset.theme = store.state.theme;
    localStorage.setItem(config.STORAGE.THEME, store.state.theme);
    el.themeToggleBtn.textContent = store.state.theme === "dark" ? "Modo claro" : "Modo oscuro";
  }

  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, 3000);
  }
  // #endregion Theme & Toast

  // #region Sidebar & Toolbar Rendering
  function renderSourceFilter() {
    const { state } = store;
    const offers = store.getOffers();
    const allSources = offerDomain.getAvailableSources(offers, state.activeScope);
    const current = state.filters.fuente;
    const defaultLabel =
      state.activeScope === "international" && allSources.length === 0
        ? "Todas las fuentes (por definir)"
        : "Todas las fuentes";

    el.filterFuente.innerHTML =
      `<option value="">${utils.esc(defaultLabel)}</option>` +
      allSources
        .map(src => {
          const count = offers.filter(o => o.fuente === src).length;
          return `<option value="${utils.esc(src)}">${utils.esc(src)}${count > 0 ? ` (${count})` : ""}</option>`;
        })
        .join("");

    el.filterFuente.value = current;
  }

  function renderStatusTabs() {
    const { state } = store;
    const counts = offerDomain.countOffersByStatus(store.getOffers(), store.getTracking);
    const tabs = [
      { key: "", label: "Todas" },
      ...config.STATUSES.map(status => ({ key: status, label: status })),
    ];

    el.statusTabs.innerHTML = tabs
      .map(
        tab => `
        <button
          type="button"
          class="status-tab ${state.filters.estado === tab.key ? "active" : ""}"
          data-estado="${utils.esc(tab.key)}"
        >
          ${utils.esc(tab.label)}
          <span class="status-tab-count">${counts[tab.key] ?? 0}</span>
        </button>`
      )
      .join("");
  }

  function renderSkillCloud() {
    const { state } = store;
    const top = offerDomain.getTopSkillTags(store.getOffers(), 14);

    el.skillCloud.innerHTML = top
      .map(
        tag => `
        <button
          type="button"
          class="skill-chip ${state.filters.tag === tag ? "active" : ""}"
          data-tag="${utils.esc(tag)}"
        >${utils.esc(tag)}</button>`
      )
      .join("");

    el.clearFiltersBtn.hidden = !offerDomain.hasActiveFilters(state.filters);
  }

  function renderScopeHeader() {
    const isIntl = store.state.activeScope === "international";
    el.intlScopeBanner.hidden = !isIntl;
    if (!isIntl) return;

    const count = store.getOffers("international").length;
    const totalSources = config.INTERNATIONAL_SOURCES.length;
    el.intlScopeSub.textContent =
      count > 0
        ? `Apartado independiente para vacantes globales y remotas fuera de Chile (${count} cargadas · ${totalSources} fuentes configuradas).`
        : `Apartado independiente para vacantes globales y remotas fuera de Chile (${totalSources} fuentes configuradas).`;
  }
  // #endregion Sidebar & Toolbar Rendering

  // #region Offer Cards & Grid
  function renderOfferCard(offer) {
    const tr = store.getTracking(offer.id);
    const tipoBadge = offer.tipo_oportunidad === "Práctica" ? "badge-practica" : "badge-trabajo";
    const created = offerDomain.getCreatedDate(offer);
    const closing = offer.fecha_cierre || "";
    const closingSoon = offerDomain.isClosingSoon(closing);
    const missing = offerDomain.getMissingFields(offer);
    const salaryMissing = offerDomain.isSalaryMissing(offer);
    const { esc } = utils;
    const { WARNING_ICON_SVG } = config;

    // Resumen y link se reservan para el modal al hacer clic en la tarjeta.
    return `
      <article
        class="offer-card ${tr.status === "Descartada" ? "is-discarded" : ""}"
        data-id="${esc(offer.id)}"
        tabindex="0"
        role="button"
        aria-label="Abrir detalle de ${esc(offer.cargo)}"
      >
        <div class="card-top">
          <div>
            <div class="card-company-row">
              <span class="card-company">${esc(offer.empresa)}</span>
              ${offer.fuente ? `<span class="source-badge">${esc(offer.fuente)}</span>` : ""}
            </div>
            <h3 class="card-title">${esc(offer.cargo)}</h3>
          </div>
          <div class="card-top-right">
            ${
              missing.length > 0
                ? `<span class="warning-dot" title="Falta especificar: ${esc(missing.join(", "))}" aria-label="Falta información importante: ${esc(missing.join(", "))}">${WARNING_ICON_SVG}</span>`
                : ""
            }
            <span class="status-pill status-${esc(tr.status)}">${esc(tr.status)}</span>
          </div>
        </div>

        <div class="card-salary ${salaryMissing ? "card-salary-missing" : ""}">${esc(offerDomain.formatSalary(offer))}</div>

        <div class="card-meta-row">
          <span class="badge ${tipoBadge}">${esc(offer.tipo_oportunidad)}</span>
          <span class="badge">${esc(offer.jornada)}</span>
          <span class="badge">${esc(offerDomain.formatModalidad(offer))}</span>
          <span class="badge">${esc(offer.seniority)}</span>
        </div>

        <div class="card-location">${esc(offer.ubicacion)}</div>

        <div class="card-details-strip">
          ${offer.estado_academico ? `<div class="card-detail-item"><span>Académico:</span> ${esc(offer.estado_academico)}</div>` : ""}
          ${offer.idioma_requerido ? `<div class="card-detail-item"><span>Idioma:</span> ${esc(offer.idioma_requerido)}</div>` : ""}
          ${offer.duracion ? `<div class="card-detail-item"><span>Duración:</span> ${esc(offer.duracion)}</div>` : ""}
        </div>

        ${
          missing.length > 0
            ? `<div class="missing-warning">${WARNING_ICON_SVG}<span><strong>Falta en el aviso:</strong> ${esc(missing.join(" · "))}</span></div>`
            : ""
        }

        ${
          offer.nota_agente
            ? `<div class="agent-box"><strong>Nota del agente</strong>${esc(offer.nota_agente)}</div>`
            : ""
        }

        <div class="card-tags">
          ${(offer.tags || []).map(tag => `<span class="card-tag">${esc(tag)}</span>`).join("")}
        </div>

        <div class="card-foot">
          <div class="card-dates">
            ${created ? `<span>Creada: ${esc(created)}</span>` : ""}
            ${closing ? `<span class="${closingSoon ? "date-closing-soon" : ""}">Cierra: ${esc(closing)}</span>` : ""}
          </div>
          <span class="card-cta">Ver resumen y link →</span>
        </div>
      </article>
    `;
  }

  function renderGrid() {
    renderScopeHeader();
    const { state } = store;
    const offers = store.getOffers();
    const filtered = offerDomain.filterAndSortOffers(offers, state.filters, store.getTracking);
    const labelUnit = state.activeScope === "international" ? "ofertas internacionales" : "ofertas";
    el.resultsCount.textContent = `${filtered.length} de ${offers.length} ${labelUnit}`;

    if (offers.length === 0 && state.activeScope === "international") {
      el.cardGrid.innerHTML = `
        <div class="empty-box">
          <strong>Aún no hay ofertas internacionales cargadas.</strong>
          <p>${config.INTERNATIONAL_SOURCES.length} fuentes internacionales configuradas (${config.INTERNATIONAL_SOURCES.join(", ")}). Puedes iniciar una búsqueda con el agente o adjuntar un archivo JSON manualmente.</p>
          <div class="empty-box-actions">
            <button type="button" class="btn btn-primary" data-action="open-intl-import">Adjuntar JSON internacional</button>
          </div>
        </div>`;
      return;
    }

    if (filtered.length === 0) {
      el.cardGrid.innerHTML = `
        <div class="empty-box">
          <strong>No se encontraron ofertas con estos filtros.</strong>
          <p>Ajusta los criterios de la barra lateral o adjunta un nuevo archivo JSON.</p>
        </div>`;
      return;
    }

    el.cardGrid.innerHTML = filtered.map(renderOfferCard).join("");
  }
  // #endregion Offer Cards & Grid

  // #region Detail Modal Rendering
  function renderCompanyReviewSection(companyName) {
    const companyInfo = store.findCompanyReview(companyName);
    if (!companyInfo) return "";

    const webHref = companyInfo.web ? utils.safeUrl(companyInfo.web) : "#";
    const { esc } = utils;

    return `
      <div>
        <h3 class="section-heading">Reseña general de la empresa</h3>
        <div class="company-review-card">
          <div class="company-review-meta">
            ${companyInfo.rubro ? `<span><strong>Rubro:</strong> ${esc(companyInfo.rubro)}</span>` : ""}
            ${companyInfo.ubicacion_referencia ? `<span><strong>Base:</strong> ${esc(companyInfo.ubicacion_referencia)}</span>` : ""}
            ${webHref !== "#" ? `<a href="${esc(webHref)}" target="_blank" rel="noopener noreferrer">Sitio web ↗</a>` : ""}
          </div>
          <p class="company-review-text">${esc(companyInfo.resena || "")}</p>
        </div>
      </div>`;
  }

  function renderDetailModal(offer, callbacks = {}) {
    if (!offer) return;
    const tr = store.getTracking(offer.id);
    const href = utils.safeUrl(offer.link);
    const created = offerDomain.getCreatedDate(offer);
    const closing = offer.fecha_cierre || "No especificada";
    const missing = offerDomain.getMissingFields(offer);
    const salaryMissing = offerDomain.isSalaryMissing(offer);
    const freqMissing = offerDomain.isFreqMissing(offer);
    const durMissing = offerDomain.isDurationMissing(offer);
    const closingMissing = !String(offer.fecha_cierre || "").trim();
    const { esc } = utils;
    const { WARNING_ICON_SVG } = config;

    el.detailEyebrow.textContent =
      `${offer.empresa} · ${offer.ubicacion}${offer.fuente ? ` · Fuente: ${offer.fuente}` : ""}`;
    el.detailTitle.textContent = offer.cargo;

    el.detailBody.innerHTML = `
      ${
        missing.length > 0
          ? `<div class="missing-warning">${WARNING_ICON_SVG}<span><strong>Información faltante en el aviso original:</strong> ${esc(missing.join(", "))}. Conviene confirmarlo con la empresa o reclutador.</span></div>`
          : ""
      }

      <div class="detail-facts">
        <div class="fact-cell ${salaryMissing ? "fact-cell-missing" : ""}"><span>Rango salarial</span><strong style="${salaryMissing ? "" : "color: var(--emerald)"}">${esc(offerDomain.formatSalary(offer))}</strong></div>
        <div class="fact-cell"><span>Tipo y jornada</span><strong>${esc(offer.tipo_oportunidad)} · ${esc(offer.jornada)}</strong></div>
        <div class="fact-cell ${freqMissing ? "fact-cell-missing" : ""}"><span>Modalidad / Presencialidad</span><strong>${esc(offerDomain.formatModalidad(offer))}</strong></div>
        <div class="fact-cell"><span>Seniority / Estado académico</span><strong>${esc(offer.seniority)} · ${esc(offer.estado_academico || "No especificado")}</strong></div>
        <div class="fact-cell"><span>Idioma requerido</span><strong>${esc(offer.idioma_requerido || "No especificado")}</strong></div>
        <div class="fact-cell ${durMissing ? "fact-cell-missing" : ""}"><span>Duración</span><strong>${esc(offer.duracion || "No especificada")}</strong></div>
        <div class="fact-cell"><span>Fecha de creación</span><strong>${esc(created || "No especificada")}</strong></div>
        <div class="fact-cell ${closingMissing ? "fact-cell-missing" : ""}"><span>Fecha de cierre</span><strong class="${offerDomain.isClosingSoon(offer.fecha_cierre) ? "date-closing-soon" : ""}">${esc(closing)}</strong></div>
        <div class="fact-cell"><span>Fuente</span><strong>${esc(offer.fuente || "No especificada")}</strong></div>
      </div>

      ${
        offer.nota_agente
          ? `
        <div>
          <h3 class="section-heading">Nota del agente</h3>
          <div class="agent-box">${esc(offer.nota_agente)}</div>
        </div>`
          : ""
      }

      <div>
        <h3 class="section-heading">Resumen de la oferta</h3>
        <p class="resumen-text">${esc(offer.resumen || "Sin resumen disponible.")}</p>
      </div>

      ${renderCompanyReviewSection(offer.empresa)}

      <div>
        <h3 class="section-heading">Enlace de postulación</h3>
        <div class="link-panel">
          <span class="link-raw">${esc(offer.link || "Enlace no disponible")}</span>
          <div class="link-actions">
            <button type="button" class="btn btn-outline" id="copyUrlBtn">Copiar</button>
            <a class="btn btn-primary" href="${esc(href)}" target="_blank" rel="noopener noreferrer">Abrir oferta ↗</a>
          </div>
        </div>
      </div>

      <div>
        <h3 class="section-heading">Skills / Tags</h3>
        <div class="card-tags">
          ${(offer.tags || []).map(tag => `<span class="card-tag">${esc(tag)}</span>`).join("")}
        </div>
      </div>

      <div>
        <h3 class="section-heading">Estado</h3>
        <div class="status-bar-picker" id="modalStatusPicker">
          ${config.STATUSES.map(
            status => `
            <button
              type="button"
              class="status-btn ${tr.status === status ? "active" : ""}"
              data-status="${esc(status)}"
            >${esc(status)}</button>`
          ).join("")}
        </div>
      </div>

      <div>
        <h3 class="section-heading">Notas personales</h3>
        <textarea class="note-input" id="modalNoteInput" placeholder="Escribe tus comentarios sobre esta postulación...">${esc(tr.note || "")}</textarea>
      </div>
    `;

    document.getElementById("copyUrlBtn")?.addEventListener("click", async () => {
      const copied = await utils.copyToClipboard(offer.link || "");
      showToast(copied ? "Enlace copiado." : "No se pudo copiar el enlace.");
    });

    document.getElementById("modalStatusPicker")?.addEventListener("click", event => {
      const btn = event.target.closest("[data-status]");
      if (!btn) return;
      store.updateTracking(offer.id, { status: btn.dataset.status });
      store.persist();
      if (typeof callbacks.onTrackingChange === "function") {
        callbacks.onTrackingChange();
      }
      renderDetailModal(offer, callbacks);
      showToast(`Estado cambiado a "${btn.dataset.status}"`);
    });

    document.getElementById("modalNoteInput")?.addEventListener("input", event => {
      store.updateTracking(offer.id, { note: event.target.value });
      store.persist();
    });
  }
  // #endregion Detail Modal Rendering

  ns.ui = Object.freeze({
    el,
    applyTheme,
    showToast,
    renderSourceFilter,
    renderStatusTabs,
    renderSkillCloud,
    renderScopeHeader,
    renderOfferCard,
    renderGrid,
    renderDetailModal,
  });
})();
