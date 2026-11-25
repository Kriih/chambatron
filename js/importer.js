/**
 * Modal de importación JSON (<dialog>), carga desde ../datos_personales/ y data/,
 * drag & drop global y exportación de respaldos.
 */
(() => {
  const ns = (globalThis.Chambatron = globalThis.Chambatron || {});
  const { config, offers: offerDomain, store, ui, utils } = ns;
  const { el } = ui;

  // #region Data Folder Listing & Dialog Controls
  async function loadDataFilesList() {
    if (!utils.isHttpRuntime()) {
      el.dataFilesBox.hidden = true;
      return;
    }

    try {
      const res = await fetch("/api/data-files", { cache: "no-store" });
      if (!res.ok) {
        el.dataFilesBox.hidden = true;
        return;
      }
      const data = await res.json();
      const files = Array.isArray(data.files) ? data.files : [];
      if (files.length === 0) {
        el.dataFilesBox.hidden = true;
        return;
      }

      el.dataFilesList.innerHTML = files
        .map(file => {
          const prefix = file.source === "personal" ? "Personal · " : "Demo · ";
          return `<button type="button" class="btn btn--secondary btn--sm" data-url="${utils.esc(file.url)}">${utils.esc(prefix + file.name)}</button>`;
        })
        .join("");
      el.dataFilesBox.hidden = false;
    } catch (_) {
      el.dataFilesBox.hidden = true;
    }
  }

  function openImportModal(defaultScope = store.state.activeScope) {
    el.importError.hidden = true;
    el.pasteJson.value = "";
    const targetRadio = document.querySelector(`input[name="importScope"][value="${defaultScope}"]`);
    if (targetRadio) targetRadio.checked = true;
    if (!el.importModal.open) el.importModal.showModal();
    loadDataFilesList();
  }

  function closeImportModal() {
    if (el.importModal.open) el.importModal.close();
  }
  // #endregion Data Folder Listing & Dialog Controls

  // #region Import & Export Logic
  function restoreTrackingFromRawJson(rawText, normalizedOffers) {
    try {
      const parsed = JSON.parse(rawText);
      const rawItems = Array.isArray(parsed)
        ? parsed
        : (parsed && Array.isArray(parsed.ofertas) ? parsed.ofertas : []);
      rawItems.forEach((rawItem, idx) => {
        const seg = rawItem && rawItem.seguimiento;
        if (seg && config.STATUSES.includes(seg.status) && normalizedOffers[idx]) {
          store.updateTracking(normalizedOffers[idx].id, {
            status : seg.status,
            note   : seg.note || "",
          });
        }
      });
    } catch (_) {}
  }

  function importRawText(rawText, forceMode, forceScope, callbacks = {}) {
    el.importError.hidden = true;
    try {
      const incoming = offerDomain.parseJsonOffers(rawText);
      if (incoming.length === 0) {
        throw new Error("El archivo no trae ofertas.");
      }

      const mode =
        forceMode ||
        document.querySelector('input[name="importMode"]:checked')?.value ||
        "merge";
      const modalScope = document.querySelector('input[name="importScope"]:checked')?.value;
      const targetScope =
        forceScope ||
        offerDomain.detectScopeFromRawJson(rawText) ||
        modalScope ||
        store.state.activeScope;
      const scopePrefix = targetScope === "international" ? "Internacional: " : "";
      const currentList = store.getOffers(targetScope);

      restoreTrackingFromRawJson(rawText, incoming);

      if (mode === "replace") {
        store.setOffers(incoming, targetScope);
        ui.showToast(
          `${scopePrefix}${incoming.length} ${incoming.length === 1 ? "oferta cargada" : "ofertas cargadas"}; el listado anterior se reemplazó.`
        );
      } else {
        const prevCount = currentList.length;
        const merged = offerDomain.mergeOfferLists(currentList, incoming);
        const added = Math.max(0, merged.length - prevCount);
        const updated = Math.max(0, incoming.length - added);
        store.setOffers(merged, targetScope);
        ui.showToast(
          `${scopePrefix}${added} ${added === 1 ? "oferta nueva" : "ofertas nuevas"} y ${updated} ${updated === 1 ? "actualizada" : "actualizadas"} (total: ${merged.length}).`
        );
      }

      store.persist();
      closeImportModal();
      if (typeof callbacks.onImported === "function") {
        callbacks.onImported(targetScope);
      }
    } catch (err) {
      el.importError.textContent = err.message || "JSON inválido. Revisa comas y comillas.";
      el.importError.hidden = false;
      if (!el.importModal.open) el.importModal.showModal();
    }
  }

  function readFileAndImport(file, forceMode, forceScope, callbacks = {}) {
    if (!file) return;
    if (!/\.json$/i.test(file.name) && file.type !== "application/json") {
      el.importError.textContent = "El archivo debe ser .json.";
      el.importError.hidden = false;
      if (!el.importModal.open) ui.showToast("El archivo debe ser .json.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      const resolvedScope =
        forceScope ||
        (forceMode ? offerDomain.detectScopeFromRawJson(text) || store.state.activeScope : undefined);
      importRawText(text, forceMode, resolvedScope, callbacks);
    };
    reader.readAsText(file, "utf-8");
  }

  function exportActiveScope() {
    const isIntl = store.state.activeScope === "international";
    const offers = store.getOffers();
    const payload = {
      version      : "1.1",
      alcance      : isIntl ? "internacional" : "nacional",
      exportado_en : new Date().toISOString(),
      ofertas      : offers.map(offer => ({ ...offer, seguimiento: store.getTracking(offer.id) })),
    };
    const prefix = isIntl ? "el-chambatron-internacional" : "el-chambatron";
    const filename = `${prefix}-${new Date().toISOString().slice(0, 10)}.json`;

    utils.downloadJsonFile(filename, JSON.stringify(payload, null, 2));
    ui.showToast(`Respaldo descargado con ${offers.length} ofertas y tus estados.`);
  }
  // #endregion Import & Export Logic

  // #region Event Bindings
  function bindImportExportEvents(callbacks = {}) {
    el.openImportBtn.addEventListener("click", () => {
      const scope = store.state.activeView === "preferences" ? "local" : store.state.activeScope;
      openImportModal(scope);
    });

    el.dataFilesList.addEventListener("click", async event => {
      const btn = event.target.closest("[data-url]");
      if (!btn) return;
      el.importError.hidden = true;
      try {
        const res = await fetch(btn.dataset.url, { cache: "no-store" });
        if (!res.ok) throw new Error("No se pudo cargar el archivo seleccionado.");
        const text = await res.text();
        importRawText(text, undefined, undefined, callbacks);
      } catch (err) {
        el.importError.textContent = err.message || "Error al cargar el archivo.";
        el.importError.hidden = false;
      }
    });

    el.closeImportBtn.addEventListener("click", closeImportModal);
    el.cancelImportBtn.addEventListener("click", closeImportModal);
    el.importModal.addEventListener("click", event => {
      if (event.target === el.importModal) closeImportModal();
    });

    el.fileDrop.addEventListener("click", () => el.fileInput.click());
    el.fileInput.addEventListener("change", event => {
      readFileAndImport(event.target.files[0], undefined, undefined, callbacks);
      el.fileInput.value = "";
    });

    ["dragenter", "dragover"].forEach(eventName => {
      el.fileDrop.addEventListener(eventName, event => {
        event.preventDefault();
        event.stopPropagation();
        el.fileDrop.classList.add("is-over");
      });
    });

    ["dragleave", "drop"].forEach(eventName => {
      el.fileDrop.addEventListener(eventName, event => {
        event.preventDefault();
        event.stopPropagation();
        el.fileDrop.classList.remove("is-over");
      });
    });

    el.fileDrop.addEventListener("drop", event => {
      event.stopPropagation();
      el.globalDropOverlay.hidden = true;
      const file = event.dataTransfer?.files?.[0];
      if (file) readFileAndImport(file, undefined, undefined, callbacks);
    });

    el.submitPasteBtn.addEventListener("click", () => {
      if (!el.pasteJson.value.trim()) {
        el.importError.textContent = "Pega el contenido JSON o elige un archivo.";
        el.importError.hidden = false;
        return;
      }
      importRawText(el.pasteJson.value.trim(), undefined, undefined, callbacks);
    });

    // Drag & drop global sobre la ventana
    let dragDepth = 0;
    const hasFiles = event => [...(event.dataTransfer?.types || [])].includes("Files");

    window.addEventListener("dragenter", event => {
      if (!hasFiles(event) || el.importModal.open) return;
      event.preventDefault();
      dragDepth++;
      el.globalDropOverlay.hidden = false;
      if (el.dropOverlayHint) {
        el.dropOverlayHint.textContent =
          store.state.activeView === "preferences"
            ? "Se carga como preferencias.json."
            : `Se fusiona con ${store.state.activeScope === "international" ? "las ofertas internacionales" : "tus ofertas"} y conserva tus estados.`;
      }
    });

    window.addEventListener("dragover", event => {
      if (hasFiles(event)) event.preventDefault();
    });

    window.addEventListener("dragleave", event => {
      if (!hasFiles(event) || el.importModal.open) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) el.globalDropOverlay.hidden = true;
    });

    window.addEventListener("drop", event => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepth = 0;
      el.globalDropOverlay.hidden = true;
      if (el.importModal.open) return;

      const file = event.dataTransfer?.files?.[0];
      if (!file) return;
      if (store.state.activeView === "preferences" && typeof callbacks.onPrefsDrop === "function") {
        callbacks.onPrefsDrop(file);
        return;
      }
      readFileAndImport(file, "merge", undefined, callbacks);
    });

    el.exportBtn.addEventListener("click", exportActiveScope);
  }
  // #endregion Event Bindings

  ns.importer = Object.freeze({
    loadDataFilesList,
    openImportModal,
    closeImportModal,
    importRawText,
    readFileAndImport,
    exportActiveScope,
    bindImportExportEvents,
  });
})();
