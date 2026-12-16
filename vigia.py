#!/usr/bin/env python3
"""Vigía de correo para El Chambatron (sin dependencias externas).

Revisa el correo por IMAP en modo estrictamente solo lectura (EXAMINE + BODY.PEEK[]),
filtra ruido localmente, clasifica relevancia con la API nativa de Gemini Interactions
(``POST /v1/interactions``) y envía notificaciones con embeds a Discord vía Webhook.

Todos los archivos de configuración, secretos y estado se guardan fuera del repositorio
en la carpeta personal (por defecto ``../datos_personales`` o ``CHAMBATRON_PERSONAL_DIR``):
  - ``vigia.config.json``   -> configuración no sensible y criterios editables
  - ``vigia.secretos.json`` -> credenciales locales con permisos 0600 (nunca expuestas en GET)
  - ``vigia.estado.json``   -> deduplicación, historial de corridas y alertas recientes
  - ``vigia.lock``          -> bloqueo exclusivo entre hilos / ejecuciones de systemd
"""

from __future__ import annotations

# region Imports
import argparse
from collections.abc import Callable, Iterable, Mapping
from contextlib import contextmanager
from dataclasses import asdict, dataclass, field
from datetime import datetime, timedelta, timezone
from email import message_from_bytes, policy
from email.message import EmailMessage
from email.utils import parseaddr, parsedate_to_datetime
import fcntl
from html.parser import HTMLParser
import imaplib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time
import unicodedata
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
# endregion Imports


# region Constants & Rules
BASE_DIR               = Path(__file__).resolve().parent
DEFAULT_PERSONAL_DIR   = "datos_personales"
CONFIG_FILENAME        = "vigia.config.json"
SECRETS_FILENAME       = "vigia.secretos.json"
STATE_FILENAME         = "vigia.estado.json"
LOCK_FILENAME          = "vigia.lock"
GEMINI_INTERACTIONS_URL = "https://generativelanguage.googleapis.com/v1/interactions"
DISCORD_WEBHOOK_PREFIXES: tuple[str, ...] = (
    "https://discord.com/api/webhooks/",
    "https://discordapp.com/api/webhooks/",
    "https://canary.discord.com/api/webhooks/",
    "https://ptb.discord.com/api/webhooks/",
)
DISCORD_USER_AGENT     = "ElChambatron-Vigia/1.0"
KEYRING_SERVICE        = "chambatron-vigia"
SYSTEMD_UNIT_NAME      = "chambatron-vigia"

SUPPORTED_GEMINI_MODELS: tuple[str, ...] = (
    "gemini-4-hydrogen",
    "gemini-3.5-flash-lite",
    "gemini-4-neon",
)
DEFAULT_GEMINI_MODEL = SUPPORTED_GEMINI_MODELS[0]
MAX_SEEN_IDS         = 1500
MAX_RECENT_ALERTS    = 50
MAX_RECENT_DECISIONS = 60
MAX_BODY_CHARS       = 3500
IMAP_MONTHS: tuple[str, ...] = (
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
)

PROMO_SUBJECT_KEYWORDS: tuple[str, ...] = (
    "descuento", "oferta imperdible", "black friday", "cyberday", "cyber monday",
    "cupon", "promo", "promocion", "liquidacion", "newsletter", "boletin",
    "webinar gratuito", "ultimo dia para comprar", "envio gratis", "dcto",
    "% off", "sale ends", "unsubscribe",
)

MARKETING_LOCAL_PARTS: tuple[str, ...] = (
    "newsletter", "newsletters", "marketing", "promo", "promos", "promotions",
    "ofertas", "deals", "digest", "boletin", "publicidad", "campaign",
)

JOB_PLATFORM_DOMAINS: tuple[str, ...] = (
    "linkedin.com", "getonbrd.com", "getonboard.com", "trabajando.cl",
    "computrabajo.com", "laborum.cl", "chiletrabajos.cl", "firstjob.me",
    "indeed.com", "glassdoor.com", "bumeran.com", "wellfound.com",
    "greenhouse.io", "greenhouse-mail.io", "lever.co", "ashbyhq.com",
    "myworkdayjobs.com", "workday.com", "breezy.hr", "teamtailor.com",
    "smartrecruiters.com", "workablemail.com", "bamboohr.com", "icims.com",
    "jobvite.com", "jazzhr.com", "recruitee.com", "buk.cl", "rankmi.com",
    "talana.com", "airavirtual.com", "hireline.io", "calendly.com",
    "testgorilla.com", "hackerrank.com", "codility.com", "coderbyte.com",
    "codesignal.com", "testdome.com", "hirevue.com",
)

STRONG_JOB_KEYWORDS: tuple[str, ...] = (
    "entrevista", "interview", "prueba tecnica", "technical test", "coding challenge",
    "challenge tecnico", "assessment", "evaluacion tecnica", "oferta laboral",
    "carta oferta", "job offer", "proceso de seleccion", "seleccion",
    "postulacion", "postular", "candidatura", "candidate", "application",
    "applying", "reclutador", "reclutamiento", "recruiter", "talent acquisition",
    "hiring", "agendar reunion", "agendar entrevista", "siguiente etapa",
    "proxima etapa", "next step", "screening", "hr interview",
    "practica profesional", "practicante", "desarrollador", "fullstack", "full-stack",
)

WEAK_JOB_KEYWORDS: tuple[str, ...] = (
    "vacante", "cargo", "perfil", "curriculum", "cv", "reunion", "position",
    "role", "disponibilidad", "coordinar llamada", "meet.google.com", "zoom.us",
    "teams.microsoft.com", "calendly", "equipo de ingenieria", "personas y cultura",
    "feedback", "oportunidad",
)

DEFAULT_CRITERIA_TEXT = (
    "Priorizar respuestas y avances de búsqueda laboral: entrevistas, coordinación de llamadas, "
    "pruebas técnicas, desafíos de código, ofertas laborales, seguimiento de reclutadores, "
    "respuestas a postulaciones o feedback de procesos activos. "
    "Ignorar newsletters, publicidad, alertas genéricas repetitivas de portales y spam."
)

CLASSIFICATION_SCHEMA: dict[str, Any] = {
    "type"       : "object",
    "properties" : {
        "relevante" : {
            "type"        : "boolean",
            "description" : "True solo si amerita notificar por Discord según los criterios.",
        },
        "categoria" : {
            "type"        : "string",
            "enum"        : [
                "entrevista",
                "prueba_tecnica",
                "oferta",
                "reclutador",
                "seguimiento",
                "rechazo",
                "otro_importante",
                "irrelevante",
            ],
            "description" : "Categoría principal del correo.",
        },
        "urgencia" : {
            "type"        : "string",
            "enum"        : ["alta", "media", "baja"],
            "description" : "Nivel de urgencia para responder o actuar.",
        },
        "empresa" : {
            "type"        : "string",
            "description" : "Nombre de la empresa o remitente principal (cadena vacía si no aplica).",
        },
        "resumen" : {
            "type"        : "string",
            "description" : "Resumen claro en español en máximo 2 frases cortas.",
        },
        "accion_sugerida" : {
            "type"        : "string",
            "description" : "Acción concreta recomendada en 1 frase corta (o vacío si no requiere acción).",
        },
        "motivo" : {
            "type"        : "string",
            "description" : "Breve justificación de por qué es o no relevante.",
        },
    },
    "required" : [
        "relevante",
        "categoria",
        "urgencia",
        "empresa",
        "resumen",
        "accion_sugerida",
        "motivo",
    ],
}
# endregion Constants & Rules


# region Models
class VigiaError(RuntimeError):
    """Error controlado del módulo Vigía."""


class GeminiUnavailableError(VigiaError):
    """Error transitorio de disponibilidad (HTTP 503 / 500) en un modelo de Gemini."""


@dataclass(frozen=True, slots=True)
class VigiaPaths:
    """Rutas de archivos de configuración, secretos y estado fuera del repo."""

    personal_dir : Path
    config_file  : Path
    secrets_file : Path
    state_file   : Path
    lock_file    : Path

    @classmethod
    def from_personal_dir(cls, personal_dir: Path) -> VigiaPaths:
        root = personal_dir.expanduser().resolve()
        return cls(
            personal_dir = root,
            config_file  = root / CONFIG_FILENAME,
            secrets_file = root / SECRETS_FILENAME,
            state_file   = root / STATE_FILENAME,
            lock_file    = root / LOCK_FILENAME,
        )


@dataclass(slots=True)
class VigiaConfig:
    """Configuración persistida (no sensible) del vigía de correo."""

    enabled             : bool      = False
    interval_minutes    : int       = 15
    imap_host           : str       = "imap.gmail.com"
    imap_port           : int       = 993
    imap_folder         : str       = "INBOX"
    imap_user           : str       = ""
    gemini_model        : str       = DEFAULT_GEMINI_MODEL
    discord_mention     : str       = ""
    lookback_hours      : int       = 48
    max_emails_per_run  : int       = 15
    ignore_bulk         : bool      = True
    strict_prefilter    : bool      = True
    notify_rejections   : bool      = True
    extra_keywords      : list[str] = field(default_factory=list)
    custom_instructions : str       = DEFAULT_CRITERIA_TEXT
    quiet_hours_enabled : bool      = False
    quiet_start         : str       = "23:00"
    quiet_end           : str       = "08:00"

    @classmethod
    def from_dict(cls, raw: Mapping[str, Any] | None) -> VigiaConfig:
        data = raw if isinstance(raw, Mapping) else {}
        model = str(data.get("gemini_model") or DEFAULT_GEMINI_MODEL).strip()
        if model not in SUPPORTED_GEMINI_MODELS:
            model = DEFAULT_GEMINI_MODEL

        raw_keywords = data.get("extra_keywords", [])
        if isinstance(raw_keywords, str):
            keywords = [k.strip() for k in raw_keywords.split(",") if k.strip()]
        elif isinstance(raw_keywords, list):
            keywords = [str(k).strip() for k in raw_keywords if str(k).strip()]
        else:
            keywords = []

        return cls(
            enabled             = bool(data.get("enabled", False)),
            interval_minutes    = _clamp_int(data.get("interval_minutes", 15), 1, 1440, 15),
            imap_host           = str(data.get("imap_host") or "imap.gmail.com").strip(),
            imap_port           = _clamp_int(data.get("imap_port", 993), 1, 65535, 993),
            imap_folder         = str(data.get("imap_folder") or "INBOX").strip() or "INBOX",
            imap_user           = str(data.get("imap_user") or "").strip(),
            gemini_model        = model,
            discord_mention     = _normalize_discord_mention(str(data.get("discord_mention") or "")),
            lookback_hours      = _clamp_int(data.get("lookback_hours", 48), 1, 168, 48),
            max_emails_per_run  = _clamp_int(data.get("max_emails_per_run", 15), 1, 100, 15),
            ignore_bulk         = bool(data.get("ignore_bulk", True)),
            strict_prefilter    = bool(data.get("strict_prefilter", True)),
            notify_rejections   = bool(data.get("notify_rejections", True)),
            extra_keywords      = keywords,
            custom_instructions = str(data.get("custom_instructions") or DEFAULT_CRITERIA_TEXT).strip(),
            quiet_hours_enabled = bool(data.get("quiet_hours_enabled", False)),
            quiet_start         = _normalize_hhmm(str(data.get("quiet_start") or "23:00"), "23:00"),
            quiet_end           = _normalize_hhmm(str(data.get("quiet_end") or "08:00"), "08:00"),
        )

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(frozen=True, slots=True)
class VigiaSecrets:
    """Credenciales sensibles cargadas desde entorno, llavero o archivo 0600."""

    imap_password       : str = ""
    gemini_api_key      : str = ""
    discord_webhook_url : str = ""

    def status_dict(self) -> dict[str, bool]:
        return {
            "has_imap_password"   : bool(self.imap_password),
            "has_gemini_api_key"  : bool(self.gemini_api_key),
            "has_discord_webhook" : bool(self.discord_webhook_url),
        }


@dataclass(frozen=True, slots=True)
class EmailItem:
    """Correo leído por IMAP en modo solo lectura."""

    uid         : str
    message_id  : str
    sender      : str
    sender_name : str
    subject     : str
    received_at : str
    body_text   : str
    is_bulk     : bool

    @property
    def domain(self) -> str:
        _, _, domain = self.sender.partition("@")
        return domain.lower().strip()


@dataclass(frozen=True, slots=True)
class ClassificationResult:
    """Resultado estructurado retornado por Gemini Interactions API."""

    relevante       : bool
    categoria       : str
    urgencia        : str
    empresa         : str
    resumen         : str
    accion_sugerida : str
    motivo          : str


@dataclass(frozen=True, slots=True)
class PreFilterResult:
    """Resultado del pre-filtro local previo a llamar a Gemini."""

    passes : bool
    reason : str


@dataclass(slots=True)
class RunSummary:
    """Resumen de una vuelta del vigía."""

    ok               : bool      = True
    skipped_reason   : str       = ""
    fetched          : int       = 0
    unseen           : int       = 0
    prefiltered_out  : int       = 0
    classified       : int       = 0
    relevant         : int       = 0
    notified         : int       = 0
    quiet_suppressed : int       = 0
    errors           : list[str] = field(default_factory=list)
    ran_at           : str       = ""

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)
# endregion Models


# region Utility & Storage Helpers
def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _clamp_int(raw: Any, low: int, high: int, default: int) -> int:
    try:
        value = int(raw)
    except (TypeError, ValueError):
        return default
    return max(low, min(high, value))


def _normalize_discord_mention(raw: str) -> str:
    cleaned = raw.strip()
    if not cleaned:
        return ""
    if cleaned.isdigit():
        return f"<@{cleaned}>"
    return cleaned[:64]


def _normalize_hhmm(raw: str, fallback: str) -> str:
    text = raw.strip()
    if re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", text):
        return text
    return fallback


GMAIL_APP_PASSWORD_RE = re.compile(r"^\s*(?:[a-zA-Z]\s*){16}$")


def normalize_gmail_app_password(raw_password: str, imap_host: str = "imap.gmail.com") -> str:
    """Elimina espacios decorativos en contraseñas de aplicación de 16 letras de Google."""
    stripped = raw_password.strip()
    if "gmail" in imap_host.lower() and GMAIL_APP_PASSWORD_RE.fullmatch(stripped):
        return re.sub(r"\s+", "", stripped)
    return stripped


def mask_email(address: str) -> str:
    """Enmascara un correo para mostrarlo de forma segura en la UI (ej. cr•••@gmail.com)."""
    cleaned = address.strip()
    local, sep, domain = cleaned.partition("@")
    if not sep or not local:
        return cleaned
    prefix = local[:2] if len(local) > 2 else local[:1]
    return f"{prefix}•••@{domain}"


def normalize_text(text: str) -> str:
    stripped = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    return " ".join(stripped.lower().split())


def resolve_personal_dir(base_dir: Path = BASE_DIR) -> Path:
    env_personal = os.environ.get("CHAMBATRON_PERSONAL_DIR", "").strip()
    if env_personal:
        return Path(env_personal).expanduser().resolve()
    return (base_dir.parent / DEFAULT_PERSONAL_DIR).resolve()


def _write_json_atomic(path: Path, payload: Mapping[str, Any], mode: int | None = None) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = path.with_suffix(f"{path.suffix}.tmp.{os.getpid()}")
    serialized = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
    if mode is not None:
        fd = os.open(tmp_path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, mode)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                handle.write(serialized)
        except Exception:
            tmp_path.unlink(missing_ok=True)
            raise
        os.chmod(tmp_path, mode)
    else:
        tmp_path.write_text(serialized, encoding="utf-8")
    tmp_path.replace(path)
    if mode is not None:
        os.chmod(path, mode)


def _read_json_safe(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {}
    try:
        parsed = json.loads(path.read_text(encoding="utf-8"))
        return parsed if isinstance(parsed, dict) else {}
    except Exception:
        return {}


@contextmanager
def acquire_run_lock(lock_file: Path, non_blocking: bool = True):
    """Evita ejecuciones concurrentes entre el hilo del servidor y systemd."""
    lock_file.parent.mkdir(parents=True, exist_ok=True)
    handle = lock_file.open("a+", encoding="utf-8")
    flags = fcntl.LOCK_EX | (fcntl.LOCK_NB if non_blocking else 0)
    acquired = False
    try:
        fcntl.flock(handle.fileno(), flags)
        acquired = True
        yield True
    except BlockingIOError:
        yield False
    finally:
        if acquired:
            fcntl.flock(handle.fileno(), fcntl.LOCK_UN)
        handle.close()
# endregion Utility & Storage Helpers


# region Config, Secrets & State Persistence
def load_config(paths: VigiaPaths) -> VigiaConfig:
    return VigiaConfig.from_dict(_read_json_safe(paths.config_file))


def save_config(paths: VigiaPaths, config: VigiaConfig) -> None:
    _write_json_atomic(paths.config_file, config.to_dict())


def _secret_tool_get(key_name: str) -> str:
    if not shutil.which("secret-tool"):
        return ""
    try:
        proc = subprocess.run(
            ["secret-tool", "lookup", "service", KEYRING_SERVICE, "account", key_name],
            capture_output=True,
            text=True,
            timeout=3,
            check=False,
        )
        if proc.returncode == 0:
            return proc.stdout.strip()
    except Exception:
        pass
    return ""


def _secret_tool_set(key_name: str, value: str) -> bool:
    if not shutil.which("secret-tool"):
        return False
    try:
        proc = subprocess.run(
            [
                "secret-tool",
                "store",
                f"--label=El Chambatron Vigía ({key_name})",
                "service",
                KEYRING_SERVICE,
                "account",
                key_name,
            ],
            input=value,
            capture_output=True,
            text=True,
            timeout=4,
            check=False,
        )
        return proc.returncode == 0
    except Exception:
        return False


def load_secrets(paths: VigiaPaths) -> VigiaSecrets:
    """Carga credenciales en orden: variables de entorno -> archivo 0600 -> llavero Linux."""
    file_data = _read_json_safe(paths.secrets_file)

    def _pick(env_key: str, field_key: str) -> str:
        from_env = os.environ.get(env_key, "").strip()
        if from_env:
            return from_env
        from_file = str(file_data.get(field_key) or "").strip()
        if from_file:
            return from_file
        return _secret_tool_get(field_key)

    return VigiaSecrets(
        imap_password       = _pick("CHAMBATRON_IMAP_PASSWORD", "imap_password"),
        gemini_api_key      = _pick("GEMINI_API_KEY", "gemini_api_key"),
        discord_webhook_url = _pick("CHAMBATRON_DISCORD_WEBHOOK_URL", "discord_webhook_url"),
    )


def save_secrets(paths: VigiaPaths, updates: Mapping[str, Any]) -> VigiaSecrets:
    """Actualiza solo las credenciales provistas (nunca borra si llega vacío salvo clear_*)."""
    current = _read_json_safe(paths.secrets_file)
    merged: dict[str, str] = {
        "imap_password"       : str(current.get("imap_password") or ""),
        "gemini_api_key"      : str(current.get("gemini_api_key") or ""),
        "discord_webhook_url" : str(current.get("discord_webhook_url") or ""),
    }

    for field_key in ("imap_password", "gemini_api_key", "discord_webhook_url"):
        if updates.get(f"clear_{field_key}") is True:
            merged[field_key] = ""
            continue
        raw_value = updates.get(field_key)
        if isinstance(raw_value, str) and raw_value.strip():
            cleaned = raw_value.strip()
            merged[field_key] = cleaned
            _secret_tool_set(field_key, cleaned)

    _write_json_atomic(paths.secrets_file, merged, mode=0o600)
    return load_secrets(paths)


def default_state() -> dict[str, Any]:
    return {
        "seen_ids"         : [],
        "last_run_at"      : "",
        "last_status"      : "idle",
        "last_error"       : "",
        "last_summary"     : None,
        "recent_alerts"    : [],
        "recent_decisions" : [],
    }


def load_state(paths: VigiaPaths) -> dict[str, Any]:
    raw = _read_json_safe(paths.state_file)
    base = default_state()
    if isinstance(raw.get("seen_ids"), list):
        base["seen_ids"] = [str(item) for item in raw["seen_ids"] if str(item)][:MAX_SEEN_IDS]
    if isinstance(raw.get("last_run_at"), str):
        base["last_run_at"] = raw["last_run_at"]
    if isinstance(raw.get("last_status"), str):
        base["last_status"] = raw["last_status"]
    if isinstance(raw.get("last_error"), str):
        base["last_error"] = raw["last_error"]
    if isinstance(raw.get("last_summary"), dict):
        base["last_summary"] = raw["last_summary"]
    if isinstance(raw.get("recent_alerts"), list):
        base["recent_alerts"] = raw["recent_alerts"][:MAX_RECENT_ALERTS]
    if isinstance(raw.get("recent_decisions"), list):
        base["recent_decisions"] = raw["recent_decisions"][:MAX_RECENT_DECISIONS]
    return base


def save_state(paths: VigiaPaths, state: Mapping[str, Any]) -> None:
    trimmed = dict(state)
    seen = list(trimmed.get("seen_ids", []))
    if len(seen) > MAX_SEEN_IDS:
        trimmed["seen_ids"] = seen[-MAX_SEEN_IDS:]
    alerts = list(trimmed.get("recent_alerts", []))
    if len(alerts) > MAX_RECENT_ALERTS:
        trimmed["recent_alerts"] = alerts[:MAX_RECENT_ALERTS]
    decisions = list(trimmed.get("recent_decisions", []))
    if len(decisions) > MAX_RECENT_DECISIONS:
        trimmed["recent_decisions"] = decisions[:MAX_RECENT_DECISIONS]
    _write_json_atomic(paths.state_file, trimmed)


def reset_seen_preserving_notified(paths: VigiaPaths) -> int:
    """Limpia correos descartados para re-evaluarlos, conservando los ya notificados a Discord."""
    state = load_state(paths)
    notified_ids = [
        str(a["id"])
        for a in state.get("recent_alerts", [])
        if isinstance(a, Mapping) and a.get("notified") and a.get("id")
    ]
    preserved: list[str] = []
    for mid in notified_ids:
        if mid not in preserved:
            preserved.append(mid)
    removed = max(0, len(state.get("seen_ids", [])) - len(preserved))
    state["seen_ids"] = preserved
    save_state(paths, state)
    return removed


def load_known_companies(personal_dir: Path) -> frozenset[str]:
    """Lee nombres de empresas desde las ofertas acumuladas del usuario para mejorar el filtro."""
    companies: set[str] = set()
    for filename in ("ofertas.acumuladas.json", "ofertas.internacionales.json", "empresas.json"):
        data = _read_json_safe(personal_dir / filename)
        entries = data.get("ofertas") or data.get("empresas") or []
        if not isinstance(entries, list):
            continue
        for item in entries:
            if not isinstance(item, dict):
                continue
            raw_name = str(item.get("empresa") or item.get("nombre") or "").strip()
            norm = normalize_text(raw_name)
            if len(norm) >= 3:
                companies.add(norm)
    return frozenset(companies)
# endregion Config, Secrets & State Persistence


# region HTML & Email Parsing
class _HtmlTextExtractor(HTMLParser):
    """Convierte HTML de correos en texto legible conservando saltos básicos."""

    def __init__(self) -> None:
        super().__init__()
        self._parts : list[str] = []
        self._skip  : int       = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in {"script", "style", "head"}:
            self._skip += 1
        elif tag in {"br", "p", "div", "tr", "li", "h1", "h2", "h3"}:
            self._parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        if tag in {"script", "style", "head"} and self._skip > 0:
            self._skip -= 1

    def handle_data(self, data: str) -> None:
        if self._skip == 0:
            self._parts.append(data)

    def get_text(self) -> str:
        joined = "".join(self._parts)
        return re.sub(r"\n{3,}", "\n\n", joined).strip()


def html_to_text(raw_html: str) -> str:
    parser = _HtmlTextExtractor()
    parser.feed(raw_html)
    return parser.get_text()


def extract_email_body(message: EmailMessage) -> str:
    """Extrae texto plano preferentemente, con fallback a HTML convertido a texto."""
    for subtype in ("plain", "html"):
        part = message.get_body(preferencelist=(subtype,))
        if part is None:
            continue
        try:
            content = part.get_content()
        except Exception:
            continue
        text = content if isinstance(content, str) else ""
        if subtype == "html":
            text = html_to_text(text)
        cleaned = re.sub(r"[ \t]+", " ", text).strip()
        if len(cleaned) >= 15:
            return cleaned[:MAX_BODY_CHARS]
    return ""


def parse_raw_email(uid: str, raw_bytes: bytes) -> EmailItem:
    msg = message_from_bytes(raw_bytes, policy=policy.default)
    assert isinstance(msg, EmailMessage)

    sender_name, sender_addr = parseaddr(str(msg.get("From", "")))
    subject = str(msg.get("Subject", "")).strip() or "(Sin asunto)"
    message_id = str(msg.get("Message-ID", "")).strip() or f"<uid-{uid}@chambatron>"

    received_iso = _utc_now().isoformat()
    raw_date = msg.get("Date")
    if raw_date:
        try:
            parsed_dt = parsedate_to_datetime(str(raw_date))
            if parsed_dt.tzinfo is None:
                parsed_dt = parsed_dt.replace(tzinfo=timezone.utc)
            received_iso = parsed_dt.astimezone(timezone.utc).isoformat()
        except (TypeError, ValueError):
            pass

    precedence = str(msg.get("Precedence", "")).lower()
    is_bulk = bool(msg.get("List-Unsubscribe")) or precedence in {"bulk", "list", "junk"}

    return EmailItem(
        uid         = str(uid),
        message_id  = message_id,
        sender      = sender_addr.lower().strip(),
        sender_name = sender_name.strip(),
        subject     = subject,
        received_at = received_iso,
        body_text   = extract_email_body(msg),
        is_bulk     = is_bulk,
    )
# endregion HTML & Email Parsing


# region IMAP Read-Only Client
def _format_imap_since(dt: datetime) -> str:
    month_name = IMAP_MONTHS[dt.month - 1]
    return f"{dt.day:02d}-{month_name}-{dt.year}"


def _extract_raw_rfc822(fetch_response: list[Any]) -> bytes | None:
    for item in fetch_response:
        if isinstance(item, tuple) and len(item) >= 2 and isinstance(item[1], (bytes, bytearray)):
            return bytes(item[1])
    return None


def fetch_recent_emails(
    config        : VigiaConfig,
    imap_password : str,
    seen_ids      : set[str],
    now_fn        : Callable[[], datetime] = _utc_now,
    imap_factory  : Callable[..., Any] = imaplib.IMAP4_SSL,
) -> tuple[list[EmailItem], int]:
    """Lee correos recientes en modo solo lectura (EXAMINE + BODY.PEEK[]).

    Nunca marca correos como leídos ni modifica carpetas.
    Retorna ``(correos_no_vistos, total_uids_recientes)``.
    """
    if not config.imap_user or not imap_password:
        raise VigiaError("Falta el correo o la contraseña de aplicación IMAP.")

    normalized_pw = normalize_gmail_app_password(imap_password, config.imap_host)
    since_dt = now_fn() - timedelta(hours=config.lookback_hours)
    since_token = _format_imap_since(since_dt)

    client = imap_factory(config.imap_host, config.imap_port, timeout=25)
    try:
        client.login(config.imap_user, normalized_pw)
        status, _ = client.select(config.imap_folder, readonly=True)
        if status != "OK":
            raise VigiaError(f"No se pudo abrir la carpeta IMAP '{config.imap_folder}'.")

        search_status, data = client.uid("SEARCH", None, "SINCE", since_token)
        if search_status != "OK" or not data or not data[0]:
            return ([], 0)

        raw_uids = data[0].decode("ascii", errors="ignore").split()
        total_recent = len(raw_uids)
        # Revisar los más recientes primero respetando el tope por corrida
        newest_uids = list(reversed(raw_uids))

        items: list[EmailItem] = []
        for uid in newest_uids:
            if len(items) >= config.max_emails_per_run:
                break
            uid_key = f"uid:{config.imap_folder}:{uid}"
            if uid_key in seen_ids:
                continue

            fetch_status, payload = client.uid("FETCH", uid, "(BODY.PEEK[])")
            if fetch_status != "OK" or not payload:
                continue
            raw_bytes = _extract_raw_rfc822(payload)
            if not raw_bytes:
                continue
            parsed = parse_raw_email(uid, raw_bytes)
            if parsed.message_id in seen_ids:
                continue
            items.append(parsed)

        return (items, total_recent)
    except VigiaError:
        raise
    except imaplib.IMAP4.error as exc:
        raise VigiaError(f"Error de autenticación o comando IMAP: {exc}") from exc
    except OSError as exc:
        raise VigiaError(f"No se pudo conectar al servidor IMAP ({config.imap_host}:{config.imap_port}): {exc}") from exc
    finally:
        try:
            client.logout()
        except Exception:
            pass


def test_imap_connection(
    config        : VigiaConfig,
    imap_password : str,
    imap_factory  : Callable[..., Any] = imaplib.IMAP4_SSL,
) -> dict[str, Any]:
    """Verifica conexión y acceso solo lectura a la bandeja IMAP."""
    normalized_pw = normalize_gmail_app_password(imap_password, config.imap_host)
    if not config.imap_user or not normalized_pw:
        raise VigiaError("Ingresa tu correo y contraseña de aplicación antes de probar IMAP.")

    client = imap_factory(config.imap_host, config.imap_port, timeout=20)
    try:
        client.login(config.imap_user, normalized_pw)
        status, data = client.select(config.imap_folder, readonly=True)
        if status != "OK":
            raise VigiaError(f"No se pudo seleccionar la carpeta '{config.imap_folder}'.")
        total_msgs = int(data[0].decode("ascii", errors="ignore")) if data and data[0] else 0
        return {
            "ok"       : True,
            "folder"   : config.imap_folder,
            "messages" : total_msgs,
            "message"  : f"Conexión IMAP exitosa ({config.imap_folder}: {total_msgs} mensajes, modo solo lectura).",
        }
    except VigiaError:
        raise
    except imaplib.IMAP4.error as exc:
        raise VigiaError(f"Gmail/IMAP no aceptó el correo y la contraseña de aplicación ({exc}).") from exc
    except Exception as exc:
        raise VigiaError(f"Falló la prueba IMAP: {exc}") from exc
    finally:
        try:
            client.logout()
        except Exception:
            pass


def connect_gmail(
    paths        : VigiaPaths,
    email_addr   : str,
    app_password : str,
    imap_factory : Callable[..., Any] = imaplib.IMAP4_SSL,
) -> dict[str, Any]:
    """Prueba una cuenta de Gmail en solo lectura y solo la guarda si la conexión funciona."""
    cleaned_email = email_addr.strip().lower()
    if not cleaned_email or "@" not in cleaned_email:
        raise VigiaError("Ingresa un correo de Gmail válido.")

    cleaned_pw = normalize_gmail_app_password(app_password, "imap.gmail.com")
    if not GMAIL_APP_PASSWORD_RE.fullmatch(app_password.strip()):
        raise VigiaError("La contraseña de aplicación de Google debe tener 16 letras (los espacios dan lo mismo).")

    current = load_config(paths)
    candidate = VigiaConfig.from_dict(
        {
            **current.to_dict(),
            "imap_host"   : "imap.gmail.com",
            "imap_port"   : 993,
            "imap_folder" : current.imap_folder or "INBOX",
            "imap_user"   : cleaned_email,
        }
    )

    test_result = test_imap_connection(candidate, cleaned_pw, imap_factory=imap_factory)
    save_config(paths, candidate)
    save_secrets(paths, {"imap_password": cleaned_pw})
    return {
        "ok"          : True,
        "usuario"     : mask_email(cleaned_email),
        "messages"    : test_result.get("messages", 0),
        "message"     : f"Cuenta {mask_email(cleaned_email)} probada y conectada en solo lectura.",
    }


def disconnect_email(paths: VigiaPaths) -> dict[str, Any]:
    """Desconecta la cuenta de correo eliminando usuario y contraseña guardados."""
    current = load_config(paths)
    current.imap_user = ""
    save_config(paths, current)
    save_secrets(paths, {"clear_imap_password": True})
    return {
        "ok"      : True,
        "message" : "Cuenta de correo desconectada.",
    }
# endregion IMAP Read-Only Client


# region Local Pre-Filter
def _domain_matches(domain: str, candidates: Iterable[str]) -> bool:
    return any(domain == cand or domain.endswith(f".{cand}") for cand in candidates)


def prefilter_email(
    email           : EmailItem,
    config          : VigiaConfig,
    known_companies : frozenset[str] = frozenset(),
) -> PreFilterResult:
    """Descarta spam/publicidad evidente antes de consultar a Gemini."""
    norm_subject = normalize_text(email.subject)
    norm_preview = normalize_text(f"{email.subject}\n{email.body_text[:1200]}")

    for promo in PROMO_SUBJECT_KEYWORDS:
        if promo in norm_subject:
            return PreFilterResult(False, f"publicidad en asunto ({promo})")

    extra_norm = tuple(normalize_text(kw) for kw in config.extra_keywords if normalize_text(kw))
    for kw in extra_norm:
        if kw in norm_preview:
            return PreFilterResult(True, f"palabra clave configurada ({kw})")

    is_job_platform = _domain_matches(email.domain, JOB_PLATFORM_DOMAINS)

    # En modo amplio (por defecto): solo descartar remitentes explícitamente de newsletter/marketing masivo
    sender_local = email.sender.partition("@")[0].lower()
    if email.is_bulk and any(part in sender_local for part in MARKETING_LOCAL_PARTS):
        strong_hit = next((kw for kw in STRONG_JOB_KEYWORDS if kw in norm_preview), None)
        if not strong_hit:
            return PreFilterResult(False, f"remitente de newsletter/marketing ({sender_local})")

    if config.ignore_bulk and email.is_bulk and not is_job_platform:
        strong_hit = next((kw for kw in STRONG_JOB_KEYWORDS if kw in norm_preview), None)
        if not strong_hit:
            return PreFilterResult(False, "correo masivo / newsletter")

    if not config.strict_prefilter:
        return PreFilterResult(True, "modo amplio inteligente")

    if not email.is_bulk:
        for company in known_companies:
            if company in norm_preview or company in normalize_text(email.domain):
                return PreFilterResult(True, f"empresa en seguimiento ({company})")

    if is_job_platform:
        if any(kw in norm_preview for kw in STRONG_JOB_KEYWORDS + WEAK_JOB_KEYWORDS):
            return PreFilterResult(True, f"plataforma laboral ({email.domain})")
        return PreFilterResult(False, f"notificación genérica de plataforma ({email.domain})")

    for kw in STRONG_JOB_KEYWORDS:
        if kw in norm_preview:
            return PreFilterResult(True, f"palabra clave fuerte ({kw})")

    if not email.is_bulk:
        for kw in WEAK_JOB_KEYWORDS:
            if kw in norm_preview:
                return PreFilterResult(True, f"correo directo con señal ({kw})")

    return PreFilterResult(False, "sin señales laborales ni coincidencias")
# endregion Local Pre-Filter


# region Gemini Interactions API Client
def _extract_interaction_text(payload: Mapping[str, Any]) -> str:
    """Extrae el texto final de una respuesta de Gemini Interactions API v1."""
    direct = payload.get("output_text")
    if isinstance(direct, str) and direct.strip():
        return direct.strip()

    steps = payload.get("steps")
    if not isinstance(steps, list):
        return ""

    chunks: list[str] = []
    for step in reversed(steps):
        if not isinstance(step, Mapping):
            continue
        if step.get("type") != "model_output":
            if chunks:
                break
            continue
        content = step.get("content")
        if not isinstance(content, list):
            continue
        step_texts: list[str] = []
        for part in content:
            if isinstance(part, Mapping) and part.get("type") == "text":
                text = part.get("text")
                if isinstance(text, str):
                    step_texts.append(text)
        if step_texts:
            chunks.insert(0, "".join(step_texts))

    return "".join(chunks).strip()


def _http_post_json(
    url     : str,
    headers : Mapping[str, str],
    body    : Mapping[str, Any],
    timeout : int = 35,
    opener  : Callable[..., Any] = urlopen,
) -> dict[str, Any]:
    encoded = json.dumps(body, ensure_ascii=False).encode("utf-8")
    req = Request(url, data=encoded, headers=dict(headers), method="POST")
    try:
        with opener(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return json.loads(raw)
    except HTTPError as exc:
        detail = ""
        try:
            detail = exc.read().decode("utf-8", errors="replace")[:300]
        except Exception:
            pass
        if exc.code in (401, 403):
            raise VigiaError("La API Key de Gemini es inválida o no tiene permisos.") from exc
        if exc.code == 429:
            raise VigiaError("Se alcanzó el límite o cuota de la API de Gemini (HTTP 429).") from exc
        if exc.code in (500, 502, 503, 504):
            raise GeminiUnavailableError(f"Modelo temporalmente no disponible (HTTP {exc.code}): {detail}") from exc
        raise VigiaError(f"Error de la API de Gemini (HTTP {exc.code}): {detail}") from exc
    except TimeoutError as exc:
        raise GeminiUnavailableError("La API de Gemini tardó demasiado en responder (timeout).") from exc
    except URLError as exc:
        raise VigiaError(f"No se pudo conectar con la API de Gemini: {exc.reason}") from exc
    except json.JSONDecodeError as exc:
        raise VigiaError("La API de Gemini devolvió una respuesta no JSON.") from exc


def _fallback_models_for(primary: str) -> tuple[str, ...]:
    """Orden de modelos a intentar si el principal sufre un pico temporal (HTTP 503)."""
    order = [primary]
    for candidate in ("gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-4-hydrogen"):
        if candidate not in order:
            order.append(candidate)
    return tuple(order)


def _post_gemini_with_fallback(
    primary_model : str,
    api_key       : str,
    body_template : Mapping[str, Any],
    *,
    timeout       : int                 = 35,
    opener        : Callable[..., Any]  = urlopen,
) -> tuple[dict[str, Any], str]:
    last_exc: Exception | None = None
    for model_name in _fallback_models_for(primary_model):
        try:
            response = _http_post_json(
                GEMINI_INTERACTIONS_URL,
                headers={
                    "Content-Type"   : "application/json",
                    "x-goog-api-key" : api_key,
                },
                body={**body_template, "model": model_name},
                timeout=timeout,
                opener=opener,
            )
            return (response, model_name)
        except GeminiUnavailableError as exc:
            last_exc = exc
            continue
    assert last_exc is not None
    raise last_exc


def classify_email_with_gemini(
    email           : EmailItem,
    config          : VigiaConfig,
    api_key         : str,
    known_companies : frozenset[str] = frozenset(),
    opener          : Callable[..., Any] = urlopen,
) -> ClassificationResult:
    """Clasifica un correo usando la API nativa Gemini Interactions con salida JSON estricta."""
    if not api_key:
        raise VigiaError("Falta la API Key de Gemini.")

    companies_hint = ", ".join(sorted(known_companies)[:30]) if known_companies else "(ninguna cargada)"
    rejection_rule = (
        "Los correos de rechazo de una postulación SÍ se consideran relevantes (urgencia baja)."
        if config.notify_rejections
        else "Los rechazos automáticos de postulaciones NO ameritan notificación por Discord (relevante=false)."
    )

    system_instruction = (
        "Eres el vigía de correo de El Chambatron. Evalúa si un correo entrante es relevante "
        "para notificar al usuario por Discord.\n"
        f"Criterios del usuario: {config.custom_instructions}\n"
        f"Regla sobre rechazos: {rejection_rule}\n"
        f"Empresas actualmente en seguimiento del usuario: {companies_hint}\n"
        "Sé estricto contra ruido: promociones, digests automáticos de ofertas genéricas, "
        "alertas de marketing o confirmaciones triviales deben marcarse como relevante=false. "
        "Si es relevante, redacta un resumen breve y claro en español y una acción sugerida concreta."
    )

    email_prompt = (
        f"Remitente: {email.sender_name} <{email.sender}>\n"
        f"Fecha UTC: {email.received_at}\n"
        f"Masivo/Lista: {'sí' if email.is_bulk else 'no'}\n"
        f"Asunto: {email.subject}\n\n"
        f"Cuerpo:\n{email.body_text or '(Sin texto legible)'}"
    )

    request_body: dict[str, Any] = {
        "store"              : False,
        "system_instruction" : system_instruction,
        "input"              : email_prompt,
        "response_format"    : {
            "type"      : "text",
            "mime_type" : "application/json",
            "schema"    : CLASSIFICATION_SCHEMA,
        },
    }

    response, _ = _post_gemini_with_fallback(
        config.gemini_model,
        api_key,
        request_body,
        opener=opener,
    )

    text_out = _extract_interaction_text(response)
    if not text_out:
        raise VigiaError("Gemini no devolvió texto en la respuesta de clasificación.")

    try:
        parsed = json.loads(text_out)
    except json.JSONDecodeError as exc:
        raise VigiaError(f"Gemini devolvió JSON inválido: {text_out[:180]}") from exc

    return ClassificationResult(
        relevante       = bool(parsed.get("relevante", False)),
        categoria       = str(parsed.get("categoria") or "irrelevante").strip(),
        urgencia        = str(parsed.get("urgencia") or "baja").strip().lower(),
        empresa         = str(parsed.get("empresa") or "").strip(),
        resumen         = str(parsed.get("resumen") or "").strip(),
        accion_sugerida = str(parsed.get("accion_sugerida") or "").strip(),
        motivo          = str(parsed.get("motivo") or "").strip(),
    )


def test_gemini_connection(
    config  : VigiaConfig,
    api_key : str,
    opener  : Callable[..., Any] = urlopen,
) -> dict[str, Any]:
    """Valida la API Key y el modelo seleccionado con una llamada mínima a Interactions API."""
    if not api_key:
        raise VigiaError("Ingresa tu Gemini API Key antes de probar la conexión.")

    response, used_model = _post_gemini_with_fallback(
        config.gemini_model,
        api_key,
        {
            "store" : False,
            "input" : "Responde solo con OK.",
        },
        timeout=25,
        opener=opener,
    )
    reply = _extract_interaction_text(response) or "OK"
    extra = (
        f" (respaldo automático: {config.gemini_model} estaba saturado)"
        if used_model != config.gemini_model
        else ""
    )
    return {
        "ok"      : True,
        "model"   : used_model,
        "reply"   : reply[:80],
        "message" : f"Conexión con Gemini ({used_model}) exitosa{extra}.",
    }
# endregion Gemini Interactions API Client


# region Discord Webhook Client
DISCORD_URGENCY_COLORS: dict[str, int] = {
    "alta"  : 0xFF5A5F,
    "media" : 0xF5C451,
    "baja"  : 0x5FE0B4,
}


def validate_discord_webhook_url(raw_url: str) -> str:
    """Valida que la URL sea un Webhook HTTPS oficial de Discord."""
    url = raw_url.strip()
    if not url:
        raise VigiaError("Falta la URL del Webhook de Discord.")
    if not any(url.startswith(prefix) for prefix in DISCORD_WEBHOOK_PREFIXES):
        raise VigiaError(
            "La URL del Webhook debe empezar con https://discord.com/api/webhooks/."
        )
    return url


def build_discord_alert_payload(
    email   : EmailItem,
    result  : ClassificationResult,
    mention : str = "",
) -> dict[str, Any]:
    """Construye un payload de Discord con embed coloreado por urgencia."""
    urgency = (result.urgencia or "media").lower()
    urgencia_label = urgency.upper()
    categoria_label = result.categoria.replace("_", " ").capitalize()
    empresa_label = result.empresa or email.sender_name or email.sender
    sender_display = f"{email.sender_name} <{email.sender}>" if email.sender_name else email.sender

    fields: list[dict[str, Any]] = [
        {"name": "De", "value": sender_display[:1024], "inline": True},
        {"name": "Asunto", "value": email.subject[:1024], "inline": False},
    ]
    if result.accion_sugerida:
        fields.append(
            {
                "name"   : "👉 Acción sugerida",
                "value"  : result.accion_sugerida[:1024],
                "inline" : False,
            }
        )

    embed: dict[str, Any] = {
        "title"       : f"🔔 [{urgencia_label}] {categoria_label} — {empresa_label}"[:256],
        "description" : (result.resumen or "Correo relevante detectado.")[:4096],
        "color"       : DISCORD_URGENCY_COLORS.get(urgency, 0x9FD0FF),
        "fields"      : fields,
        "footer"      : {"text": "El Chambatron · Vigía de correo"},
    }
    if email.received_at:
        embed["timestamp"] = email.received_at

    payload: dict[str, Any] = {
        "username" : "El Chambatron · Vigía",
        "embeds"   : [embed],
    }
    cleaned_mention = _normalize_discord_mention(mention)
    if cleaned_mention:
        payload["content"] = cleaned_mention
    return payload


def send_discord_webhook(
    webhook_url : str,
    payload     : Mapping[str, Any],
    opener      : Callable[..., Any] = urlopen,
) -> dict[str, Any]:
    """Envía un mensaje o embed a Discord vía Webhook HTTPS."""
    url = validate_discord_webhook_url(webhook_url)
    encoded = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = Request(
        url,
        data=encoded,
        headers={
            "Content-Type" : "application/json",
            "User-Agent"   : DISCORD_USER_AGENT,
        },
        method="POST",
    )
    try:
        with opener(req, timeout=20) as resp:
            status_code = getattr(resp, "status", 204)
            _ = resp.read()
            if status_code not in (200, 201, 204):
                raise VigiaError(f"Discord respondió estado inesperado HTTP {status_code}.")
            return {
                "ok"      : True,
                "status"  : status_code,
                "message" : "Alerta enviada a Discord correctamente.",
            }
    except VigiaError:
        raise
    except HTTPError as exc:
        detail = ""
        try:
            detail = exc.read().decode("utf-8", errors="replace")[:200]
        except Exception:
            pass
        if exc.code in (401, 403, 404):
            raise VigiaError("El Webhook de Discord es inválido o fue eliminado (revisa la URL).") from exc
        if exc.code == 429:
            raise VigiaError("Discord limitó temporalmente los envíos del Webhook (HTTP 429).") from exc
        raise VigiaError(f"Discord respondió HTTP {exc.code}: {detail}") from exc
    except URLError as exc:
        raise VigiaError(f"No se pudo conectar con Discord: {exc.reason}") from exc


def send_discord_test_message(
    webhook_url : str,
    mention     : str = "",
    opener      : Callable[..., Any] = urlopen,
) -> dict[str, Any]:
    """Envía un embed de prueba al Webhook de Discord configurado."""
    payload: dict[str, Any] = {
        "username" : "El Chambatron · Vigía",
        "embeds"   : [
            {
                "title"       : "🔔 Prueba de conexión — El Chambatron Vigía",
                "description" : "Tu Webhook de Discord está conectado. Aquí recibirás alertas de correos relevantes con resumen y acción sugerida.",
                "color"       : 0xDAFA9C,
                "footer"      : {"text": "El Chambatron · Vigía de correo"},
            }
        ],
    }
    cleaned_mention = _normalize_discord_mention(mention)
    if cleaned_mention:
        payload["content"] = cleaned_mention
    return send_discord_webhook(webhook_url, payload, opener=opener)
# endregion Discord Webhook Client


# region Orchestration & Quiet Hours
def is_in_quiet_hours(config: VigiaConfig, local_now: datetime | None = None) -> bool:
    """Retorna True si la hora local está dentro de la ventana silenciosa configurada."""
    if not config.quiet_hours_enabled:
        return False
    now = local_now or datetime.now()
    current_minutes = now.hour * 60 + now.minute
    start_h, start_m = (int(part) for part in config.quiet_start.split(":"))
    end_h, end_m = (int(part) for part in config.quiet_end.split(":"))
    start_total = start_h * 60 + start_m
    end_total = end_h * 60 + end_m

    if start_total == end_total:
        return False
    if start_total < end_total:
        return start_total <= current_minutes < end_total
    return current_minutes >= start_total or current_minutes < end_total


def run_once(
    paths           : VigiaPaths,
    *,
    force           : bool                                   = False,
    now_fn          : Callable[[], datetime]                 = _utc_now,
    local_now_fn    : Callable[[], datetime]                 = datetime.now,
    fetch_fn        : Callable[..., tuple[list[EmailItem], int]] = fetch_recent_emails,
    classify_fn     : Callable[..., ClassificationResult]    = classify_email_with_gemini,
    notify_fn       : Callable[..., dict[str, Any]]          = send_discord_webhook,
) -> RunSummary:
    """Ejecuta una vuelta completa: IMAP -> pre-filtro -> Gemini -> Discord -> estado."""
    started_at = now_fn().isoformat()
    summary = RunSummary(ran_at=started_at)

    with acquire_run_lock(paths.lock_file, non_blocking=True) as locked:
        if not locked:
            summary.skipped_reason = "ya hay otra revisión en curso"
            return summary

        config = load_config(paths)
        secrets = load_secrets(paths)
        state = load_state(paths)

        if not force and not config.enabled:
            summary.skipped_reason = "vigía desactivado"
            return summary

        missing: list[str] = []
        if not config.imap_user or not secrets.imap_password:
            missing.append("cuenta de Gmail")
        if not secrets.gemini_api_key:
            missing.append("Gemini API Key")
        if not secrets.discord_webhook_url:
            missing.append("Webhook de Discord")

        if missing:
            error_msg = f"Faltan datos para ejecutar el vigía: {', '.join(missing)}."
            summary.ok = False
            summary.errors.append(error_msg)
            state["last_run_at"] = started_at
            state["last_status"] = "missing_config"
            state["last_error"] = error_msg
            state["last_summary"] = summary.to_dict()
            save_state(paths, state)
            return summary

        seen_list: list[str] = list(state.get("seen_ids", []))
        seen_set: set[str] = set(seen_list)
        recent_alerts: list[dict[str, Any]] = list(state.get("recent_alerts", []))
        recent_decisions: list[dict[str, Any]] = list(state.get("recent_decisions", []))
        known_companies = load_known_companies(paths.personal_dir)

        try:
            emails, total_recent = fetch_fn(config, secrets.imap_password, seen_set, now_fn=now_fn)
        except Exception as exc:
            error_msg = str(exc)
            summary.ok = False
            summary.errors.append(error_msg)
            state["last_run_at"] = started_at
            state["last_status"] = "error"
            state["last_error"] = error_msg
            state["last_summary"] = summary.to_dict()
            save_state(paths, state)
            return summary

        summary.fetched = total_recent
        summary.unseen = len(emails)
        quiet_now = is_in_quiet_hours(config, local_now_fn())

        def _mark_seen(item: EmailItem) -> None:
            for marker in (item.message_id, f"uid:{config.imap_folder}:{item.uid}"):
                if marker not in seen_set:
                    seen_set.add(marker)
                    seen_list.append(marker)

        def _log_decision(item: EmailItem, outcome: str, categoria: str, reason: str) -> None:
            recent_decisions.insert(
                0,
                {
                    "detected_at" : started_at,
                    "sender"      : item.sender,
                    "subject"     : item.subject[:140],
                    "outcome"     : outcome,
                    "categoria"   : categoria,
                    "reason"      : reason[:220],
                },
            )

        for item in emails:
            pf = prefilter_email(item, config, known_companies)
            if not pf.passes:
                summary.prefiltered_out += 1
                _log_decision(item, "prefiltered", "descartado", f"Pre-filtro: {pf.reason}")
                _mark_seen(item)
                continue

            try:
                result = classify_fn(item, config, secrets.gemini_api_key, known_companies=known_companies)
            except Exception as exc:
                # No marcamos como visto si falló Gemini (por ej. cuota o red temporal) para reintentar luego
                summary.ok = False
                summary.errors.append(f"Gemini ({item.subject[:50]}): {exc}")
                _log_decision(item, "error", "error_gemini", str(exc))
                continue

            summary.classified += 1
            if not result.relevante:
                _log_decision(
                    item,
                    "irrelevant",
                    result.categoria,
                    result.motivo or result.resumen or "Gemini lo clasificó como no relevante.",
                )
                _mark_seen(item)
                continue

            summary.relevant += 1
            notified = False
            notify_error = ""

            if quiet_now and result.urgencia != "alta":
                summary.quiet_suppressed += 1
                _log_decision(item, "quiet_suppressed", result.categoria, "Silenciado por horario nocturno.")
            else:
                try:
                    discord_payload = build_discord_alert_payload(item, result, mention=config.discord_mention)
                    notify_fn(secrets.discord_webhook_url, discord_payload)
                    notified = True
                    summary.notified += 1
                    _log_decision(item, "notified", result.categoria, result.motivo or result.resumen)
                except Exception as exc:
                    summary.ok = False
                    notify_error = str(exc)
                    summary.errors.append(f"Discord ({item.subject[:50]}): {exc}")
                    _log_decision(item, "error", result.categoria, f"Error Discord: {exc}")

            alert_record: dict[str, Any] = {
                "id"              : item.message_id,
                "detected_at"     : started_at,
                "received_at"     : item.received_at,
                "sender"          : item.sender,
                "sender_name"     : item.sender_name,
                "subject"         : item.subject,
                "categoria"       : result.categoria,
                "urgencia"        : result.urgencia,
                "empresa"         : result.empresa,
                "resumen"         : result.resumen,
                "accion_sugerida" : result.accion_sugerida,
                "motivo"          : result.motivo,
                "notified"        : notified,
                "notify_error"    : notify_error,
            }
            recent_alerts.insert(0, alert_record)

            # Solo marcar como visto si se notificó o se silenció por horario (si falló Discord, reintentar)
            if notified or (quiet_now and result.urgencia != "alta"):
                _mark_seen(item)

        state["seen_ids"] = seen_list[-MAX_SEEN_IDS:]
        state["recent_alerts"] = recent_alerts[:MAX_RECENT_ALERTS]
        state["recent_decisions"] = recent_decisions[:MAX_RECENT_DECISIONS]
        state["last_run_at"] = started_at
        state["last_status"] = "ok" if summary.ok else "error"
        state["last_error"] = "; ".join(summary.errors)
        state["last_summary"] = summary.to_dict()
        save_state(paths, state)
        return summary
# endregion Orchestration & Quiet Hours


# region Systemd User Service & Cron Integration
def systemd_user_dir() -> Path:
    return Path.home() / ".config" / "systemd" / "user"


def render_systemd_units(
    personal_dir     : Path,
    interval_minutes : int  = 15,
    script_path      : Path = Path(__file__).resolve(),
    python_bin       : str  = sys.executable,
) -> tuple[str, str]:
    """Genera el contenido de las unidades .service y .timer de systemd --user."""
    interval = _clamp_int(interval_minutes, 1, 1440, 15)
    service_text = (
        "[Unit]\n"
        "Description=El Chambatron — Vigía de correo (IMAP + Gemini + Discord)\n"
        "After=network-online.target\n"
        "Wants=network-online.target\n\n"
        "[Service]\n"
        "Type=oneshot\n"
        f"Environment=CHAMBATRON_PERSONAL_DIR={personal_dir.resolve()}\n"
        f'ExecStart="{python_bin}" "{script_path.resolve()}" --once\n'
    )
    timer_text = (
        "[Unit]\n"
        "Description=Ejecutar Vigía de correo de El Chambatron periódicamente\n\n"
        "[Timer]\n"
        "OnBootSec=2min\n"
        "OnActiveSec=1min\n"
        f"OnUnitActiveSec={interval}min\n"
        "Persistent=true\n"
        f"Unit={SYSTEMD_UNIT_NAME}.service\n\n"
        "[Install]\n"
        "WantedBy=timers.target\n"
    )
    return (service_text, timer_text)


def cron_command_for(
    personal_dir     : Path,
    interval_minutes : int  = 15,
    script_path      : Path = Path(__file__).resolve(),
    python_bin       : str  = sys.executable,
) -> str:
    interval = _clamp_int(interval_minutes, 1, 59, 15)
    return (
        f'*/{interval} * * * * CHAMBATRON_PERSONAL_DIR="{personal_dir.resolve()}" '
        f'"{python_bin}" "{script_path.resolve()}" --once'
    )


def get_systemd_status(paths: VigiaPaths, interval_minutes: int = 15) -> dict[str, Any]:
    unit_dir = systemd_user_dir()
    service_file = unit_dir / f"{SYSTEMD_UNIT_NAME}.service"
    timer_file = unit_dir / f"{SYSTEMD_UNIT_NAME}.timer"
    installed = service_file.exists() and timer_file.exists()
    active = False
    systemctl_available = bool(shutil.which("systemctl"))

    if installed and systemctl_available:
        try:
            proc = subprocess.run(
                ["systemctl", "--user", "is-active", f"{SYSTEMD_UNIT_NAME}.timer"],
                capture_output=True,
                text=True,
                timeout=4,
                check=False,
            )
            active = proc.returncode == 0 and proc.stdout.strip() == "active"
        except Exception:
            active = False

    return {
        "available"    : systemctl_available,
        "installed"    : installed,
        "active"       : active,
        "service_path" : str(service_file),
        "timer_path"   : str(timer_file),
        "cron_line"    : cron_command_for(paths.personal_dir, interval_minutes),
    }


def install_systemd_timer(paths: VigiaPaths, interval_minutes: int = 15) -> dict[str, Any]:
    unit_dir = systemd_user_dir()
    unit_dir.mkdir(parents=True, exist_ok=True)
    service_file = unit_dir / f"{SYSTEMD_UNIT_NAME}.service"
    timer_file = unit_dir / f"{SYSTEMD_UNIT_NAME}.timer"

    service_text, timer_text = render_systemd_units(paths.personal_dir, interval_minutes)
    service_file.write_text(service_text, encoding="utf-8")
    timer_file.write_text(timer_text, encoding="utf-8")

    activated = False
    note = "Unidades creadas en ~/.config/systemd/user/."
    if shutil.which("systemctl"):
        try:
            subprocess.run(["systemctl", "--user", "daemon-reload"], capture_output=True, timeout=6, check=False)
            enable_proc = subprocess.run(
                ["systemctl", "--user", "enable", "--now", f"{SYSTEMD_UNIT_NAME}.timer"],
                capture_output=True,
                text=True,
                timeout=6,
                check=False,
            )
            if enable_proc.returncode == 0:
                activated = True
                note = f"Timer systemd activado cada {interval_minutes} min (seguirá corriendo al cerrar el navegador)."
            else:
                err = (enable_proc.stderr or enable_proc.stdout or "").strip()
                note = f"Unidades escritas, pero systemctl --user no pudo activarlas aquí ({err})."
        except Exception as exc:
            note = f"Unidades escritas, pero falló systemctl --user: {exc}"

    return {
        "ok"        : True,
        "installed" : True,
        "active"    : activated,
        "message"   : note,
        "status"    : get_systemd_status(paths, interval_minutes),
    }


def uninstall_systemd_timer(paths: VigiaPaths) -> dict[str, Any]:
    unit_dir = systemd_user_dir()
    service_file = unit_dir / f"{SYSTEMD_UNIT_NAME}.service"
    timer_file = unit_dir / f"{SYSTEMD_UNIT_NAME}.timer"

    if shutil.which("systemctl"):
        try:
            subprocess.run(
                ["systemctl", "--user", "disable", "--now", f"{SYSTEMD_UNIT_NAME}.timer"],
                capture_output=True,
                timeout=6,
                check=False,
            )
        except Exception:
            pass

    service_file.unlink(missing_ok=True)
    timer_file.unlink(missing_ok=True)

    if shutil.which("systemctl"):
        try:
            subprocess.run(["systemctl", "--user", "daemon-reload"], capture_output=True, timeout=6, check=False)
        except Exception:
            pass

    return {
        "ok"        : True,
        "installed" : False,
        "active"    : False,
        "message"   : "Servicio y timer systemd del Vigía desinstalados.",
        "status"    : get_systemd_status(paths),
    }
# endregion Systemd User Service & Cron Integration


# region CLI
def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Vigía de correo de El Chambatron (IMAP solo lectura + Gemini + Discord Webhook)."
    )
    parser.add_argument(
        "--personal-dir",
        type=Path,
        default=None,
        help="Ruta a la carpeta personal (por defecto ../datos_personales o CHAMBATRON_PERSONAL_DIR).",
    )
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--once", action="store_true", help="Ejecuta una revisión del correo y termina.")
    group.add_argument("--force-once", action="store_true", help="Ejecuta una revisión aunque esté pausado.")
    group.add_argument("--loop", action="store_true", help="Mantiene el vigía corriendo en bucle.")
    group.add_argument("--status", action="store_true", help="Muestra configuración, estado y timer systemd.")
    group.add_argument("--test-imap", action="store_true", help="Prueba la conexión IMAP solo lectura.")
    group.add_argument("--test-gemini", action="store_true", help="Prueba la conexión con Gemini API.")
    group.add_argument("--test-discord", action="store_true", help="Envía una alerta de prueba a Discord.")
    group.add_argument("--install-systemd", action="store_true", help="Instala y activa el timer systemd --user.")
    group.add_argument("--uninstall-systemd", action="store_true", help="Desinstala el timer systemd --user.")
    return parser


def main(argv: list[str] | None = None) -> int:
    args = build_arg_parser().parse_args(argv)
    personal_dir = args.personal_dir or resolve_personal_dir()
    paths = VigiaPaths.from_personal_dir(personal_dir)
    config = load_config(paths)
    secrets = load_secrets(paths)

    try:
        if args.status:
            payload = {
                "config"  : config.to_dict(),
                "secrets" : secrets.status_dict(),
                "state"   : load_state(paths),
                "systemd" : get_systemd_status(paths, config.interval_minutes),
            }
            print(json.dumps(payload, ensure_ascii=False, indent=2))
            return 0

        if args.test_imap:
            print(json.dumps(test_imap_connection(config, secrets.imap_password), ensure_ascii=False, indent=2))
            return 0

        if args.test_gemini:
            print(json.dumps(test_gemini_connection(config, secrets.gemini_api_key), ensure_ascii=False, indent=2))
            return 0

        if args.test_discord:
            res = send_discord_test_message(
                secrets.discord_webhook_url,
                mention=config.discord_mention,
            )
            print(json.dumps(res, ensure_ascii=False, indent=2))
            return 0

        if args.install_systemd:
            print(json.dumps(install_systemd_timer(paths, config.interval_minutes), ensure_ascii=False, indent=2))
            return 0

        if args.uninstall_systemd:
            print(json.dumps(uninstall_systemd_timer(paths), ensure_ascii=False, indent=2))
            return 0

        if args.loop:
            print(f"Vigía de El Chambatron iniciado (carpeta: {paths.personal_dir}). Ctrl+C para detener.", flush=True)
            while True:
                cfg = load_config(paths)
                result = run_once(paths, force=False)
                print(json.dumps(result.to_dict(), ensure_ascii=False), flush=True)
                time.sleep(max(60, cfg.interval_minutes * 60))

        # Por defecto (--once o --force-once)
        result = run_once(paths, force=bool(args.force_once))
        print(json.dumps(result.to_dict(), ensure_ascii=False, indent=2))
        return 0 if result.ok else 1
    except VigiaError as exc:
        print(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False, indent=2), file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        return 0


if __name__ == "__main__":
    raise SystemExit(main())
# endregion CLI
