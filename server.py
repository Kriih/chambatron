#!/usr/bin/env python3
"""Servidor local ligero (sin dependencias) para El Chambatron.

Sirve los archivos estáticos de la carpeta del repositorio y gestiona los datos
personales/acumulados en una carpeta externa (por defecto ``../datos_personales``),
creándola automáticamente si aún no existe.

Endpoints JSON expuestos:
  - GET  /api/ofertas               -> lee ofertas acumuladas (locales e internacionales) desde ../datos_personales/
  - GET  /api/empresas              -> combina data/empresas.json (demo) con ../datos_personales/empresas.json
  - GET  /api/preferencias          -> lee ../datos_personales/preferencias.json
  - POST /api/preferencias          -> guarda ../datos_personales/preferencias.json de forma atómica
  - GET  /api/data-files            -> lista los JSON de ofertas en ../datos_personales/ y data/
  - GET  /api/personal-data/<name>  -> sirve de forma segura un JSON de ofertas desde ../datos_personales/
  - GET  /api/vigia                 -> lee configuración (sin secretos), estado y timer del vigía de correo
  - POST /api/vigia/config          -> guarda configuración y credenciales (0600) del vigía de correo
  - POST /api/vigia/run             -> ejecuta una revisión manual inmediata del correo
  - POST /api/vigia/test            -> prueba IMAP, Gemini API o Discord (Webhook)
  - POST /api/vigia/connect-gmail   -> prueba y guarda conexión de Gmail en solo lectura (flujo guiado)
  - POST /api/vigia/disconnect-email -> desconecta y borra las credenciales de correo guardadas
  - POST /api/vigia/systemd         -> instala o desinstala el timer systemd --user
  - POST /api/vigia/clear-alerts    -> limpia el historial visual de alertas recientes
"""

from __future__ import annotations

# region Imports
from collections.abc import Mapping
from dataclasses import dataclass
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import socket
import threading
from typing import Any, override
from urllib.parse import unquote

import vigia
# endregion Imports

# region Configuration
BASE_DIR             = Path(__file__).resolve().parent
DEFAULT_HOST         = "localhost"
DEFAULT_PORT         = 4100
DEFAULT_PERSONAL_DIR = "datos_personales"
PERSONAL_DATA_PREFIX = "/api/personal-data/"

STARTER_LOCAL_OFFERS: dict[str, Any] = {
    "version"        : "1.1",
    "actualizado_en" : "",
    "descripcion"    : "Listado acumulativo de ofertas nacionales del usuario.",
    "ofertas"        : [],
}

STARTER_INTL_OFFERS: dict[str, Any] = {
    "version"        : "1.0",
    "alcance"        : "internacional",
    "actualizado_en" : "",
    "descripcion"    : "Listado acumulativo de ofertas internacionales del usuario.",
    "ofertas"        : [],
}

STARTER_EMPRESAS: dict[str, Any] = {
    "version"        : "1.0",
    "actualizado_en" : "",
    "nota"           : "Registro acumulativo de empresas del usuario.",
    "empresas"       : [],
}


@dataclass(frozen=True, slots=True)
class ServerConfig:
    """Configuración inmutable de rutas y red para el servidor local."""

    base_dir          : Path
    data_dir          : Path
    personal_dir      : Path
    prefs_file        : Path
    empresas_file     : Path
    demo_empresas     : Path
    local_offers_file : Path
    intl_offers_file  : Path
    host              : str
    port              : int

    @classmethod
    def from_env(cls, base_dir: Path = BASE_DIR) -> ServerConfig:
        """Construye la configuración leyendo rutas y red desde variables de entorno."""
        data_dir = base_dir / "data"
        env_personal = os.environ.get("CHAMBATRON_PERSONAL_DIR", "").strip()
        personal_dir = (
            Path(env_personal).expanduser().resolve()
            if env_personal
            else (base_dir.parent / DEFAULT_PERSONAL_DIR).resolve()
        )
        return cls(
            base_dir          = base_dir,
            data_dir          = data_dir,
            personal_dir      = personal_dir,
            prefs_file        = personal_dir / "preferencias.json",
            empresas_file     = personal_dir / "empresas.json",
            demo_empresas     = data_dir / "empresas.json",
            local_offers_file = personal_dir / "ofertas.acumuladas.json",
            intl_offers_file  = personal_dir / "ofertas.internacionales.json",
            host              = os.environ.get("HOST", DEFAULT_HOST),
            port              = int(os.environ.get("PORT", str(DEFAULT_PORT))),
        )
# endregion Configuration


# region File Helpers
def read_json_file(path: Path) -> Any:
    """Lee y decodifica un archivo JSON en UTF-8."""
    return json.loads(path.read_text(encoding="utf-8"))


def write_json_atomic(path: Path, payload: Mapping[str, Any]) -> None:
    """Escribe un objeto JSON de forma atómica usando un archivo temporal."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_file = path.with_suffix(".json.tmp")
    serialized = json.dumps(payload, ensure_ascii=False, indent=2) + "\n"
    tmp_file.write_text(serialized, encoding="utf-8")
    tmp_file.replace(path)


def ensure_personal_data_dir(config: ServerConfig) -> bool:
    """Asegura que exista la carpeta externa personal y sus archivos acumulativos base.

    Retorna ``True`` si la carpeta fue creada en esta llamada y ``False`` si ya existía.
    Nunca sobrescribe archivos existentes.
    """
    created = not config.personal_dir.exists()
    config.personal_dir.mkdir(parents=True, exist_ok=True)

    starter_files: tuple[tuple[Path, Mapping[str, Any]], ...] = (
        (config.local_offers_file, STARTER_LOCAL_OFFERS),
        (config.intl_offers_file, STARTER_INTL_OFFERS),
        (config.empresas_file, STARTER_EMPRESAS),
    )
    for target, template in starter_files:
        if not target.exists():
            write_json_atomic(target, template)

    return created


def read_offers_payload(path: Path, fallback: Mapping[str, Any]) -> Mapping[str, Any]:
    """Lee un archivo de ofertas acumulado o devuelve el esquema base vacío."""
    if not path.exists():
        return dict(fallback)
    parsed = read_json_file(path)
    if isinstance(parsed, dict):
        return parsed
    if isinstance(parsed, list):
        return {"ofertas": parsed}
    return dict(fallback)


def _normalize_company_key(raw: str) -> str:
    return " ".join(raw.strip().lower().split())


def merge_companies_payloads(
    demo_path     : Path,
    personal_path : Path,
) -> dict[str, Any] | None:
    """Combina empresas demo con empresas acumuladas del usuario (priorizando las personales)."""
    sources: list[Path] = [path for path in (demo_path, personal_path) if path.exists()]
    if not sources:
        return None

    merged: dict[str, dict[str, Any]] = {}
    order: list[str] = []
    meta: dict[str, Any] = {
        "version"        : "1.0",
        "actualizado_en" : "",
        "nota"           : "Registro combinado de empresas.",
    }

    for path in sources:
        parsed = read_json_file(path)
        if isinstance(parsed, dict):
            if parsed.get("actualizado_en"):
                meta["actualizado_en"] = parsed["actualizado_en"]
            entries = parsed.get("empresas", [])
        elif isinstance(parsed, list):
            entries = parsed
        else:
            entries = []

        for entry in entries:
            if not isinstance(entry, dict):
                continue
            raw_key = str(entry.get("id") or entry.get("nombre") or "")
            key = _normalize_company_key(raw_key)
            if not key:
                continue
            if key not in merged:
                order.append(key)
            merged[key] = entry

    return {
        **meta,
        "empresas" : [merged[k] for k in order],
    }


def _is_offer_json_filename(name: str) -> bool:
    if not name.endswith(".json"):
        return False
    if name in {"empresas.json", "preferencias.json"}:
        return False
    if name.startswith(("perfil.", "vigia.")):
        return False
    return True


def list_offer_data_files(
    data_dir     : Path,
    personal_dir : Path | None = None,
) -> list[dict[str, str]]:
    """Retorna metadatos de archivos JSON de ofertas en la carpeta personal y en ``data_dir``."""
    files: list[dict[str, str]] = []

    if personal_dir is not None and personal_dir.exists():
        for path in sorted(personal_dir.glob("*.json")):
            if not _is_offer_json_filename(path.name):
                continue
            files.append(
                {
                    "name"   : path.name,
                    "url"    : f"{PERSONAL_DATA_PREFIX}{path.name}",
                    "source" : "personal",
                }
            )

    if data_dir.exists():
        for path in sorted(data_dir.glob("*.json")):
            if not _is_offer_json_filename(path.name):
                continue
            files.append(
                {
                    "name"   : path.name,
                    "url"    : f"/data/{path.name}",
                    "source" : "demo",
                }
            )

    return files


def resolve_safe_personal_json(personal_dir: Path, raw_name: str) -> Path | None:
    """Valida y resuelve un nombre de archivo JSON dentro de ``personal_dir`` sin traversal."""
    decoded = unquote(raw_name).strip()
    if not decoded or "/" in decoded or "\\" in decoded or ".." in decoded:
        return None
    if Path(decoded).name != decoded or not _is_offer_json_filename(decoded):
        return None

    root = personal_dir.resolve()
    candidate = (root / decoded).resolve()
    if candidate.parent != root or not candidate.is_file():
        return None
    return candidate


def parse_content_length(raw_value: str | None) -> int:
    """Valida y convierte el encabezado Content-Length a un entero no negativo."""
    if raw_value is None:
        return 0
    length = int(raw_value)
    if length < 0:
        raise ValueError("Content-Length no puede ser negativo.")
    return length
# endregion File Helpers


# region Vigía Background Scheduler
class VigiaScheduler:
    """Planificador en segundo plano que ejecuta el vigía cada N minutos mientras server.py vive."""

    def __init__(self, personal_dir: Path) -> None:
        self._paths       : vigia.VigiaPaths = vigia.VigiaPaths.from_personal_dir(personal_dir)
        self._stop_event  : threading.Event  = threading.Event()
        self._wake_event  : threading.Event  = threading.Event()
        self._thread      : threading.Thread | None = None

    def start(self) -> None:
        if self._thread is not None and self._thread.is_alive():
            return
        self._stop_event.clear()
        self._thread = threading.Thread(
            target=self._run_loop,
            name="chambatron-vigia-scheduler",
            daemon=True,
        )
        self._thread.start()

    def notify_config_changed(self) -> None:
        self._wake_event.set()

    def stop(self) -> None:
        self._stop_event.set()
        self._wake_event.set()
        if self._thread is not None:
            self._thread.join(timeout=3)
            self._thread = None

    def _run_loop(self) -> None:
        while not self._stop_event.is_set():
            cfg = vigia.load_config(self._paths)
            if cfg.enabled:
                try:
                    summary = vigia.run_once(self._paths, force=False)
                    if summary.notified or summary.errors:
                        print(
                            f"[Vigía] revisados={summary.unseen} relevantes={summary.relevant} "
                            f"notificados={summary.notified} errores={len(summary.errors)}",
                            flush=True,
                        )
                except Exception as exc:
                    print(f"[Vigía] error inesperado en hilo de fondo: {exc}", flush=True)

            wait_seconds = max(60, cfg.interval_minutes * 60)
            self._wake_event.clear()
            self._wake_event.wait(timeout=wait_seconds)
# endregion Vigía Background Scheduler


# region HTTP Server
class ChambatronHandler(SimpleHTTPRequestHandler):
    """Manejador HTTP para archivos estáticos y endpoints JSON locales."""

    config    : ServerConfig          = ServerConfig.from_env()
    scheduler : VigiaScheduler | None = None

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, directory=str(self.config.base_dir), **kwargs)

    @override
    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _send_json(self, status: int, payload: Mapping[str, Any]) -> None:
        body = json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _serve_json_file(self, path: Path, response_key: str) -> None:
        """Lee un archivo JSON local y responde con el formato estándar de la API."""
        if not path.exists():
            self._send_json(
                404,
                {
                    "ok"     : False,
                    "exists" : False,
                },
            )
            return

        try:
            data = read_json_file(path)
        except Exception as exc:
            self._send_json(
                500,
                {
                    "ok"    : False,
                    "error" : str(exc),
                },
            )
            return

        self._send_json(
            200,
            {
                "ok"         : True,
                "exists"     : True,
                response_key : data,
            },
        )

    def _handle_ofertas(self) -> None:
        try:
            local_data = read_offers_payload(
                self.config.local_offers_file,
                STARTER_LOCAL_OFFERS,
            )
            intl_data = read_offers_payload(
                self.config.intl_offers_file,
                STARTER_INTL_OFFERS,
            )
        except Exception as exc:
            self._send_json(
                500,
                {
                    "ok"    : False,
                    "error" : str(exc),
                },
            )
            return

        self._send_json(
            200,
            {
                "ok"            : True,
                "personalDir"   : self.config.personal_dir.name,
                "local"         : local_data,
                "international" : intl_data,
            },
        )

    def _handle_empresas(self) -> None:
        try:
            merged = merge_companies_payloads(
                self.config.demo_empresas,
                self.config.empresas_file,
            )
        except Exception as exc:
            self._send_json(
                500,
                {
                    "ok"    : False,
                    "error" : str(exc),
                },
            )
            return

        if merged is None:
            self._send_json(
                404,
                {
                    "ok"     : False,
                    "exists" : False,
                },
            )
            return

        self._send_json(
            200,
            {
                "ok"     : True,
                "exists" : True,
                "data"   : merged,
            },
        )

    def _handle_data_files(self) -> None:
        try:
            files = list_offer_data_files(
                self.config.data_dir,
                self.config.personal_dir,
            )
        except Exception as exc:
            self._send_json(
                500,
                {
                    "ok"    : False,
                    "error" : str(exc),
                },
            )
            return

        self._send_json(
            200,
            {
                "ok"          : True,
                "personalDir" : self.config.personal_dir.name,
                "files"       : files,
            },
        )

    def _handle_personal_data_file(self, raw_name: str) -> None:
        target = resolve_safe_personal_json(self.config.personal_dir, raw_name)
        if target is None:
            self._send_json(
                404,
                {
                    "ok"    : False,
                    "error" : "Archivo no encontrado o no permitido.",
                },
            )
            return

        try:
            body = target.read_bytes()
        except Exception as exc:
            self._send_json(
                500,
                {
                    "ok"    : False,
                    "error" : str(exc),
                },
            )
            return

        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _read_json_request_body(self) -> dict[str, Any]:
        length = parse_content_length(self.headers.get("Content-Length"))
        if length == 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8")
        parsed = json.loads(raw)
        if not isinstance(parsed, dict):
            raise TypeError("El cuerpo debe ser un objeto JSON.")
        return parsed

    def _vigia_paths(self) -> vigia.VigiaPaths:
        return vigia.VigiaPaths.from_personal_dir(self.config.personal_dir)

    def _vigia_snapshot(self) -> dict[str, Any]:
        paths = self._vigia_paths()
        cfg = vigia.load_config(paths)
        secrets = vigia.load_secrets(paths)
        state = vigia.load_state(paths)
        email_connected = bool(cfg.imap_user and secrets.imap_password)
        return {
            "ok"               : True,
            "config"           : cfg.to_dict(),
            "secrets"          : secrets.status_dict(),
            "email_connected"  : email_connected,
            "masked_imap_user" : vigia.mask_email(cfg.imap_user) if cfg.imap_user else "",
            "state"            : state,
            "systemd"          : vigia.get_systemd_status(paths, cfg.interval_minutes),
            "models"           : list(vigia.SUPPORTED_GEMINI_MODELS),
        }

    def _handle_vigia_get(self) -> None:
        try:
            self._send_json(200, self._vigia_snapshot())
        except Exception as exc:
            self._send_json(500, {"ok": False, "error": str(exc)})

    def _handle_vigia_save_config(self, parsed: Mapping[str, Any]) -> None:
        paths = self._vigia_paths()
        raw_cfg = parsed.get("config") if isinstance(parsed.get("config"), Mapping) else parsed
        cfg = vigia.VigiaConfig.from_dict(raw_cfg)
        vigia.save_config(paths, cfg)

        raw_secrets = parsed.get("secrets")
        if isinstance(raw_secrets, Mapping):
            vigia.save_secrets(paths, raw_secrets)

        if self.scheduler is not None:
            self.scheduler.notify_config_changed()

        snapshot = self._vigia_snapshot()
        snapshot["message"] = "Configuración del Vigía guardada fuera del repositorio."
        self._send_json(200, snapshot)

    def _handle_vigia_run(self) -> None:
        paths = self._vigia_paths()
        summary = vigia.run_once(paths, force=True)
        snapshot = self._vigia_snapshot()
        snapshot["ok"] = summary.ok
        snapshot["summary"] = summary.to_dict()
        if summary.errors:
            snapshot["error"] = "; ".join(summary.errors)
        self._send_json(200 if summary.ok else 502, snapshot)

    def _handle_vigia_test(self, parsed: Mapping[str, Any]) -> None:
        target = str(parsed.get("target") or "").strip().lower()
        paths = self._vigia_paths()
        saved_cfg = vigia.load_config(paths)
        saved_secrets = vigia.load_secrets(paths)

        override_cfg = parsed.get("config")
        cfg = (
            vigia.VigiaConfig.from_dict({**saved_cfg.to_dict(), **override_cfg})
            if isinstance(override_cfg, Mapping)
            else saved_cfg
        )
        override_secrets = parsed.get("secrets") if isinstance(parsed.get("secrets"), Mapping) else {}
        imap_pw = str(override_secrets.get("imap_password") or "").strip() or saved_secrets.imap_password
        gemini_key = str(override_secrets.get("gemini_api_key") or "").strip() or saved_secrets.gemini_api_key
        discord_url = str(override_secrets.get("discord_webhook_url") or "").strip() or saved_secrets.discord_webhook_url

        try:
            if target == "imap":
                result = vigia.test_imap_connection(cfg, imap_pw)
            elif target == "gemini":
                result = vigia.test_gemini_connection(cfg, gemini_key)
            elif target == "discord":
                result = vigia.send_discord_test_message(
                    discord_url,
                    mention=cfg.discord_mention,
                )
            else:
                self._send_json(400, {"ok": False, "error": "Objetivo de prueba inválido (usa imap, gemini o discord)."})
                return
        except vigia.VigiaError as exc:
            self._send_json(400, {"ok": False, "error": str(exc)})
            return
        except Exception as exc:
            self._send_json(500, {"ok": False, "error": str(exc)})
            return

        self._send_json(200, result)

    def _handle_vigia_systemd(self, parsed: Mapping[str, Any]) -> None:
        action = str(parsed.get("action") or "").strip().lower()
        paths = self._vigia_paths()
        cfg = vigia.load_config(paths)
        if action == "install":
            result = vigia.install_systemd_timer(paths, cfg.interval_minutes)
        elif action == "uninstall":
            result = vigia.uninstall_systemd_timer(paths)
        else:
            self._send_json(400, {"ok": False, "error": "Acción inválida (usa install o uninstall)."})
            return
        self._send_json(200, result)

    def _handle_vigia_clear_alerts(self) -> None:
        paths = self._vigia_paths()
        state = vigia.load_state(paths)
        state["recent_alerts"] = []
        state["recent_decisions"] = []
        vigia.save_state(paths, state)
        self._send_json(200, self._vigia_snapshot())

    def _handle_vigia_reevaluate(self) -> None:
        paths = self._vigia_paths()
        vigia.reset_seen_preserving_notified(paths)
        summary = vigia.run_once(paths, force=True)
        snapshot = self._vigia_snapshot()
        snapshot["ok"] = summary.ok
        snapshot["summary"] = summary.to_dict()
        if summary.errors:
            snapshot["error"] = "; ".join(summary.errors)
        self._send_json(200 if summary.ok else 502, snapshot)

    def _handle_vigia_connect_gmail(self, parsed: Mapping[str, Any]) -> None:
        email_addr = str(parsed.get("email") or "").strip()
        app_password = str(parsed.get("app_password") or "")
        paths = self._vigia_paths()
        try:
            result = vigia.connect_gmail(paths, email_addr, app_password)
        except vigia.VigiaError as exc:
            self._send_json(400, {"ok": False, "error": str(exc)})
            return
        if self.scheduler is not None:
            self.scheduler.notify_config_changed()
        snapshot = self._vigia_snapshot()
        snapshot["message"] = result["message"]
        self._send_json(200, snapshot)

    def _handle_vigia_disconnect_email(self) -> None:
        paths = self._vigia_paths()
        result = vigia.disconnect_email(paths)
        if self.scheduler is not None:
            self.scheduler.notify_config_changed()
        snapshot = self._vigia_snapshot()
        snapshot["message"] = result["message"]
        self._send_json(200, snapshot)

    @override
    def do_GET(self) -> None:
        route = self.path.split("?", 1)[0]

        if route == "/api/ofertas":
            self._handle_ofertas()
            return
        if route == "/api/preferencias":
            self._serve_json_file(self.config.prefs_file, "preferencias")
            return
        if route == "/api/empresas":
            self._handle_empresas()
            return
        if route == "/api/data-files":
            self._handle_data_files()
            return
        if route == "/api/vigia":
            self._handle_vigia_get()
            return
        if route.startswith(PERSONAL_DATA_PREFIX):
            self._handle_personal_data_file(route[len(PERSONAL_DATA_PREFIX):])
            return

        super().do_GET()

    @override
    def do_POST(self) -> None:
        route = self.path.split("?", 1)[0]
        allowed_post_routes = {
            "/api/preferencias",
            "/api/vigia/config",
            "/api/vigia/run",
            "/api/vigia/reevaluate",
            "/api/vigia/test",
            "/api/vigia/connect-gmail",
            "/api/vigia/disconnect-email",
            "/api/vigia/systemd",
            "/api/vigia/clear-alerts",
        }
        if route not in allowed_post_routes:
            self._send_json(
                404,
                {
                    "ok"    : False,
                    "error" : "Ruta no encontrada",
                },
            )
            return

        try:
            parsed = self._read_json_request_body()
            if route == "/api/preferencias":
                write_json_atomic(self.config.prefs_file, parsed)
                self._send_json(
                    200,
                    {
                        "ok"   : True,
                        "file" : self.config.prefs_file.name,
                        "path" : str(self.config.prefs_file),
                    },
                )
                return
            if route == "/api/vigia/config":
                self._handle_vigia_save_config(parsed)
                return
            if route == "/api/vigia/run":
                self._handle_vigia_run()
                return
            if route == "/api/vigia/reevaluate":
                self._handle_vigia_reevaluate()
                return
            if route == "/api/vigia/test":
                self._handle_vigia_test(parsed)
                return
            if route == "/api/vigia/connect-gmail":
                self._handle_vigia_connect_gmail(parsed)
                return
            if route == "/api/vigia/disconnect-email":
                self._handle_vigia_disconnect_email()
                return
            if route == "/api/vigia/systemd":
                self._handle_vigia_systemd(parsed)
                return
            if route == "/api/vigia/clear-alerts":
                self._handle_vigia_clear_alerts()
                return
        except (json.JSONDecodeError, UnicodeDecodeError):
            self._send_json(
                400,
                {
                    "ok"    : False,
                    "error" : "JSON inválido.",
                },
            )
            return
        except (TypeError, ValueError) as exc:
            self._send_json(
                400,
                {
                    "ok"    : False,
                    "error" : str(exc),
                },
            )
            return
        except Exception as exc:
            self._send_json(
                500,
                {
                    "ok"    : False,
                    "error" : str(exc),
                },
            )
            return


def create_handler_class(
    config    : ServerConfig,
    scheduler : VigiaScheduler | None = None,
) -> type[ChambatronHandler]:
    """Crea una subclase del manejador vinculada a una configuración específica."""
    return type(
        "ConfiguredChambatronHandler",
        (ChambatronHandler,),
        {
            "config"    : config,
            "scheduler" : scheduler,
        },
    )


class ReusableHTTPServer(ThreadingHTTPServer):
    """Servidor HTTP con soporte automático IPv4/IPv6 y reutilización de puerto."""

    allow_reuse_address = True

    def __init__(
        self,
        server_address : tuple[str, int],
        handler_cls    : type[SimpleHTTPRequestHandler],
    ) -> None:
        infos = socket.getaddrinfo(
            server_address[0],
            server_address[1],
            type=socket.SOCK_STREAM,
        )
        family, _, _, _, sockaddr = infos[0]
        self.address_family = family
        super().__init__(sockaddr, handler_cls)


def run_server(
    config           : ServerConfig | None = None,
    enable_scheduler : bool                = True,
) -> None:
    """Inicia el servidor local asegurando antes la carpeta externa de datos personales."""
    active_config = config or ServerConfig.from_env()
    created = ensure_personal_data_dir(active_config)
    status_note = "creada automáticamente" if created else "detectada"

    scheduler: VigiaScheduler | None = None
    if enable_scheduler and os.environ.get("CHAMBATRON_DISABLE_SCHEDULER", "") != "1":
        scheduler = VigiaScheduler(active_config.personal_dir)
        scheduler.start()

    handler_cls = create_handler_class(active_config, scheduler=scheduler)
    server = ReusableHTTPServer((active_config.host, active_config.port), handler_cls)
    print(
        f"El Chambatron corriendo en http://{active_config.host}:{active_config.port}/ "
        f"(carpeta externa {status_note}: {active_config.personal_dir})",
        flush=True,
    )
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        if scheduler is not None:
            scheduler.stop()
        server.server_close()
# endregion HTTP Server


if __name__ == "__main__":
    run_server()
