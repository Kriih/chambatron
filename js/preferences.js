/**
 * Gestión de la pestaña Preferencias y sincronización de preferencias.json.
 */
(() => {
  const ns = (globalThis.Chambatron = globalThis.Chambatron || {});
  const { config, ui, utils } = ns;
  const { el } = ui;

  // #region Form Helpers
  function getCheckedValues(name) {
    return [...el.prefsForm.querySelectorAll(`input[name="${name}"]:checked`)].map(
      input => input.value
    );
  }

  function setCheckedValues(name, values) {
    const selected = new Set(Array.isArray(values) ? values : []);
    el.prefsForm.querySelectorAll(`input[name="${name}"]`).forEach(input => {
      input.checked = selected.has(input.value);
    });
  }

  function renderSourceCheckboxes(sources, inputName) {
    return sources
      .map(
        src => `
          <label class="check-pill">
            <input type="checkbox" name="${utils.esc(inputName)}" value="${utils.esc(src)}" checked />
            <span>${utils.esc(src)}</span>
          </label>`
      )
      .join("");
  }

  function renderPrefSources() {
    el.prefFuentesGroup.innerHTML = renderSourceCheckboxes(config.KNOWN_SOURCES, "fuentes");
    if (el.prefFuentesIntlGroup) {
      el.prefFuentesIntlGroup.innerHTML = renderSourceCheckboxes(
        config.INTERNATIONAL_SOURCES,
        "fuentes_internacionales"
      );
    }
  }
  // #endregion Form Helpers

  // #region Model Serialization
  function getDefaultPreferences() {
    const lists = config.DEFAULT_PREFS_LISTS;
    return {
      version        : "1.0",
      actualizado_en : new Date().toISOString().slice(0, 10),
      perfil_base    : {
        nombre_etiqueta  : "",
        cv_referencia    : "",
        estado_academico : "Estudiante",
      },
      busqueda : {
        tipo_oportunidad             : [...lists.TIPO_OPORTUNIDAD],
        jornada                      : [...lists.JORNADA],
        modalidades                  : [...lists.MODALIDADES],
        ubicaciones_viables          : [],
        max_dias_presenciales_semana : null,
        roles_objetivo               : [],
        roles_adyacentes             : [],
        abierto_a_aprender_stack     : true,
        seniority                    : [...lists.SENIORITY],
      },
      filtros_practicos : {
        sueldo_minimo_clp     : null,
        incluir_sin_sueldo    : true,
        idiomas_aceptados     : [...lists.IDIOMAS],
        duracion_deseada      : null,
        disponibilidad_inicio : null,
      },
      alcance : {
        fuentes                 : [...config.KNOWN_SOURCES],
        fuentes_internacionales : [...config.INTERNATIONAL_SOURCES],
        cantidad_objetivo       : "4 por fuente",
        notas_agente            : "",
      },
    };
  }

  function buildPreferencesFromForm() {
    const sueldoRaw = el.prefSueldoMin.value.trim();
    const maxDiasRaw = el.prefMaxDias.value;

    return {
      version        : "1.0",
      actualizado_en : new Date().toISOString().slice(0, 10),
      perfil_base    : {
        nombre_etiqueta  : el.prefNombre.value.trim() || null,
        cv_referencia    : el.prefCvRef.value.trim() || null,
        estado_academico : el.prefEstadoAcademico.value || "Indistinto",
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

  function applyPreferencesToForm(prefs) {
    const p = prefs || getDefaultPreferences();
    const lists = config.DEFAULT_PREFS_LISTS;
    const maxDias = p.busqueda?.max_dias_presenciales_semana;

    el.prefNombre.value = p.perfil_base?.nombre_etiqueta || "";
    el.prefCvRef.value = p.perfil_base?.cv_referencia || "";
    el.prefEstadoAcademico.value = p.perfil_base?.estado_academico || "Estudiante";

    setCheckedValues("tipo_oportunidad", p.busqueda?.tipo_oportunidad ?? lists.TIPO_OPORTUNIDAD);
    setCheckedValues("jornada", p.busqueda?.jornada ?? lists.JORNADA);
    setCheckedValues("modalidades", p.busqueda?.modalidades ?? lists.MODALIDADES);
    el.prefUbicaciones.value = (p.busqueda?.ubicaciones_viables || []).join(", ");
    el.prefMaxDias.value = maxDias === null || maxDias === undefined ? "" : String(maxDias);
    el.prefRoles.value = (p.busqueda?.roles_objetivo || []).join(", ");
    el.prefRolesAdyacentes.value = (p.busqueda?.roles_adyacentes || []).join(", ");
    el.prefAbiertoAprender.checked = p.busqueda?.abierto_a_aprender_stack !== false;
    setCheckedValues("seniority", p.busqueda?.seniority ?? lists.SENIORITY);

    el.prefSueldoMin.value = p.filtros_practicos?.sueldo_minimo_clp ?? "";
    el.prefIncluirSinSueldo.checked = p.filtros_practicos?.incluir_sin_sueldo !== false;
    setCheckedValues("idiomas", p.filtros_practicos?.idiomas_aceptados ?? lists.IDIOMAS);
    el.prefDuracion.value = p.filtros_practicos?.duracion_deseada || "";
    el.prefInicio.value = p.filtros_practicos?.disponibilidad_inicio || "";

    setCheckedValues("fuentes", p.alcance?.fuentes ?? config.KNOWN_SOURCES);
    setCheckedValues(
      "fuentes_internacionales",
      p.alcance?.fuentes_internacionales ?? config.INTERNATIONAL_SOURCES
    );
    el.prefCantidad.value = p.alcance?.cantidad_objetivo || "4 por fuente";
    el.prefNotas.value = p.alcance?.notas_agente || "";

    updatePrefsPreview();
  }

  function updatePrefsPreview() {
    el.prefsJsonPreview.textContent = JSON.stringify(buildPreferencesFromForm(), null, 2);
  }
  // #endregion Model Serialization

  // #region Persistence & Events
  async function loadSavedPreferences() {
    renderPrefSources();
    applyPreferencesToForm(getDefaultPreferences());

    // 1. Leer preferencias.json directamente desde la carpeta vía server.py.
    if (utils.isHttpRuntime()) {
      try {
        const res = await fetch("/api/preferencias", { cache: "no-store" });
        if (res.ok) {
          const payload = await res.json();
          if (payload && payload.preferencias) {
            applyPreferencesToForm(payload.preferencias);
            localStorage.setItem(
              config.STORAGE.PREFS,
              JSON.stringify(payload.preferencias, null, 2)
            );
            el.prefsSavedBadge.textContent = "En carpeta";
            el.prefsSavedBadge.hidden = false;
            return;
          }
        }
      } catch (_) {}
    }

    // 2. Respaldo en localStorage si se abrió sin server.py.
    try {
      const saved = localStorage.getItem(config.STORAGE.PREFS);
      if (saved) {
        applyPreferencesToForm(JSON.parse(saved));
        el.prefsSavedBadge.textContent = "Local";
        el.prefsSavedBadge.hidden = false;
      }
    } catch (_) {}
  }

  async function savePreferences() {
    const jsonText = JSON.stringify(buildPreferencesFromForm(), null, 2);
    localStorage.setItem(config.STORAGE.PREFS, jsonText);
    el.prefsJsonPreview.textContent = jsonText;

    if (utils.isHttpRuntime()) {
      try {
        const res = await fetch("/api/preferencias", {
          method  : "POST",
          headers : { "Content-Type": "application/json" },
          body    : jsonText,
        });
        if (res.ok) {
          el.prefsSavedBadge.textContent = "Guardado afuera";
          el.prefsSavedBadge.hidden = false;
          ui.showToast("Guardado en ../datos_personales/preferencias.json (fuera del repositorio).");
          return;
        }
      } catch (_) {}
    }

    // Respaldo cuando se abre directamente por file:// sin server.py.
    utils.downloadJsonFile("preferencias.json", jsonText);
    el.prefsSavedBadge.textContent = "Descargado";
    el.prefsSavedBadge.hidden = false;
    ui.showToast("Servidor local no detectado: se descargó preferencias.json.");
  }

  function bindPreferencesEvents() {
    const markDirty = () => {
      el.prefsSavedBadge.hidden = true;
      updatePrefsPreview();
    };

    el.prefsForm.addEventListener("input", markDirty);
    el.prefsForm.addEventListener("change", markDirty);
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
      const file = event.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || ""));
          applyPreferencesToForm(parsed);
          localStorage.setItem(config.STORAGE.PREFS, JSON.stringify(parsed, null, 2));
          el.prefsSavedBadge.hidden = false;
          ui.showToast("preferencias.json cargado en el formulario.");
        } catch (_) {
          ui.showToast("El archivo seleccionado no es un preferencias.json válido.");
        }
      };
      reader.readAsText(file, "utf-8");
      el.loadPrefsInput.value = "";
    });

    el.clearPrefsBtn.addEventListener("click", () => {
      localStorage.removeItem(config.STORAGE.PREFS);
      el.prefsSavedBadge.hidden = true;
      applyPreferencesToForm(getDefaultPreferences());
      ui.showToast("Formulario restablecido.");
    });
  }
  // #endregion Persistence & Events

  ns.preferences = Object.freeze({
    renderPrefSources,
    getDefaultPreferences,
    buildPreferencesFromForm,
    applyPreferencesToForm,
    updatePrefsPreview,
    loadSavedPreferences,
    bindPreferencesEvents,
  });
})();
