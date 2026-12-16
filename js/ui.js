/**
 * Caché de elementos DOM y funciones de renderizado de la interfaz v2.
 */
(() => {
  const ns = (globalThis.Chambatron = globalThis.Chambatron || {});
  const { config, offers: offerDomain, store, utils } = ns;

  // #region DOM Cache
  const el = {
    brandLink             : document.getElementById("brandLink"),
    tabOffersBtn          : document.getElementById("tabOffersBtn"),
    tabIntlBtn            : document.getElementById("tabIntlBtn"),
    tabPrefsBtn           : document.getElementById("tabPrefsBtn"),
    tabVigiaBtn           : document.getElementById("tabVigiaBtn"),
    themeToggleBtn        : document.getElementById("themeToggleBtn"),
    resetBtn              : document.getElementById("resetBtn"),
    exportBtn             : document.getElementById("exportBtn"),
    openImportBtn         : document.getElementById("openImportBtn"),
    offersView            : document.getElementById("offersView"),
    ovEyebrow             : document.getElementById("ovEyebrow"),
    ovTitle               : document.getElementById("ovTitle"),
    ovLede                : document.getElementById("ovLede"),
    kpis                  : document.getElementById("kpis"),
    statusTabs            : document.getElementById("statusTabs"),
    filtersDrawer         : document.getElementById("filtersDrawer"),
    clearFiltersBtn       : document.getElementById("clearFiltersBtn"),
    filtersCloseBtn       : document.getElementById("filtersCloseBtn"),
    filtersDoneBtn        : document.getElementById("filtersDoneBtn"),
    filtersOpenBtn        : document.getElementById("filtersOpenBtn"),
    filtersCountBadge     : document.getElementById("filtersCountBadge"),
    filtersScrim          : document.getElementById("filtersScrim"),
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
    resultsCount          : document.getElementById("resultsCount"),
    activeChips           : document.getElementById("activeChips"),
    sortSelect            : document.getElementById("sortSelect"),
    cardGrid              : document.getElementById("cardGrid"),
    emptyState            : document.getElementById("emptyState"),
    emptyTitle            : document.getElementById("emptyTitle"),
    emptyText             : document.getElementById("emptyText"),
    emptyActionBtn        : document.getElementById("emptyActionBtn"),
    preferencesView       : document.getElementById("preferencesView"),
    vigiaView             : document.getElementById("vigiaView"),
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
    prefsJsonPreview      : document.getElementById("prefsJsonPreview"),
    savePrefsBtn          : document.getElementById("savePrefsBtn"),
    copyPrefsBtn          : document.getElementById("copyPrefsBtn"),
    loadPrefsBtn          : document.getElementById("loadPrefsBtn"),
    loadPrefsInput        : document.getElementById("loadPrefsInput"),
    clearPrefsBtn         : document.getElementById("clearPrefsBtn"),
    detailModal           : document.getElementById("detailModal"),
    detailEyebrow         : document.getElementById("detailEyebrow"),
    detailSentBtn         : document.getElementById("detailSentBtn"),
    detailTitle           : document.getElementById("detailTitle"),
    detailBody            : document.getElementById("detailBody"),
    closeDetailBtn        : document.getElementById("closeDetailBtn"),
    importModal           : document.getElementById("importModal"),
    closeImportBtn        : document.getElementById("closeImportBtn"),
    cancelImportBtn       : document.getElementById("cancelImportBtn"),
    dataFilesBox          : document.getElementById("dataFilesBox"),
    dataFilesList         : document.getElementById("dataFilesList"),
    fileDrop              : document.getElementById("fileDrop"),
    fileInput             : document.getElementById("fileInput"),
    pasteJson             : document.getElementById("pasteJson"),
    importError           : document.getElementById("importError"),
    submitPasteBtn        : document.getElementById("submitPasteBtn"),
    globalDropOverlay     : document.getElementById("globalDropOverlay"),
    dropOverlayHint       : document.getElementById("dropOverlayHint"),
    toast                 : document.getElementById("toast"),
  };
  // #endregion DOM Cache

  // #region Shared Helpers, Theme & Toast
  let toastTimer = null;

  function icon(name) {
    return `<svg class="i" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  }

  function applyTheme(theme) {
    const isLight = theme === "light";
    store.state.theme = isLight ? "light" : "dark";
    document.documentElement.classList.toggle("is-light", isLight);
    document.documentElement.dataset.theme = store.state.theme;
    localStorage.setItem(config.STORAGE.THEME, store.state.theme);

    el.themeToggleBtn.innerHTML = icon(isLight ? "moon" : "sun");
    el.themeToggleBtn.setAttribute(
      "aria-label",
      isLight ? "Cambiar a modo oscuro" : "Cambiar a modo claro"
    );

    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute("content", isLight ? "#f4f4f1" : "#0f0f0f");
    }
  }

  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.classList.remove("is-on");
    }, 2800);
  }

  function setFiltersDrawerOpen(open) {
    el.filtersDrawer.classList.toggle("is-open", open);
    el.filtersScrim.hidden = !open;
    document.documentElement.classList.toggle("is-locked", open);
    el.filtersOpenBtn.setAttribute("aria-expanded", String(open));
    if (open) {
      setTimeout(() => el.filtersCloseBtn.focus(), 50);
    } else {
      el.filtersOpenBtn.focus({ preventScroll: true });
    }
  }
  // #endregion Shared Helpers, Theme & Toast

  // #region Overview, KPIs, Pipeline & Filters
  function renderOverview() {
    const { state } = store;
    const offers = store.getOffers();
    const copy = config.SCOPE_COPY[state.activeScope] || config.SCOPE_COPY.local;
    const latest = offers.map(offerDomain.getCreatedDate).filter(Boolean).sort().pop();

    el.ovEyebrow.textContent = latest
      ? `${copy.file} · actualizado el ${utils.formatDateEs(latest, true)}`
      : copy.file;
    el.ovTitle.textContent = copy.title;
    el.ovLede.textContent = copy.lede(offers.length);

    const countStatus = st => offers.filter(o => store.getTracking(o.id).status === st).length;
    const soonCount = offers.filter(
      o => offerDomain.isClosingSoon(o.fecha_cierre) && store.getTracking(o.id).status !== "Descartada"
    ).length;
    const noSalaryCount = offers.filter(offerDomain.isSalaryMissing).length;

    const kpi = (label, value, st, cls = "") =>
      `<div class="${cls}" data-st="${st}"><dt>${label}</dt><dd>${value}</dd></div>`;

    el.kpis.innerHTML =
      kpi("Guardadas", countStatus("Guardada"), "Guardada") +
      kpi("Postuladas", countStatus("Postulada"), "Postulada") +
      kpi("Entrevistas", countStatus("Entrevista"), "Entrevista") +
      kpi(`Cierran en ${config.SOON_DAYS} días`, soonCount, "", soonCount ? "kpi--warn" : "") +
      kpi("Sin sueldo", noSalaryCount, "", noSalaryCount ? "kpi--warn" : "");

    document.querySelectorAll("[data-count]").forEach(node => {
      const scope = node.dataset.count;
      node.textContent = String(store.getOffers(scope).length);
    });
  }

  function renderSourceFilter() {
    const { state } = store;
    const offers = store.getOffers();
    const allSources = offerDomain.getAvailableSources(offers, state.activeScope);
    const current = state.filters.fuente;

    el.filterFuente.innerHTML =
      '<option value="">Todas las fuentes</option>' +
      allSources
        .map(src => {
          const count = offers.filter(o => o.fuente === src).length;
          return `<option value="${utils.esc(src)}">${utils.esc(src)}${count > 0 ? ` (${count})` : ""}</option>`;
        })
        .join("");
    el.filterFuente.value = allSources.includes(current) ? current : "";
  }

  function renderStatusTabs(filteredBase) {
    const { state } = store;
    const list = filteredBase || store.getOffers();
    const counts = offerDomain.countOffersByStatus(list, id => store.getTracking(id));
    const tabs = ["", ...config.STATUSES];

    el.statusTabs.innerHTML = tabs
      .map(st => {
        const label = st || "Pendientes";
        const active = state.filters.estado === st;
        return `<button type="button" class="pipe" data-st="${utils.esc(st)}" data-estado="${utils.esc(st)}" aria-pressed="${active}">${utils.esc(label)}<span class="n">${counts[st] || 0}</span></button>`;
      })
      .join("");
  }

  function renderSkillCloud() {
    const { state } = store;
    const topTags = offerDomain.getTopSkillTags(store.getOffers(), 14);
    el.skillCloud.innerHTML = topTags
      .map(
        tag =>
          `<button type="button" class="chip" data-tag="${utils.esc(tag)}" aria-pressed="${state.filters.tag === tag}">${utils.esc(tag)}</button>`
      )
      .join("");
  }

  function renderActiveChips() {
    const f = store.state.filters;
    const chips = [];
    const pushChip = (label, key, value = "") => {
      chips.push(
        `<button type="button" class="achip" data-remove="${key}" data-value="${utils.esc(value)}" aria-label="Quitar filtro ${utils.esc(label)}">${utils.esc(label)}${icon("x")}</button>`
      );
    };

    if (f.query) pushChip(`“${f.query}”`, "query");
    if (f.tipo) pushChip(f.tipo, "tipo");
    if (f.jornada) pushChip(f.jornada, "jornada");
    f.modalidad.forEach(v => pushChip(v, "modalidad", v));
    f.seniority.forEach(v => pushChip(v, "seniority", v));
    f.estadoAcademico.forEach(v => pushChip(v, "estadoAcademico", v));
    f.idioma.forEach(v => pushChip(v, "idioma", v));
    if (f.fuente) pushChip(f.fuente, "fuente");
    if (f.minSalary > 0) pushChip(`Desde $${utils.formatClp(f.minSalary)}`, "minSalary");
    if (f.tag) pushChip(f.tag, "tag");

    el.activeChips.innerHTML = chips.join("");
  }

  function syncFilterControls() {
    const f = store.state.filters;
    const syncSingle = (container, value) => {
      container.querySelectorAll("button[data-value]").forEach(btn => {
        btn.setAttribute("aria-pressed", String(btn.dataset.value === value));
      });
    };
    const syncMulti = (container, values) => {
      const selected = new Set(values || []);
      container.querySelectorAll("button[data-value]").forEach(btn => {
        const val = btn.dataset.value;
        const on = val === "" ? selected.size === 0 : selected.has(val);
        btn.setAttribute("aria-pressed", String(on));
      });
    };

    if (el.searchInput.value !== f.query) el.searchInput.value = f.query;
    syncSingle(el.tipoSegmented, f.tipo);
    syncSingle(el.jornadaSegmented, f.jornada);
    syncMulti(el.modalidadGroup, f.modalidad);
    syncMulti(el.filterSeniority, f.seniority);
    syncMulti(el.filterEstadoAcademico, f.estadoAcademico);
    syncMulti(el.filterIdioma, f.idioma);
    el.filterFuente.value = f.fuente;
    el.filterMinSalary.value = String(f.minSalary || 0);
    el.sortSelect.value = f.sort || "recent";

    const activeCount = offerDomain.getActiveFilterCount(f);
    el.clearFiltersBtn.hidden = activeCount === 0;
    el.filtersCountBadge.textContent = activeCount ? String(activeCount) : "";
  }
  // #endregion Overview, KPIs, Pipeline & Filters

  // #region Cards & Empty State Rendering
  function buildOfferCardHtml(offer, index) {
    const { esc, isUnsetText, formatDateEs, listJoinEs } = utils;
    const tracking = store.getTracking(offer.id);
    const missingCard = offerDomain.getMissingFieldsForCard(offer);
    const salaryMissing = offerDomain.isSalaryMissing(offer);
    const closingInfo = offerDomain.getClosingInfo(offer);
    const createdDate = offerDomain.getCreatedDate(offer);
    const saved       = tracking.status === "Guardada";
    const sent        = tracking.status === "Postulada";
    const meta = [
      offer.tipo_oportunidad,
      offer.jornada,
      offerDomain.formatModalidad(offer),
      offer.seniority,
    ].filter(val => val && !isUnsetText(val));

    return `
      <article class="of" data-id="${esc(offer.id)}" data-st="${esc(tracking.status)}" style="--i:${Math.min(index, 9)}">
        <div class="of__head">
          <span class="of__co">${esc(offer.empresa)}</span>
          ${offer.fuente ? `<span class="of__src">${esc(offer.fuente)}</span>` : ""}
          <span class="st">${esc(tracking.status)}</span>
        </div>
        <h3 class="of__title">
          <button type="button" class="of__open" data-open="${esc(offer.id)}">${esc(offer.cargo)}</button>
        </h3>
        <p class="salary${salaryMissing ? " is-missing" : ""}">
          ${salaryMissing ? icon("alert") : ""}${esc(offerDomain.formatSalary(offer))}
        </p>
        <ul class="meta">${meta.map(item => `<li>${esc(item)}</li>`).join("")}</ul>
        ${offer.ubicacion && !isUnsetText(offer.ubicacion) ? `<p class="loc">${icon("pin")}${esc(offer.ubicacion)}</p>` : ""}
        ${missingCard.length ? `<p class="missing">${icon("alert")}<span><b>Faltan datos:</b> ${esc(listJoinEs(missingCard))}</span></p>` : ""}
        ${offer.nota_agente ? `<div class="note"><span class="note__k">Nota del agente IA</span><p>${esc(offer.nota_agente)}</p></div>` : ""}
        ${(offer.tags || []).length ? `<ul class="tags">${offer.tags.slice(0, 6).map(tag => `<li>${esc(tag)}</li>`).join("")}</ul>` : ""}
        <div class="of__foot">
          <span>${createdDate ? `Creada el ${esc(formatDateEs(createdDate))}` : ""}</span>
          <span class="${closingInfo.cls}">${esc(closingInfo.text)}</span>
          <div class="of__actions">
            <button
              type="button"
              class="save"
              data-save="${esc(offer.id)}"
              aria-pressed="${saved}"
              aria-label="${saved ? "Quitar de guardadas" : "Guardar oferta"}: ${esc(offer.cargo)}"
            >
              ${icon("bookmark")}${saved ? "Guardada" : "Guardar"}
            </button>
            <button
              type="button"
              class="save save--sent"
              data-sent="${esc(offer.id)}"
              aria-pressed="${sent}"
              aria-label="${sent ? "Quitar marca de enviada" : "Marcar como enviada"}: ${esc(offer.cargo)}"
            >
              ${icon("send")}${sent ? "Enviada" : "Enviado"}
            </button>
          </div>
        </div>
      </article>
    `;
  }

  function renderGrid() {
    const { state } = store;
    const allOffers   = store.getOffers();
    const baseFilters = {
      ...state.filters,
      estado      : "",
      includeSent : true,
    };
    const filteredBase = offerDomain.filterAndSortOffers(
      allOffers,
      baseFilters,
      id => store.getTracking(id)
    );
    const list = offerDomain.filterAndSortOffers(
      allOffers,
      state.filters,
      id => store.getTracking(id)
    );

    renderStatusTabs(filteredBase);
    el.cardGrid.innerHTML = list.map(buildOfferCardHtml).join("");
    el.emptyState.hidden = list.length > 0;

    const sentTotal    = allOffers.filter(o => store.getTracking(o.id).status === "Postulada").length;
    const pendingTotal = allOffers.length - sentTotal;

    if (list.length === 0) {
      const noneLoaded  = allOffers.length === 0;
      const allAreSent  = !noneLoaded && state.filters.estado === "" && pendingTotal === 0;
      el.emptyTitle.textContent = noneLoaded
        ? "Todavía no hay ofertas aquí"
        : allAreSent
          ? "No te quedan ofertas pendientes"
          : "Ninguna oferta coincide";
      el.emptyText.textContent = noneLoaded
        ? "Adjunta el JSON que te entregó tu agente de IA para verlas en esta lista."
        : allAreSent
          ? `Ya marcaste ${sentTotal} ${sentTotal === 1 ? "oferta como enviada" : "ofertas como enviadas"}. Puedes revisarlas en la pestaña Postulada.`
          : "Prueba con menos filtros, otro estado o una palabra distinta.";
      el.emptyActionBtn.textContent = noneLoaded ? "Adjuntar JSON" : "Limpiar filtros";
      el.emptyActionBtn.dataset.action = noneLoaded ? "import" : "clear";
    }

    if (state.filters.estado === "" && sentTotal > 0) {
      const sentLabel = `${sentTotal} ${sentTotal === 1 ? "enviada" : "enviadas"}`;
      el.resultsCount.innerHTML = `<strong>${list.length}</strong> de ${pendingTotal} pendientes · ${sentLabel}`;
    } else {
      el.resultsCount.innerHTML = `<strong>${list.length}</strong> de ${allOffers.length} ${allOffers.length === 1 ? "oferta" : "ofertas"}`;
    }
    el.filtersDoneBtn.textContent = `Ver ${list.length} ${list.length === 1 ? "oferta" : "ofertas"}`;
    renderActiveChips();
    syncFilterControls();
  }
  // #endregion Cards & Empty State Rendering

  // #region Detail Modal Rendering
  function buildCompanyHtml(company) {
    if (!company) return "";
    const { esc, safeUrl } = utils;
    const webHref = company.web ? safeUrl(company.web) : "#";
    const hasWeb = webHref !== "#";

    return `
      <div class="dsec">
        <span class="dsec__k">La empresa</span>
        <div class="company">
          <div class="company__row">
            ${company.rubro ? `<span><b>Rubro:</b> ${esc(company.rubro)}</span>` : ""}
            ${company.ubicacion_referencia ? `<span><b>Base:</b> ${esc(company.ubicacion_referencia)}</span>` : ""}
            ${hasWeb ? `<a class="company__web" href="${esc(webHref)}" target="_blank" rel="noopener noreferrer">Sitio web ↗</a>` : ""}
          </div>
          ${company.resena ? `<p>${esc(company.resena)}</p>` : ""}
        </div>
      </div>
    `;
  }

  function syncDetailSentButton(status) {
    if (!el.detailSentBtn) return;
    const isSent = status === "Postulada";
    const label  = isSent ? "Quitar marca de enviada" : "Marcar como enviada";
    el.detailSentBtn.setAttribute("aria-pressed", String(isSent));
    el.detailSentBtn.setAttribute("aria-label", label);
    el.detailSentBtn.title = label;
  }

  function renderDetailModal(offer) {
    const { esc, safeUrl, isUnsetText, formatDateEs, listJoinEs } = utils;
    const tracking = store.getTracking(offer.id);
    syncDetailSentButton(tracking.status);
    const company = store.findCompanyReview(offer.empresa);
    const missing = offerDomain.getMissingFields(offer);
    const salaryMissing = offerDomain.isSalaryMissing(offer);
    const closingInfo = offerDomain.getClosingInfo(offer);
    const createdDate = offerDomain.getCreatedDate(offer);
    const safeHref = safeUrl(offer.link);
    const hasLink = safeHref !== "#";

    const fact = (label, value, isRaw = false) =>
      `<div><dt>${label}</dt><dd>${isRaw ? value : esc(value || "No especificado")}</dd></div>`;

    el.detailEyebrow.textContent = [offer.empresa, offer.ubicacion, offer.fuente]
      .filter(v => v && !isUnsetText(v))
      .join(" · ");
    el.detailTitle.textContent = offer.cargo;

    el.detailBody.innerHTML = `
      <div class="dsec">
        <span class="dsec__k" id="detailStatusLabel">Estado de tu postulación</span>
        <div class="statuspick" role="group" aria-labelledby="detailStatusLabel">
          ${config.STATUSES.map(
            st =>
              `<button type="button" data-st="${esc(st)}" data-set-status="${esc(st)}" aria-pressed="${tracking.status === st}">${esc(st)}</button>`
          ).join("")}
        </div>
      </div>

      ${
        missing.length
          ? `<p class="missing">${icon("alert")}<span><b>Faltan datos:</b> ${esc(listJoinEs(missing))}. Pregúntalos antes de postular.</span></p>`
          : ""
      }

      <dl class="facts">
        ${fact("Sueldo", `<span class="salary${salaryMissing ? " is-missing" : ""}">${esc(offerDomain.formatSalary(offer))}</span>`, true)}
        ${fact("Tipo y jornada", [offer.tipo_oportunidad, offer.jornada].filter(Boolean).join(" · "))}
        ${fact("Modalidad", offerDomain.formatModalidad(offer))}
        ${fact("Seniority y estado académico", [offer.seniority, offer.estado_academico].filter(Boolean).join(" · "))}
        ${fact("Idioma requerido", offer.idioma_requerido)}
        ${fact("Duración", isUnsetText(offer.duracion) ? "" : offer.duracion)}
        ${fact("Creada", formatDateEs(createdDate, true))}
        ${fact("Cierre", offer.fecha_cierre ? `${formatDateEs(offer.fecha_cierre, true)}${closingInfo.cls === "soon" ? ` · ${closingInfo.text.toLowerCase()}` : ""}` : "")}
        ${fact("Fuente", offer.fuente)}
      </dl>

      ${offer.nota_agente ? `<div class="note"><span class="note__k">Nota del agente IA</span><p>${esc(offer.nota_agente)}</p></div>` : ""}

      ${offer.resumen ? `<div class="dsec"><span class="dsec__k">Resumen de la oferta</span><p class="prose">${esc(offer.resumen)}</p></div>` : ""}

      ${(offer.tags || []).length ? `<div class="dsec"><span class="dsec__k">Skills</span><ul class="tags">${offer.tags.map(tag => `<li>${esc(tag)}</li>`).join("")}</ul></div>` : ""}

      ${buildCompanyHtml(company)}

      <div class="dsec">
        <span class="dsec__k">Enlace de postulación</span>
        ${
          hasLink
            ? `<div class="linkrow">
                <input type="text" readonly value="${esc(safeHref)}" aria-label="Enlace de la oferta" id="detailLinkInput" />
                <button type="button" class="btn btn--secondary btn--sm" id="detailCopyLinkBtn">${icon("copy")}Copiar enlace</button>
                <a class="btn btn--primary btn--sm" href="${esc(safeHref)}" target="_blank" rel="noopener noreferrer">${icon("external")}Abrir oferta</a>
              </div>`
            : `<p class="missing">${icon("alert")}<span>La oferta no trae un enlace válido.</span></p>`
        }
      </div>

      <label class="dsec">
        <span class="dsec__k">Tus notas</span>
        <textarea class="ta" id="detailNoteInput" placeholder="Qué te gustó, a quién contactaste, cuándo es la entrevista">${esc(tracking.note || "")}</textarea>
        <span class="saved-hint" id="detailNoteHint" aria-live="polite"></span>
      </label>
    `;

    el.detailBody.scrollTop = 0;
  }
  // #endregion Detail Modal Rendering

  ns.ui = Object.freeze({
    el,
    icon,
    applyTheme,
    showToast,
    setFiltersDrawerOpen,
    renderOverview,
    renderSourceFilter,
    renderStatusTabs,
    renderSkillCloud,
    renderActiveChips,
    syncFilterControls,
    syncDetailSentButton,
    renderGrid,
    renderDetailModal,
  });
})();
