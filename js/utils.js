/**
 * Utilidades puras y helpers de navegador compartidos por todos los módulos.
 */
(() => {
  const ns = (globalThis.Chambatron = globalThis.Chambatron || {});

  const UNSET_TEXT_PATTERN =
    /^(no especificad[oa]|a convenir|por definir|por convenir|sin especificar|n\/a)$/i;

  const clpFormatter = new Intl.NumberFormat("es-CL");
  const dateFmtShort = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "short" });
  const dateFmtLong = new Intl.DateTimeFormat("es-CL", {
    day   : "numeric",
    month : "long",
    year  : "numeric",
  });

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

  function debounce(fn, ms) {
    let timer;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), ms);
    };
  }

  function formatClp(amount) {
    return clpFormatter.format(Math.round(Number(amount) || 0));
  }

  function parseIsoDate(raw) {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(raw || ""));
    if (!match) return null;
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }

  function formatDateEs(raw, long = false) {
    const date = parseIsoDate(raw);
    if (!date) return "";
    return (long ? dateFmtLong : dateFmtShort).format(date).replace(".", "");
  }

  function listJoinEs(items) {
    const arr = Array.isArray(items) ? items.filter(Boolean) : [];
    if (arr.length < 2) return arr.join("");
    return `${arr.slice(0, -1).join(", ")} y ${arr[arr.length - 1]}`;
  }

  function highlightJsonHtml(obj) {
    return esc(JSON.stringify(obj, null, 2)).replace(
      /(&quot;(?:[^&]|&(?!quot;))*?&quot;)(\s*:)?|\b(true|false|null)\b|-?\b\d+(?:\.\d+)?\b/g,
      (match, str, colon, literal) => {
        if (str) {
          return colon
            ? `<span class="j-k">${str}</span>${colon}`
            : `<span class="j-s">${str}</span>`;
        }
        return `<span class="${literal ? "j-l" : "j-n"}">${match}</span>`;
      }
    );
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
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function copyToClipboard(text, fallbackInput) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {}

    try {
      const target =
        fallbackInput ||
        Object.assign(document.createElement("textarea"), { value: text });
      if (!fallbackInput) document.body.appendChild(target);
      target.select();
      const copied = document.execCommand("copy");
      if (!fallbackInput) target.remove();
      return copied;
    } catch (_) {
      return false;
    }
  }

  ns.utils = Object.freeze({
    esc,
    safeUrl,
    splitCsv,
    isUnsetText,
    debounce,
    formatClp,
    parseIsoDate,
    formatDateEs,
    listJoinEs,
    highlightJsonHtml,
    isHttpRuntime,
    downloadJsonFile,
    copyToClipboard,
  });
})();
