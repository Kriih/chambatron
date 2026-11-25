/**
 * Modal de importación JSON, carga desde data/, drag & drop global y exportación.
 */
(() => {
  const ns = (globalThis.Chambatron = globalThis.Chambatron || {});
  const { offers: offerDomain, store, ui, utils } = ns;
  const { el } = ui;

  // #region Data Folder Listing & Modal Controls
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
          return `<button type="button" class="data-file-btn" data-url="${utils.esc(file.url)}">${utils.esc(prefix + file.name)}</button>`;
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
    el.importModalBackdrop.hidden = false;
    loadDataFilesList();
  }

  function closeImportModal() {
    el.importModalBackdrop.hidden = true;
  }
  // #endregion Data Folder Listing & Modal Controls

  // #region Import & Export Logic
  function importRawText(rawText, forceMode, forceScope, callbacks = {}) {
    el.importError.hidden = true;
    try {
      const incoming = offerDomain.parseJsonOffers(rawText);
      const mode =
        forceMode ||
        document.querySelector('input[name="importMode"]:checked')?.value ||
        "merge";
      const modalScope = document.querySelector('input[name="importScope"]:checked')?.value;
      const targetScope =
        forceScope ||
        modalScope ||
        offerDomain.detectScopeFromRawJson(rawText) ||
        store.state.activeScope;
      const scopeLabel = targetScope === "international" ? "internacionales" : "nacionales";
      const currentList = store.getOffers(targetScope);

      if (mode === "replace") {
        store.setOffers(incoming, targetScope);
        ui.showToast(`Lista de ofertas ${scopeLabel} reemplazada (${incoming.length}).`);
      } else {
        const map = new Map(currentList.map(offer => [offer.id, offer]));
        let added = 0;
        incoming.forEach(item => {
          if (!map.has(item.id)) added++;
          map.set(item.id, item);
        });
        const merged = [...map.values()];
        store.setOffers(merged, targetScope);
        ui.showToast(`Se agregaron ${added} ofertas ${scopeLabel} nuevas (total: ${merged.length}).`);
      }

      store.persist();
      closeImportModal();
      if (typeof callbacks.onImported === "function") {
        callbacks.onImported(targetScope);
      }
    } catch (err) {
      el.importError.textContent = err.message || "JSON inválido.";
      el.importError.hidden = false;
      el.importModalBackdrop.hidden = false;
    }
  }

  function readFileAndImport(file, forceMode, forceScope, callbacks = {}) {
    if (!file) return;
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
    const prefix = isIntl ? "el-chambatron-internacional-backup" : "el-chambatron-backup";
    const filename = `${prefix}-${new Date().toISOString().slice(0, 10)}.json`;

    utils.downloadJsonFile(filename, JSON.stringify(payload, null, 2));
    ui.showToast(isIntl ? "Backup JSON internacional descargado." : "Backup JSON descargado.");
  }
  // #endregion Import & Export Logic

  // #region Event Bindings
  function bindImportExportEvents(callbacks = {}) {
    el.openImportBtn.addEventListener("click", () => openImportModal(store.state.activeScope));
    el.intlImportBtn?.addEventListener("click", () => openImportModal("international"));

    el.dataFilesList.addEventListener("click", async event => {
      const btn = event.target.closest("[data-url]");
      if (!btn) return;
      el.importError.hidden = true;
      try {
        const res = await fetch(btn.dataset.url, { cache: "no-store" });
        if (!res.ok) throw new Error("No se pudo cargar el archivo desde data/.");
        const text = await res.text();
        importRawText(text, undefined, undefined, callbacks);
      } catch (err) {
        el.importError.textContent = err.message || "Error al cargar el archivo.";
        el.importError.hidden = false;
      }
    });

    el.closeImportBtn.addEventListener("click", closeImportModal);
    el.cancelImportBtn.addEventListener("click", closeImportModal);
    el.importModalBackdrop.addEventListener("click", event => {
      if (event.target === el.importModalBackdrop) closeImportModal();
    });

    el.fileDrop.addEventListener("click", () => el.fileInput.click());
    el.fileInput.addEventListener("change", event => {
      readFileAndImport(event.target.files[0], undefined, undefined, callbacks);
      el.fileInput.value = "";
    });

    ["dragenter", "dragover"].forEach(eventName => {
      el.fileDrop.addEventListener(eventName, event => {
        event.preventDefault();
        el.fileDrop.classList.add("dragover");
      });
    });

    ["dragleave", "drop"].forEach(eventName => {
      el.fileDrop.addEventListener(eventName, event => {
        event.preventDefault();
        el.fileDrop.classList.remove("dragover");
      });
    });

    el.fileDrop.addEventListener("drop", event => {
      event.stopPropagation();
      const file = event.dataTransfer?.files?.[0];
      if (file) readFileAndImport(file, undefined, undefined, callbacks);
    });

    el.submitPasteBtn.addEventListener("click", () => {
      if (!el.pasteJson.value.trim()) {
        el.importError.textContent = "Pega un JSON antes de importar.";
        el.importError.hidden = false;
        return;
      }
      importRawText(el.pasteJson.value.trim(), undefined, undefined, callbacks);
    });

    // Drag & drop global sobre la ventana
    let dragDepth = 0;
    window.addEventListener("dragenter", event => {
      if (event.dataTransfer?.types?.includes("Files")) {
        dragDepth++;
        el.globalDropOverlay.hidden = false;
      }
    });
    window.addEventListener("dragover", event => {
      if (event.dataTransfer?.types?.includes("Files")) event.preventDefault();
    });
    window.addEventListener("dragleave", () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) el.globalDropOverlay.hidden = true;
    });
    window.addEventListener("drop", event => {
      event.preventDefault();
      dragDepth = 0;
      el.globalDropOverlay.hidden = true;
      const file = event.dataTransfer?.files?.[0];
      if (file && file.name.endsWith(".json")) {
        readFileAndImport(file, "merge", undefined, callbacks);
      }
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
