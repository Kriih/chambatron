/**
 * Utilidades puras y helpers de navegador compartidos por todos los módulos.
 */
(() => {
  const ns = (globalThis.Chambatron = globalThis.Chambatron || {});

  const UNSET_TEXT_PATTERN =
    /^(no especificad[oa]|a convenir|por definir|por convenir|sin especificar|n\/a)$/i;

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeUrl(url) {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.href;
      }
    } catch (_) {}
    return "#";
  }

  function splitCsv(value) {
    return String(value || "")
      .split(",")
      .map(item => item.trim())
      .filter(Boolean);
  }

  function isUnsetText(val) {
    const trimmed = String(val ?? "").trim();
    return !trimmed || UNSET_TEXT_PATTERN.test(trimmed);
  }

  function isHttpRuntime() {
    return Boolean(
      typeof window !== "undefined" &&
      window.location &&
      window.location.protocol.startsWith("http")
    );
  }

  function downloadJsonFile(filename, jsonText) {
    const blob = new Blob([jsonText], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function copyToClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {
      return false;
    }
  }

  ns.utils = Object.freeze({
    esc,
    safeUrl,
    splitCsv,
    isUnsetText,
    isHttpRuntime,
    downloadJsonFile,
    copyToClipboard,
  });
})();
