/**
 * Gestión de la pestaña Preferencias y sincronización de ../datos_personales/preferencias.json.
 */
(() => {
  const ns = (globalThis.Chambatron = globalThis.Chambatron || {});
  const { config, ui, utils } = ns;
  const { el } = ui;

  let lastSavedPrefs = null;
  let lastSavedSource = "";

  // #region Source Checkboxes
  function renderPrefSources() {
    el.prefFuentesGroup.innerHTML = config.KNOWN_SOURCES.map(
      src =>
        `<label class="cpill"><input type="checkbox" name="fuentes" value="${utils.esc(src)}" checked /><span>${utils.esc(src)}</span></label>`
    ).join("");

    if (el.prefFuentesIntlGroup) {
      el.prefFuentesIntlGroup.innerHTML = config.INTERNATIONAL_SOURCES.map(
        src =>
          `<label class="cpill"><input type="checkbox" name="fuentes_internacionales" value="${utils.esc(src)}" checked /><span>${utils.esc(src)}</span></label>`
      ).join("");
    }
  }

  function getCheckedValues(name) {
    return [...el.prefsForm.querySelectorAll(`input[name="${name}"]:checked`)].map(
      input => input.value
    );
  }

  function setCheckedValues(name, values) {
    const selected = new Set(values || []);
    el.prefsForm.querySelectorAll(`input[name="${name}"]`).forEach(input => {
      input.checked = selected.has(input.value);
    });
  }
  // #endregion Source Checkboxes

  // #region Model Serialization
  function getDefaultPreferences() {
    return {
      version        : "1.0",
      actualizado_en : new Date().toISOString().slice(0, 10),
      perfil_base    : {
        nombre_etiqueta  : "",
        cv_referencia    : "",
        estado_academico : "Estudiante",
      },
      busqueda : {
        tipo_oportunidad             : [...config.DEFAULT_PREFS_LISTS.TIPO_OPORTUNIDAD],
        jornada                      : [...config.DEFAULT_PREFS_LISTS.JORNADA],
        modalidades                  : [...config.DEFAULT_PREFS_LISTS.MODALIDADES],
        ubicaciones_viables          : [],
        max_dias_presenciales_semana : null,
        roles_objetivo               : [],
        roles_adyacentes             : [],
        abierto_a_aprender_stack     : true,
        seniority                    : [...config.DEFAULT_PREFS_LISTS.SENIORITY],
      },
      filtros_practicos : {
        sueldo_minimo_clp     : null,
        incluir_sin_sueldo    : true,
        idiomas_aceptados     : [...config.DEFAULT_PREFS_LISTS.IDIOMAS],
        duracion_deseada      : null,
        disponibilidad_inicio : null,
      },
      alcance : {
        fuentes                 : [...config.KNOWN_SOURCES],
        fuentes_internacionales : [...config.INTERNATIONAL_SOURCES],
        cantidad_objetivo       : "4 por fuente",
        notas_agente            : null,
      },
    };
  }

  function buildPreferencesFromForm() {
    const maxDiasRaw = el.prefMaxDias.value;
    const sueldoRaw = el.prefSueldoMin.value.trim();

    return {
      version        : "1.0",
      actualizado_en : new Date().toISOString().slice(0, 10),
      perfil_base    : {
        nombre_etiqueta  : el.prefNombre.value.trim() || null,
        cv_referencia    : el.prefCvRef.value.trim() || null,
        estado_academico : el.prefEstadoAcademico.value,
      },
      busqueda : {
        tipo_oportunidad             : getCheckedValues("tipo_oportunidad"),
        jornada                      : getCheckedValues("jornada"),
        modalidades                  : getCheckedValues("modalidades"),
        ubicaciones_viables          : utils.splitCsv(el.prefUbicaciones.value),
        max_dias_presenciales_semana : maxDiasRaw === "" ? null : Number(maxDiasRaw),
        roles_objetivo               : utils.splitCsv(el.prefRoles.value),
        roles_adyacentes             : utils.splitCsv(el.prefRolesAdyacentes.value),
        abierto_a_aprender_stack     : Boolean(el.prefAbiertoAprender.checked),
        seniority                    : getCheckedValues("seniority"),
      },
      filtros_practicos : {
        sueldo_minimo_clp     : sueldoRaw ? Number(sueldoRaw) : null,
        incluir_sin_sueldo    : Boolean(el.prefIncluirSinSueldo.checked),
        idiomas_aceptados     : getCheckedValues("idiomas"),
        duracion_deseada      : el.prefDuracion.value.trim() || null,
        disponibilidad_inicio : el.prefInicio.value.trim() || null,
      },
      alcance : {
        fuentes                 : getCheckedValues("fuentes"),
        fuentes_internacionales : getCheckedValues("fuentes_internacionales"),
        cantidad_objetivo       : el.prefCantidad.value,
        notas_agente            : el.prefNotas.value.trim() || null,
      },
    };
  }

  function applyPreferencesToForm(rawPrefs) {
    const p = rawPrefs && typeof rawPrefs === "object" ? rawPrefs : getDefaultPreferences();

    el.prefNombre.value = p.perfil_base?.nombre_etiqueta || "";
    el.prefCvRef.value = p.perfil_base?.cv_referencia || "";
    el.prefEstadoAcademico.value = p.perfil_base?.estado_academico || "Estudiante";

    setCheckedValues("tipo_oportunidad", p.busqueda?.tipo_oportunidad || config.DEFAULT_PREFS_LISTS.TIPO_OPORTUNIDAD);
    setCheckedValues("jornada", p.busqueda?.jornada || config.DEFAULT_PREFS_LISTS.JORNADA);
    setCheckedValues("modalidades", p.busqueda?.modalidades || config.DEFAULT_PREFS_LISTS.MODALIDADES);
    el.prefUbicaciones.value = (p.busqueda?.ubicaciones_viables || []).join(", ");
    el.prefMaxDias.value =
      p.busqueda?.max_dias_presenciales_semana === null ||
      p.busqueda?.max_dias_presenciales_semana === undefined
        ? ""
        : String(p.busqueda.max_dias_presenciales_semana);
    el.prefRoles.value = (p.busqueda?.roles_objetivo || []).join(", ");
    el.prefRolesAdyacentes.value = (p.busqueda?.roles_adyacentes || []).join(", ");
    el.prefAbiertoAprender.checked = p.busqueda?.abierto_a_aprender_stack !== false;
    setCheckedValues("seniority", p.busqueda?.seniority || config.DEFAULT_PREFS_LISTS.SENIORITY);

    el.prefSueldoMin.value = p.filtros_practicos?.sueldo_minimo_clp ?? "";
    el.prefIncluirSinSueldo.checked = p.filtros_practicos?.incluir_sin_sueldo !== false;
    setCheckedValues("idiomas", p.filtros_practicos?.idiomas_aceptados || config.DEFAULT_PREFS_LISTS.IDIOMAS);
    el.prefDuracion.value = p.filtros_practicos?.duracion_deseada || "";
    el.prefInicio.value = p.filtros_practicos?.disponibilidad_inicio || "";

    setCheckedValues("fuentes", p.alcance?.fuentes || config.KNOWN_SOURCES);
    setCheckedValues(
      "fuentes_internacionales",
      p.alcance?.fuentes_internacionales || config.INTERNATIONAL_SOURCES
    );
    el.prefCantidad.value = p.alcance?.cantidad_objetivo || "4 por fuente";
    el.prefNotas.value = p.alcance?.notas_agente || "";

    updatePrefsPreview();
  }

  function comparablePayload(prefs) {
    const { actualizado_en: _ignored, ...rest } = prefs || {};
    return JSON.stringify(rest);
  }

  function updatePrefsPreview() {
    const current = buildPreferencesFromForm();
    el.prefsJsonPreview.innerHTML = utils.highlightJsonHtml(current);

    const isSaved =
      Boolean(lastSavedPrefs) &&
      comparablePayload(lastSavedPrefs) === comparablePayload(current);

    if (isSaved) {
      const dateStr = utils.formatDateEs(lastSavedPrefs.actualizado_en, true);
      el.prefsSavedBadge.textContent = lastSavedSource
        ? `${lastSavedSource}${dateStr ? ` · ${dateStr}` : ""}`
        : `Guardado${dateStr ? ` el ${dateStr}` : ""}`;
    } else {
      el.prefsSavedBadge.textContent = lastSavedPrefs ? "Cambios sin guardar" : "Sin guardar";
    }
    el.prefsSavedBadge.classList.toggle("is-saved", isSaved);
  }
  // #endregion Model Serialization

  // #region Persistence & Events
  async function loadSavedPreferences() {
    renderPrefSources();
    applyPreferencesToForm(getDefaultPreferences());

    // 1. Leer preferencias.json desde ../datos_personales/ vía server.py.
    if (utils.isHttpRuntime()) {
      try {
        const res = await fetch("/api/preferencias", { cache: "no-store" });
        if (res.ok) {
          const payload = await res.json();
          if (payload && payload.preferencias) {
            lastSavedPrefs = payload.preferencias;
            lastSavedSource = "Guardado afuera";
            localStorage.setItem(
              config.STORAGE.PREFS,
              JSON.stringify(payload.preferencias, null, 2)
            );
            applyPreferencesToForm(payload.preferencias);
            return;
          }
        }
      } catch (_) {}
    }

    // 2. Respaldo en localStorage si se abrió sin server.py.
    try {
      const saved = localStorage.getItem(config.STORAGE.PREFS);
      if (saved) {
        const parsed = JSON.parse(saved);
        lastSavedPrefs = parsed;
        lastSavedSource = "Guardado local";
        applyPreferencesToForm(parsed);
      }
    } catch (_) {}
  }

  async function savePreferences() {
    const payload = buildPreferencesFromForm();
    const jsonText = JSON.stringify(payload, null, 2);
    localStorage.setItem(config.STORAGE.PREFS, jsonText);

    if (utils.isHttpRuntime()) {
      try {
        const res = await fetch("/api/preferencias", {
          method  : "POST",
          headers : { "Content-Type": "application/json" },
          body    : jsonText,
        });
        if (res.ok) {
          lastSavedPrefs = payload;
          lastSavedSource = "Guardado afuera";
          updatePrefsPreview();
          ui.showToast("Guardado en ../datos_personales/preferencias.json (fuera del repositorio).");
          return;
        }
      } catch (_) {}
    }

    // Respaldo cuando se abre directamente por file:// sin server.py.
    lastSavedPrefs = payload;
    lastSavedSource = "Descargado";
    updatePrefsPreview();
    utils.downloadJsonFile("preferencias.json", jsonText);
    ui.showToast("preferencias.json guardado y descargado.");
  }

  function loadPrefsFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || ""));
        if (!parsed || typeof parsed !== "object" || !(parsed.busqueda || parsed.perfil_base)) {
          throw new Error("Formato inválido");
        }
        applyPreferencesToForm(parsed);
        localStorage.setItem(config.STORAGE.PREFS, JSON.stringify(parsed, null, 2));
        ui.showToast(`Preferencias cargadas desde ${file.name}.`);
      } catch (_) {
        ui.showToast("El archivo seleccionado no parece un preferencias.json válido.");
      }
    };
    reader.readAsText(file, "utf-8");
  }

  function bindPreferencesEvents() {
    el.prefsForm.addEventListener("input", updatePrefsPreview);
    el.prefsForm.addEventListener("change", updatePrefsPreview);
    el.savePrefsBtn.addEventListener("click", savePreferences);

    el.copyPrefsBtn.addEventListener("click", async () => {
      const jsonText = JSON.stringify(buildPreferencesFromForm(), null, 2);
      const copied = await utils.copyToClipboard(jsonText);
      ui.showToast(
        copied
          ? "preferencias.json copiado al portapapeles."
          : "No se pudo copiar automáticamente."
      );
    });

    el.loadPrefsBtn.addEventListener("click", () => el.loadPrefsInput.click());
    el.loadPrefsInput.addEventListener("change", event => {
      loadPrefsFile(event.target.files?.[0]);
      el.loadPrefsInput.value = "";
    });

    el.clearPrefsBtn.addEventListener("click", () => {
      applyPreferencesToForm(getDefaultPreferences());
      ui.showToast("Formulario restablecido. Guárdalo para conservarlo.");
    });
  }
  // #endregion Persistence & Events

  ns.preferences = Object.freeze({
    getDefaultPreferences,
    buildPreferencesFromForm,
    applyPreferencesToForm,
    updatePrefsPreview,
    loadSavedPreferences,
    loadPrefsFile,
    savePreferences,
    bindPreferencesEvents,
  });
})();
