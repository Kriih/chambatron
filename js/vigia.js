/**
 * Gestión de la pestaña Vigía de correo (Gmail solo lectura + Gemini API + Discord Webhook).
 * Se comunica con los endpoints locales /api/vigia* expuestos por server.py.
 */
(() => {
  const ns = (globalThis.Chambatron = globalThis.Chambatron || {});
  const { ui, utils } = ns;

  // #region DOM Cache
  const dom = {
    tabBadge          : document.getElementById("vigiaTabBadge"),
    offlineNotice     : document.getElementById("vigiaOfflineNotice"),
    form              : document.getElementById("vigiaForm"),
    enabled           : document.getElementById("vigiaEnabled"),
    interval          : document.getElementById("vigiaInterval"),
    lookback          : document.getElementById("vigiaLookback"),
    maxEmails         : document.getElementById("vigiaMaxEmails"),
    quietEnabled      : document.getElementById("vigiaQuietEnabled"),
    quietStart        : document.getElementById("vigiaQuietStart"),
    quietEnd          : document.getElementById("vigiaQuietEnd"),
    googleConnected   : document.getElementById("vigiaGoogleConnected"),
    googleUserLabel   : document.getElementById("vigiaGoogleUserLabel"),
    disconnectBtn     : document.getElementById("vigiaDisconnectEmailBtn"),
    googleCta         : document.getElementById("vigiaGoogleCta"),
    connectGoogleBtn  : document.getElementById("vigiaConnectGoogleBtn"),
    connectGoogleLbl  : document.getElementById("vigiaConnectGoogleLabel"),
    wizard            : document.getElementById("vigiaGmailWizard"),
    wizardBar         : document.getElementById("vigiaWizardBar"),
    wizardStepLabel   : document.getElementById("vigiaWizardStepLabel"),
    wizardTitle       : document.getElementById("vigiaWizardTitle"),
    wizardEmail       : document.getElementById("vigiaWizardEmail"),
    wizardPass        : document.getElementById("vigiaWizardPass"),
    wizardSubmitBtn   : document.getElementById("vigiaWizardSubmitBtn"),
    wizardError       : document.getElementById("vigiaWizardError"),
    wizardTrouble     : document.getElementById("vigiaWizardTrouble"),
    wizardPrevBtn     : document.getElementById("vigiaWizardPrevBtn"),
    wizardNextBtn     : document.getElementById("vigiaWizardNextBtn"),
    wizardCancelBtn   : document.getElementById("vigiaWizardCancelBtn"),
    geminiModel       : document.getElementById("vigiaGeminiModel"),
    geminiKey         : document.getElementById("vigiaGeminiKey"),
    geminiSecretState : document.getElementById("vigiaGeminiSecretState"),
    extraKeywords     : document.getElementById("vigiaExtraKeywords"),
    instructions      : document.getElementById("vigiaInstructions"),
    ignoreBulk        : document.getElementById("vigiaIgnoreBulk"),
    strictPrefilter   : document.getElementById("vigiaStrictPrefilter"),
    notifyRejections  : document.getElementById("vigiaNotifyRejections"),
    discordWebhook    : document.getElementById("vigiaDiscordWebhook"),
    discordMention    : document.getElementById("vigiaDiscordMention"),
    discordState      : document.getElementById("vigiaDiscordSecretState"),
    testImapBtn       : document.getElementById("vigiaTestImapBtn"),
    testImapMsg       : document.getElementById("vigiaTestImapMsg"),
    testGeminiBtn     : document.getElementById("vigiaTestGeminiBtn"),
    testGeminiMsg     : document.getElementById("vigiaTestGeminiMsg"),
    testDiscordBtn    : document.getElementById("vigiaTestDiscordBtn"),
    testDiscordMsg    : document.getElementById("vigiaTestDiscordMsg"),
    statusBadge       : document.getElementById("vigiaStatusBadge"),
    lastRun           : document.getElementById("vigiaLastRun"),
    errorBox          : document.getElementById("vigiaErrorBox"),
    systemdBadge      : document.getElementById("vigiaSystemdBadge"),
    intervalMirror    : document.getElementById("vigiaIntervalMirror"),
    systemdBtn        : document.getElementById("vigiaSystemdBtn"),
    copyCronBtn       : document.getElementById("vigiaCopyCronBtn"),
    reevaluateBtn     : document.getElementById("vigiaReevaluateBtn"),
    clearAlertsBtn    : document.getElementById("vigiaClearAlertsBtn"),
    alertsList        : document.getElementById("vigiaAlertsList"),
    decisionsCount    : document.getElementById("vigiaDecisionsCount"),
    decisionsList     : document.getElementById("vigiaDecisionsList"),
    saveBtn           : document.getElementById("vigiaSaveBtn"),
    runNowBtn         : document.getElementById("vigiaRunNowBtn"),
  };
  // #endregion DOM Cache

  let serverAvailable = false;
  let lastSnapshot    = null;
  let wizardStep      = 0;

  const GMAIL_APP_PASS_RE = /^\s*(?:[a-zA-Z]\s*){16}$/;
  const WIZARD_TITLES = {
    1 : "Activa la verificación en dos pasos",
    2 : "Abre las contraseñas de aplicación",
    3 : "Crea una contraseña para El Chambatron",
    4 : "Pega tu correo y la contraseña aquí",
  };

  // #region Helpers
  function formatDateTime(iso) {
    if (!iso) return "";
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return iso;
    return parsed.toLocaleString("es-CL", {
      day    : "2-digit",
      month  : "short",
      hour   : "2-digit",
      minute : "2-digit",
    });
  }

  function setSecretBadge(node, saved) {
    if (!node) return;
    node.textContent = saved ? "Guardada" : "No guardada";
    node.classList.toggle("is-saved", Boolean(saved));
  }

  function setTestFeedback(node, text, isOk) {
    if (!node) return;
    node.textContent = text || "";
    node.classList.toggle("is-ok", Boolean(text) && Boolean(isOk));
    node.classList.toggle("is-err", Boolean(text) && !isOk);
  }

  function readFormPayload() {
    const savedCfg = lastSnapshot?.config || {};
    const configPayload = {
      enabled             : Boolean(dom.enabled.checked),
      interval_minutes    : Number(dom.interval.value) || 15,
      lookback_hours      : Number(dom.lookback.value) || 48,
      max_emails_per_run  : Number(dom.maxEmails.value) || 15,
      quiet_hours_enabled : Boolean(dom.quietEnabled.checked),
      quiet_start         : dom.quietStart.value || "23:00",
      quiet_end           : dom.quietEnd.value || "08:00",
      imap_host           : savedCfg.imap_host || "imap.gmail.com",
      imap_port           : savedCfg.imap_port || 993,
      imap_folder         : savedCfg.imap_folder || "INBOX",
      imap_user           : savedCfg.imap_user || "",
      gemini_model        : dom.geminiModel.value || "gemini-4-hydrogen",
      extra_keywords      : utils.splitCsv(dom.extraKeywords.value),
      custom_instructions : dom.instructions.value.trim(),
      ignore_bulk         : Boolean(dom.ignoreBulk.checked),
      strict_prefilter    : Boolean(dom.strictPrefilter.checked),
      notify_rejections   : Boolean(dom.notifyRejections.checked),
      discord_mention     : dom.discordMention.value.trim(),
    };

    const secretsPayload = {};
    if (dom.geminiKey.value.trim()) {
      secretsPayload.gemini_api_key = dom.geminiKey.value.trim();
    }
    if (dom.discordWebhook.value.trim()) {
      secretsPayload.discord_webhook_url = dom.discordWebhook.value.trim();
    }

    return {
      config  : configPayload,
      secrets : secretsPayload,
    };
  }

  function setControlsDisabled(disabled) {
    [
      dom.saveBtn,
      dom.runNowBtn,
      dom.testImapBtn,
      dom.testGeminiBtn,
      dom.testDiscordBtn,
      dom.systemdBtn,
      dom.copyCronBtn,
      dom.reevaluateBtn,
      dom.clearAlertsBtn,
      dom.connectGoogleBtn,
      dom.disconnectBtn,
      dom.wizardSubmitBtn,
    ].forEach(btn => {
      if (btn) btn.disabled = disabled;
    });
  }

  function setWizardStep(step) {
    wizardStep = Math.max(0, Math.min(4, step));
    if (!dom.wizard || !dom.googleCta) return;

    const isOpen = wizardStep > 0;
    dom.wizard.hidden = !isOpen;
    dom.googleCta.hidden = isOpen;

    if (!isOpen) {
      if (dom.wizardPass) dom.wizardPass.value = "";
      setTestFeedback(dom.wizardError, "", true);
      if (dom.wizardTrouble) dom.wizardTrouble.hidden = true;
      return;
    }

    if (dom.wizardStepLabel) {
      dom.wizardStepLabel.textContent = `Paso ${wizardStep} de 4`;
    }
    if (dom.wizardTitle) {
      dom.wizardTitle.textContent = WIZARD_TITLES[wizardStep] || "";
      dom.wizardTitle.focus({ preventScroll: true });
    }

    dom.wizard.querySelectorAll("[data-step-bar]").forEach(item => {
      const n = Number(item.dataset.stepBar);
      item.classList.toggle("is-done", n <= wizardStep);
      item.setAttribute("aria-current", n === wizardStep ? "step" : "false");
    });

    dom.wizard.querySelectorAll("[data-step-pane]").forEach(pane => {
      pane.hidden = Number(pane.dataset.stepPane) !== wizardStep;
    });

    if (dom.wizardPrevBtn) dom.wizardPrevBtn.hidden = wizardStep <= 1;
    if (dom.wizardNextBtn) dom.wizardNextBtn.hidden = wizardStep >= 4;

    if (wizardStep === 4 && dom.wizardEmail && !dom.wizardEmail.value && lastSnapshot?.config?.imap_user) {
      dom.wizardEmail.value = lastSnapshot.config.imap_user;
    }
  }
  // #endregion Helpers

  // #region Render Snapshot
  function renderAlerts(alerts) {
    const list = Array.isArray(alerts) ? alerts : [];
    if (dom.tabBadge) {
      dom.tabBadge.textContent = list.length ? String(list.length) : "";
    }
    if (!dom.alertsList) return;

    if (!list.length) {
      dom.alertsList.innerHTML =
        '<p class="vigia-empty">Aún no hay correos relevantes detectados.</p>';
      return;
    }

    dom.alertsList.innerHTML = list
      .map(item => {
        const urgency = String(item.urgencia || "media").toLowerCase();
        const badgeCls =
          urgency === "alta"
            ? "vigia-urg--high"
            : urgency === "baja"
              ? "vigia-urg--low"
              : "vigia-urg--mid";
        const cat = String(item.categoria || "relevante").replace(/_/g, " ");
        const company = item.empresa || item.sender_name || item.sender || "Remitente";
        const waStatus = item.notified
          ? '<span class="vigia-wa is-sent">Discord enviado</span>'
          : item.notify_error
            ? `<span class="vigia-wa is-err" title="${utils.esc(item.notify_error)}">Error Discord</span>`
            : '<span class="vigia-wa">Solo registro</span>';

        return `
          <article class="vigia-alert">
            <div class="vigia-alert__top">
              <span class="vigia-urg ${badgeCls}">${utils.esc(urgency)}</span>
              <span class="vigia-cat">${utils.esc(cat)}</span>
              <span class="vigia-time">${utils.esc(formatDateTime(item.detected_at || item.received_at))}</span>
            </div>
            <h3 class="vigia-alert__title">${utils.esc(company)} — ${utils.esc(item.subject || "(Sin asunto)")}</h3>
            <p class="vigia-alert__summary">${utils.esc(item.resumen || "")}</p>
            ${
              item.accion_sugerida
                ? `<p class="vigia-alert__action"><strong>Acción:</strong> ${utils.esc(item.accion_sugerida)}</p>`
                : ""
            }
            <div class="vigia-alert__foot">
              <span>${utils.esc(item.sender || "")}</span>
              ${waStatus}
            </div>
          </article>
        `;
      })
      .join("");
  }

  function applySnapshot(snapshot, { populateForm = true } = {}) {
    if (!snapshot || typeof snapshot !== "object") return;
    lastSnapshot = snapshot;
    const cfg = snapshot.config || {};
    const secrets = snapshot.secrets || {};
    const st = snapshot.state || {};
    const sys = snapshot.systemd || {};

    if (populateForm) {
      dom.enabled.checked          = Boolean(cfg.enabled);
      dom.interval.value           = String(cfg.interval_minutes ?? 15);
      dom.lookback.value           = String(cfg.lookback_hours ?? 48);
      dom.maxEmails.value          = String(cfg.max_emails_per_run ?? 15);
      dom.quietEnabled.checked     = Boolean(cfg.quiet_hours_enabled);
      dom.quietStart.value         = cfg.quiet_start || "23:00";
      dom.quietEnd.value           = cfg.quiet_end || "08:00";
      dom.geminiModel.value        = cfg.gemini_model || "gemini-4-hydrogen";
      dom.extraKeywords.value      = Array.isArray(cfg.extra_keywords)
        ? cfg.extra_keywords.join(", ")
        : "";
      dom.instructions.value       = cfg.custom_instructions || "";
      dom.ignoreBulk.checked       = Boolean(cfg.ignore_bulk);
      dom.strictPrefilter.checked  = Boolean(cfg.strict_prefilter);
      dom.notifyRejections.checked = cfg.notify_rejections !== false;
      dom.discordMention.value     = cfg.discord_mention || "";
    }

    setSecretBadge(dom.geminiSecretState, secrets.has_gemini_api_key);
    setSecretBadge(dom.discordState, secrets.has_discord_webhook);

    const emailConnected = Boolean(snapshot.email_connected);
    if (dom.googleConnected && dom.googleUserLabel && dom.connectGoogleLbl) {
      dom.googleConnected.hidden = !emailConnected;
      if (emailConnected) {
        dom.googleUserLabel.textContent = `Conectado como ${snapshot.masked_imap_user || cfg.imap_user}`;
        dom.connectGoogleLbl.textContent = "Conectar otra cuenta de Google";
      } else {
        dom.connectGoogleLbl.textContent = "Iniciar / conectar con Google";
      }
    }

    dom.geminiKey.placeholder = secrets.has_gemini_api_key
      ? "Guardada (deja vacío para mantener)"
      : "AIza...";
    dom.discordWebhook.placeholder = secrets.has_discord_webhook
      ? "Guardada (deja vacío para mantener)"
      : "https://discord.com/api/webhooks/...";

    const intervalMins = cfg.interval_minutes ?? 15;
    if (dom.intervalMirror) {
      dom.intervalMirror.textContent = String(intervalMins);
    }

    const isError = st.last_status === "error" || st.last_status === "missing_config";
    if (dom.statusBadge) {
      dom.statusBadge.textContent = isError
        ? "Con avisos"
        : cfg.enabled
          ? `Activo · cada ${intervalMins} min`
          : "Pausado";
      dom.statusBadge.classList.toggle("is-saved", Boolean(cfg.enabled) && !isError);
    }

    if (dom.lastRun) {
      if (st.last_run_at) {
        const s = st.last_summary || {};
        dom.lastRun.textContent =
          `Última revisión: ${formatDateTime(st.last_run_at)} · ` +
          `${s.unseen ?? 0} nuevos, ${s.classified ?? 0} evaluados con Gemini, ${s.notified ?? 0} avisos Discord.`;
      } else {
        dom.lastRun.textContent = "Sin corridas registradas aún.";
      }
    }

    if (dom.errorBox) {
      if (st.last_error) {
        dom.errorBox.textContent = st.last_error;
        dom.errorBox.hidden = false;
      } else {
        dom.errorBox.textContent = "";
        dom.errorBox.hidden = true;
      }
    }

    if (dom.systemdBadge && dom.systemdBtn) {
      if (sys.active) {
        dom.systemdBadge.textContent = "Activo";
        dom.systemdBadge.classList.add("is-active");
        dom.systemdBtn.textContent = "Desinstalar servicio";
      } else if (sys.installed) {
        dom.systemdBadge.textContent = "Instalado (inactivo)";
        dom.systemdBadge.classList.remove("is-active");
        dom.systemdBtn.textContent = "Desinstalar servicio";
      } else {
        dom.systemdBadge.textContent = "No instalado";
        dom.systemdBadge.classList.remove("is-active");
        dom.systemdBtn.textContent = `Instalar servicio ${intervalMins} min`;
      }
    }

    renderAlerts(st.recent_alerts);
    renderDecisions(st.recent_decisions);
  }

  function renderDecisions(decisions) {
    const list = Array.isArray(decisions) ? decisions : [];
    if (dom.decisionsCount) {
      dom.decisionsCount.textContent = String(list.length);
    }
    if (!dom.decisionsList) return;
    if (!list.length) {
      dom.decisionsList.innerHTML =
        '<p class="vigia-empty">Aún no hay decisiones registradas.</p>';
      return;
    }

    const labels = {
      notified         : "Enviado",
      quiet_suppressed : "Silenciado",
      irrelevant       : "No relevante",
      prefiltered      : "Pre-filtrado",
      error            : "Error",
    };

    dom.decisionsList.innerHTML = list
      .map(item => {
        const outcome = String(item.outcome || "irrelevant");
        const label = labels[outcome] || outcome;
        return `
          <div class="vigia-dec">
            <div class="vigia-dec__head">
              <span class="vigia-dec__tag vigia-dec__tag--${utils.esc(outcome)}">${utils.esc(label)}</span>
              <span class="vigia-dec__sub">${utils.esc(item.subject || "(Sin asunto)")}</span>
            </div>
            <p class="vigia-dec__reason">${utils.esc(item.sender || "")} · ${utils.esc(item.reason || "")}</p>
          </div>
        `;
      })
      .join("");
  }
  // #endregion Render Snapshot

  // #region API Actions
  async function loadVigia() {
    if (window.location.protocol === "file:") {
      serverAvailable = false;
      if (dom.offlineNotice) dom.offlineNotice.hidden = false;
      setControlsDisabled(true);
      return;
    }
    try {
      const resp = await fetch("/api/vigia", { cache: "no-store" });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      serverAvailable = true;
      if (dom.offlineNotice) dom.offlineNotice.hidden = true;
      setControlsDisabled(false);
      applySnapshot(data, { populateForm: true });
    } catch (_) {
      serverAvailable = false;
      if (dom.offlineNotice) dom.offlineNotice.hidden = false;
      setControlsDisabled(true);
    }
  }

  async function saveConfig() {
    if (!serverAvailable) return;
    dom.saveBtn.disabled = true;
    try {
      const payload = readFormPayload();
      const resp = await fetch("/api/vigia/config", {
        method  : "POST",
        headers : { "Content-Type": "application/json" },
        body    : JSON.stringify(payload),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || "No se pudo guardar la configuración.");
      }
      dom.geminiKey.value = "";
      dom.discordWebhook.value = "";
      applySnapshot(data, { populateForm: true });
      ui.showToast(data.message || "Configuración del Vigía guardada.");
    } catch (err) {
      ui.showToast(`Error: ${err.message}`);
    } finally {
      dom.saveBtn.disabled = false;
    }
  }

  async function runNow() {
    if (!serverAvailable) return;
    dom.runNowBtn.disabled = true;
    const prevLabel = dom.runNowBtn.textContent;
    dom.runNowBtn.textContent = "Revisando correo…";
    try {
      const resp = await fetch("/api/vigia/run", {
        method  : "POST",
        headers : { "Content-Type": "application/json" },
        body    : "{}",
      });
      const data = await resp.json();
      applySnapshot(data, { populateForm: false });
      const s = data.summary || {};
      if (data.ok) {
        ui.showToast(
          `Revisión lista: ${s.unseen ?? 0} nuevos, ${s.relevant ?? 0} relevantes, ${s.notified ?? 0} avisos Discord.`
        );
      } else {
        ui.showToast(data.error || "La revisión terminó con advertencias.");
      }
    } catch (err) {
      ui.showToast(`Error al revisar correo: ${err.message}`);
    } finally {
      dom.runNowBtn.textContent = prevLabel;
      dom.runNowBtn.disabled = false;
    }
  }

  async function runConnectionTest(target, btn, feedbackNode) {
    if (!serverAvailable) return;
    btn.disabled = true;
    setTestFeedback(feedbackNode, "Probando…", true);
    try {
      const payload = readFormPayload();
      const resp = await fetch("/api/vigia/test", {
        method  : "POST",
        headers : { "Content-Type": "application/json" },
        body    : JSON.stringify({ target, ...payload }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        setTestFeedback(feedbackNode, data.error || "Error en la prueba.", false);
        return;
      }
      setTestFeedback(feedbackNode, data.message || "Conexión exitosa.", true);
      ui.showToast(data.message || "Prueba completada.");
    } catch (err) {
      setTestFeedback(feedbackNode, err.message, false);
    } finally {
      btn.disabled = false;
    }
  }

  async function toggleSystemd() {
    if (!serverAvailable) return;
    const isInstalled = Boolean(lastSnapshot?.systemd?.installed);
    const action = isInstalled ? "uninstall" : "install";
    dom.systemdBtn.disabled = true;
    try {
      // Si se instala, guardar antes el intervalo actual si cambió
      if (action === "install") {
        await fetch("/api/vigia/config", {
          method  : "POST",
          headers : { "Content-Type": "application/json" },
          body    : JSON.stringify(readFormPayload()),
        });
      }
      const resp = await fetch("/api/vigia/systemd", {
        method  : "POST",
        headers : { "Content-Type": "application/json" },
        body    : JSON.stringify({ action }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || "No se pudo actualizar el servicio systemd.");
      }
      await loadVigia();
      ui.showToast(data.message || "Servicio actualizado.");
    } catch (err) {
      ui.showToast(`Error systemd: ${err.message}`);
    } finally {
      dom.systemdBtn.disabled = false;
    }
  }

  async function reevaluateDiscarded() {
    if (!serverAvailable || !dom.reevaluateBtn) return;
    dom.reevaluateBtn.disabled = true;
    const prev = dom.reevaluateBtn.textContent;
    dom.reevaluateBtn.textContent = "Re-evaluando…";
    try {
      const resp = await fetch("/api/vigia/reevaluate", {
        method  : "POST",
        headers : { "Content-Type": "application/json" },
        body    : "{}",
      });
      const data = await resp.json();
      applySnapshot(data, { populateForm: false });
      const s = data.summary || {};
      ui.showToast(
        `Re-evaluación lista: ${s.classified ?? 0} evaluados, ${s.notified ?? 0} nuevos avisos Discord.`
      );
    } catch (err) {
      ui.showToast(`Error al re-evaluar: ${err.message}`);
    } finally {
      dom.reevaluateBtn.textContent = prev;
      dom.reevaluateBtn.disabled = false;
    }
  }

  async function clearAlerts() {
    if (!serverAvailable) return;
    try {
      const resp = await fetch("/api/vigia/clear-alerts", {
        method  : "POST",
        headers : { "Content-Type": "application/json" },
        body    : "{}",
      });
      const data = await resp.json();
      if (resp.ok && data.ok) {
        applySnapshot(data, { populateForm: false });
        ui.showToast("Historial visual de alertas limpiado.");
      }
    } catch (_) {}
  }

  async function submitGmailWizard() {
    if (!serverAvailable || !dom.wizardSubmitBtn) return;
    const email = (dom.wizardEmail?.value || "").trim();
    const pass  = dom.wizardPass?.value || "";

    if (!email || !email.includes("@")) {
      setTestFeedback(dom.wizardError, "Ingresa un correo de Gmail válido.", false);
      return;
    }
    if (!GMAIL_APP_PASS_RE.test(pass)) {
      setTestFeedback(
        dom.wizardError,
        "La contraseña de aplicación debe tener 16 letras (los espacios dan lo mismo).",
        false
      );
      if (dom.wizardTrouble) dom.wizardTrouble.hidden = false;
      return;
    }

    dom.wizardSubmitBtn.disabled = true;
    const prevLabel = dom.wizardSubmitBtn.textContent;
    dom.wizardSubmitBtn.textContent = "Probando con Gmail…";
    setTestFeedback(dom.wizardError, "", true);
    if (dom.wizardTrouble) dom.wizardTrouble.hidden = true;

    try {
      const resp = await fetch("/api/vigia/connect-gmail", {
        method  : "POST",
        headers : { "Content-Type": "application/json" },
        body    : JSON.stringify({ email, app_password: pass }),
      });
      const data = await resp.json();
      // Borrar la contraseña del campo apenas se envía (como en Brecha)
      if (dom.wizardPass) dom.wizardPass.value = "";

      if (!resp.ok || !data.ok) {
        setTestFeedback(dom.wizardError, data.error || "Gmail rechazó la conexión.", false);
        if (dom.wizardTrouble) dom.wizardTrouble.hidden = false;
        return;
      }

      applySnapshot(data, { populateForm: true });
      setWizardStep(0);
      ui.showToast(data.message || "Cuenta de Google conectada.");
    } catch (err) {
      if (dom.wizardPass) dom.wizardPass.value = "";
      setTestFeedback(dom.wizardError, err.message, false);
      if (dom.wizardTrouble) dom.wizardTrouble.hidden = false;
    } finally {
      dom.wizardSubmitBtn.textContent = prevLabel;
      dom.wizardSubmitBtn.disabled = false;
    }
  }

  async function disconnectEmail() {
    if (!serverAvailable) return;
    if (!window.confirm("¿Desconectar tu cuenta de correo? El Vigía dejará de revisar hasta que conectes otra.")) {
      return;
    }
    try {
      const resp = await fetch("/api/vigia/disconnect-email", {
        method  : "POST",
        headers : { "Content-Type": "application/json" },
        body    : "{}",
      });
      const data = await resp.json();
      if (resp.ok && data.ok) {
        applySnapshot(data, { populateForm: true });
        ui.showToast(data.message || "Cuenta desconectada.");
      }
    } catch (err) {
      ui.showToast(`Error al desconectar: ${err.message}`);
    }
  }

  function bindVigiaEvents() {
    if (!dom.form) return;

    dom.saveBtn.addEventListener("click", saveConfig);
    dom.runNowBtn.addEventListener("click", runNow);
    dom.testImapBtn.addEventListener("click", () =>
      runConnectionTest("imap", dom.testImapBtn, dom.testImapMsg)
    );
    dom.testGeminiBtn.addEventListener("click", () =>
      runConnectionTest("gemini", dom.testGeminiBtn, dom.testGeminiMsg)
    );
    dom.testDiscordBtn.addEventListener("click", () =>
      runConnectionTest("discord", dom.testDiscordBtn, dom.testDiscordMsg)
    );
    dom.systemdBtn.addEventListener("click", toggleSystemd);
    if (dom.reevaluateBtn) {
      dom.reevaluateBtn.addEventListener("click", reevaluateDiscarded);
    }
    dom.clearAlertsBtn.addEventListener("click", clearAlerts);

    if (dom.connectGoogleBtn) {
      dom.connectGoogleBtn.addEventListener("click", () => setWizardStep(1));
    }
    if (dom.disconnectBtn) {
      dom.disconnectBtn.addEventListener("click", disconnectEmail);
    }
    if (dom.wizardPrevBtn) {
      dom.wizardPrevBtn.addEventListener("click", () => setWizardStep(wizardStep - 1));
    }
    if (dom.wizardNextBtn) {
      dom.wizardNextBtn.addEventListener("click", () => setWizardStep(wizardStep + 1));
    }
    if (dom.wizardCancelBtn) {
      dom.wizardCancelBtn.addEventListener("click", () => setWizardStep(0));
    }
    if (dom.wizardSubmitBtn) {
      dom.wizardSubmitBtn.addEventListener("click", submitGmailWizard);
    }
    if (dom.wizardPass) {
      dom.wizardPass.addEventListener("keydown", event => {
        if (event.key === "Enter") {
          event.preventDefault();
          submitGmailWizard();
        }
      });
    }

    dom.copyCronBtn.addEventListener("click", async () => {
      const cronLine = lastSnapshot?.systemd?.cron_line || "";
      if (!cronLine) {
        ui.showToast("Guarda primero para generar el comando cron.");
        return;
      }
      const copied = await utils.copyToClipboard(cronLine);
      ui.showToast(copied ? "Línea cron copiada al portapapeles." : cronLine);
    });

    dom.interval.addEventListener("input", () => {
      const val = Number(dom.interval.value) || 15;
      if (dom.intervalMirror) dom.intervalMirror.textContent = String(val);
    });
  }
  // #endregion API Actions

  ns.vigia = {
    loadVigia,
    bindVigiaEvents,
  };
})();
