"""Pruebas unitarias para vigia.py (IMAP solo lectura, pre-filtro, Gemini, CallMeBot y flujo)."""

from __future__ import annotations

# region Imports
from datetime import datetime, timezone
from email.message import EmailMessage
import io
import json
import os
from pathlib import Path
import stat
import tempfile
from typing import Any
import unittest

import vigia
# endregion Imports


# region Fakes
class _FakeHttpResponse:
    def __init__(self, payload: str) -> None:
        self._payload = payload.encode("utf-8")

    def read(self) -> bytes:
        return self._payload

    def __enter__(self) -> _FakeHttpResponse:
        return self

    def __exit__(self, *args: object) -> None:
        return None


class _FakeImapClient:
    """Doble de IMAP4_SSL que verifica modo solo lectura (readonly=True y BODY.PEEK[])."""

    def __init__(self, messages: dict[str, bytes]) -> None:
        self._messages   = messages
        self.calls       : list[tuple[str, Any]] = []
        self.logged_out  : bool                  = False

    def login(self, user: str, password: str) -> tuple[str, list[bytes]]:
        self.calls.append(("login", user))
        return ("OK", [b"Logged in"])

    def select(self, folder: str, readonly: bool = False) -> tuple[str, list[bytes]]:
        self.calls.append(("select", (folder, readonly)))
        return ("OK", [str(len(self._messages)).encode("ascii")])

    def uid(self, command: str, *args: Any) -> tuple[str, list[Any]]:
        self.calls.append((f"uid:{command}", args))
        if command == "SEARCH":
            uids = " ".join(self._messages.keys()).encode("ascii")
            return ("OK", [uids])
        if command == "FETCH":
            uid_str = str(args[0])
            raw = self._messages[uid_str]
            return ("OK", [(b"1 (BODY[] {10})", raw), b")"])
        raise AssertionError(f"Comando IMAP inesperado: {command}")

    def logout(self) -> tuple[str, list[bytes]]:
        self.logged_out = True
        return ("BYE", [b"Logout"])


def _build_raw_email(
    sender     : str,
    subject    : str,
    body       : str,
    *,
    message_id : str = "<msg-1@example.com>",
    html_only  : bool = False,
    bulk       : bool = False,
) -> bytes:
    msg = EmailMessage()
    msg["From"] = sender
    msg["To"] = "yo@gmail.com"
    msg["Subject"] = subject
    msg["Date"] = "Tue, 15 Dec 2026 15:00:00 +0000"
    msg["Message-ID"] = message_id
    if bulk:
        msg["List-Unsubscribe"] = "<mailto:unsub@example.com>"
    if html_only:
        msg.add_alternative(body, subtype="html")
    else:
        msg.set_content(body)
    return msg.as_bytes()
# endregion Fakes


# region Tests
class VigiaCoreTest(unittest.TestCase):
    def test_parse_raw_email_extracts_html_fallback_and_bulk_flag(self) -> None:
        raw = _build_raw_email(
            "Ana Reclutadora <ana@acme.cl>",
            "Invitación a entrevista técnica",
            "<html><body><style>p{color:red}</style><p>Hola Usuario,</p><p>Te invitamos a la entrevista técnica el jueves.</p></body></html>",
            html_only=True,
            bulk=False,
        )
        item = vigia.parse_raw_email("42", raw)
        self.assertEqual(item.uid, "42")
        self.assertEqual(item.sender, "ana@acme.cl")
        self.assertEqual(item.sender_name, "Ana Reclutadora")
        self.assertEqual(item.domain, "acme.cl")
        self.assertFalse(item.is_bulk)
        self.assertIn("entrevista técnica", item.body_text)
        self.assertNotIn("color:red", item.body_text)

    def test_fetch_recent_emails_uses_readonly_and_body_peek(self) -> None:
        raw_1 = _build_raw_email("hr@empresa.cl", "Entrevista", "Coordinemos llamada mañana a las 10:00.", message_id="<m1@e>")
        raw_2 = _build_raw_email("promo@tienda.cl", "Black Friday 50% OFF", "Aprovecha hoy mismo nuestras ofertas.", message_id="<m2@e>")
        fake = _FakeImapClient({"101": raw_1, "102": raw_2})
        cfg = vigia.VigiaConfig(imap_user="yo@gmail.com", imap_folder="INBOX")

        items, total = vigia.fetch_recent_emails(
            cfg,
            "app-pass",
            seen_ids={"uid:INBOX:102"},
            imap_factory=lambda host, port, timeout=25: fake,
        )
        self.assertEqual(total, 2)
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0].uid, "101")
        self.assertTrue(fake.logged_out)
        self.assertIn(("select", ("INBOX", True)), fake.calls)
        fetch_calls = [args for cmd, args in fake.calls if cmd == "uid:FETCH"]
        self.assertEqual(fetch_calls, [("101", "(BODY.PEEK[])")])

    def test_prefilter_blocks_promos_and_passes_broad_and_strict_modes(self) -> None:
        broad_cfg = vigia.VigiaConfig(strict_prefilter=False, ignore_bulk=False, extra_keywords=["beca chile"])
        strict_cfg = vigia.VigiaConfig(extra_keywords=["beca chile"])

        promo = vigia.EmailItem(
            uid="1", message_id="<1>", sender="news@shop.cl", sender_name="Shop",
            subject="Black Friday: descuento imperdible", received_at="",
            body_text="Compra hoy con 40% de descuento.", is_bulk=True,
        )
        self.assertFalse(vigia.prefilter_email(promo, broad_cfg).passes)
        self.assertFalse(vigia.prefilter_email(promo, strict_cfg).passes)

        personal_uni = vigia.EmailItem(
            uid="5", message_id="<5>", sender="profe@universidad.edu", sender_name="Profesor",
            subject="Nota de práctica", received_at="",
            body_text="Hola Usuario, revisa tu evaluación en el portal.", is_bulk=False,
        )
        # En modo amplio inteligente (default) pasa a Gemini; en modo estricto laboral se filtraría si no coincide
        self.assertTrue(vigia.prefilter_email(personal_uni, broad_cfg).passes)

        interview = vigia.EmailItem(
            uid="2", message_id="<2>", sender="maria@startup.cl", sender_name="Maria",
            subject="Siguiente etapa en Startup", received_at="",
            body_text="Hola, queremos agendar entrevista técnica contigo.", is_bulk=False,
        )
        self.assertTrue(vigia.prefilter_email(interview, strict_cfg).passes)

        known_company = vigia.EmailItem(
            uid="3", message_id="<3>", sender="team@buk.cl", sender_name="Buk",
            subject="Hola Usuario", received_at="",
            body_text="Gracias por tu tiempo ayer, te escribimos desde Buk.", is_bulk=False,
        )
        self.assertTrue(
            vigia.prefilter_email(known_company, strict_cfg, known_companies=frozenset({"buk"})).passes
        )

        custom_kw = vigia.EmailItem(
            uid="4", message_id="<4>", sender="info@anid.cl", sender_name="ANID",
            subject="Resultados Beca Chile", received_at="",
            body_text="Se publicaron los resultados.", is_bulk=False,
        )
        self.assertTrue(vigia.prefilter_email(custom_kw, strict_cfg).passes)

    def test_classify_email_with_gemini_calls_v1_interactions_with_store_false(self) -> None:
        captured: dict[str, Any] = {}

        def fake_opener(req: Any, timeout: int = 35) -> _FakeHttpResponse:
            captured["url"] = req.full_url
            captured["headers"] = dict(req.header_items())
            captured["body"] = json.loads(req.data.decode("utf-8"))
            response_json = {
                "id"     : "v1_test_123",
                "status" : "completed",
                "steps"  : [
                    {
                        "type"    : "model_output",
                        "content" : [
                            {
                                "type" : "text",
                                "text" : json.dumps(
                                    {
                                        "relevante"       : True,
                                        "categoria"       : "entrevista",
                                        "urgencia"        : "alta",
                                        "empresa"         : "Acme Tech",
                                        "resumen"         : "Te invitan a entrevista técnica mañana a las 11:00.",
                                        "accion_sugerida" : "Confirmar asistencia respondiendo hoy.",
                                        "motivo"          : "Invitación directa a entrevista laboral.",
                                    }
                                ),
                            }
                        ],
                    }
                ],
            }
            return _FakeHttpResponse(json.dumps(response_json))

        cfg = vigia.VigiaConfig(gemini_model="gemini-4-hydrogen")
        item = vigia.EmailItem(
            uid="9", message_id="<9>", sender="hr@acme.cl", sender_name="HR Acme",
            subject="Entrevista técnica Backend", received_at="2026-12-15T15:00:00+00:00",
            body_text="¿Puedes mañana a las 11:00?", is_bulk=False,
        )

        result = vigia.classify_email_with_gemini(item, cfg, "fake-key", opener=fake_opener)
        self.assertEqual(captured["url"], "https://generativelanguage.googleapis.com/v1/interactions")
        self.assertEqual(captured["body"]["model"], "gemini-4-hydrogen")
        self.assertIs(captured["body"]["store"], False)
        self.assertEqual(captured["body"]["response_format"]["mime_type"], "application/json")
        self.assertTrue(result.relevante)
        self.assertEqual(result.categoria, "entrevista")
        self.assertEqual(result.urgencia, "alta")
        self.assertEqual(result.empresa, "Acme Tech")

    def test_send_discord_webhook_sends_embed_and_validates_url(self) -> None:
        captured: dict[str, Any] = {}

        def ok_opener(req: Any, timeout: int = 20) -> _FakeHttpResponse:
            captured["url"] = req.full_url
            captured["ua"] = req.get_header("User-agent")
            captured["body"] = json.loads(req.data.decode("utf-8"))
            resp = _FakeHttpResponse("")
            resp.status = 204  # type: ignore[attr-defined]
            return resp

        item = vigia.EmailItem(
            uid="9", message_id="<9>", sender="hr@acme.cl", sender_name="HR Acme",
            subject="Entrevista técnica Backend", received_at="2026-12-15T15:00:00+00:00",
            body_text="¿Puedes mañana a las 11:00?", is_bulk=False,
        )
        result = vigia.ClassificationResult(
            relevante=True, categoria="entrevista", urgencia="alta", empresa="Acme",
            resumen="Entrevista técnica agendada.", accion_sugerida="Confirmar hoy.", motivo="Entrevista",
        )
        payload = vigia.build_discord_alert_payload(item, result, mention="123456789")
        res = vigia.send_discord_webhook(
            "https://discord.com/api/webhooks/111/abc-token",
            payload,
            opener=ok_opener,
        )
        self.assertTrue(res["ok"])
        self.assertEqual(captured["ua"], vigia.DISCORD_USER_AGENT)
        self.assertEqual(captured["body"]["content"], "<@123456789>")
        self.assertEqual(captured["body"]["embeds"][0]["color"], 0xFF5A5F)
        self.assertIn("Entrevista", captured["body"]["embeds"][0]["title"])

        with self.assertRaises(vigia.VigiaError):
            vigia.send_discord_webhook("https://example.com/hook", payload, opener=ok_opener)

    def test_quiet_hours_cross_midnight_and_same_day(self) -> None:
        cfg = vigia.VigiaConfig(quiet_hours_enabled=True, quiet_start="23:00", quiet_end="08:00")
        self.assertTrue(vigia.is_in_quiet_hours(cfg, datetime(2026, 12, 15, 23, 30)))
        self.assertTrue(vigia.is_in_quiet_hours(cfg, datetime(2026, 12, 15, 7, 15)))
        self.assertFalse(vigia.is_in_quiet_hours(cfg, datetime(2026, 12, 15, 14, 0)))

    def test_secrets_saved_with_0600_and_never_blanked_on_empty_update(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            paths = vigia.VigiaPaths.from_personal_dir(Path(tmp))
            vigia.save_secrets(
                paths,
                {
                    "imap_password"       : "pw1",
                    "gemini_api_key"      : "gk1",
                    "discord_webhook_url" : "https://discord.com/api/webhooks/1/tok1",
                },
            )
            mode = stat.S_IMODE(os.stat(paths.secrets_file).st_mode)
            self.assertEqual(mode, 0o600)

            # Actualizar solo gemini_api_key debe conservar los demás secretos
            vigia.save_secrets(paths, {"gemini_api_key": "gk2", "imap_password": ""})
            loaded = vigia.load_secrets(paths)
            self.assertEqual(loaded.imap_password, "pw1")
            self.assertEqual(loaded.gemini_api_key, "gk2")
            self.assertEqual(loaded.discord_webhook_url, "https://discord.com/api/webhooks/1/tok1")

    def test_run_once_end_to_end_deduplicates_and_notifies_once(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            paths = vigia.VigiaPaths.from_personal_dir(Path(tmp))
            vigia.save_config(
                paths,
                vigia.VigiaConfig(
                    enabled=True,
                    imap_user="yo@gmail.com",
                    discord_mention="@everyone",
                ),
            )
            vigia.save_secrets(
                paths,
                {
                    "imap_password"       : "pw",
                    "gemini_api_key"      : "gk",
                    "discord_webhook_url" : "https://discord.com/api/webhooks/1/tok",
                },
            )

            emails = [
                vigia.EmailItem(
                    uid="10", message_id="<entrevista-10@acme.cl>",
                    sender="hr@acme.cl", sender_name="HR Acme",
                    subject="Entrevista técnica mañana",
                    received_at="2026-12-15T14:00:00+00:00",
                    body_text="Te esperamos mañana para la entrevista técnica.",
                    is_bulk=False,
                ),
                vigia.EmailItem(
                    uid="11", message_id="<promo-11@tienda.cl>",
                    sender="promo@tienda.cl", sender_name="Tienda",
                    subject="Black Friday descuento",
                    received_at="2026-12-15T14:05:00+00:00",
                    body_text="Aprovecha hoy.",
                    is_bulk=True,
                ),
            ]
            sent_payloads: list[dict[str, Any]] = []

            def fake_fetch(cfg: vigia.VigiaConfig, pw: str, seen: set[str], now_fn: Any) -> tuple[list[vigia.EmailItem], int]:
                unseen = [e for e in emails if e.message_id not in seen]
                return (unseen, len(emails))

            def fake_classify(item: vigia.EmailItem, cfg: vigia.VigiaConfig, key: str, known_companies: frozenset[str]) -> vigia.ClassificationResult:
                return vigia.ClassificationResult(
                    relevante=True,
                    categoria="entrevista",
                    urgencia="alta",
                    empresa="Acme",
                    resumen="Entrevista técnica agendada para mañana.",
                    accion_sugerida="Confirmar horario hoy.",
                    motivo="Entrevista laboral.",
                )

            def fake_notify(webhook_url: str, payload: dict[str, Any]) -> dict[str, Any]:
                sent_payloads.append(payload)
                return {"ok": True}

            first = vigia.run_once(
                paths,
                now_fn=lambda: datetime(2026, 12, 15, 15, 0, tzinfo=timezone.utc),
                fetch_fn=fake_fetch,
                classify_fn=fake_classify,
                notify_fn=fake_notify,
            )
            self.assertTrue(first.ok)
            self.assertEqual(first.unseen, 2)
            self.assertEqual(first.prefiltered_out, 1)
            self.assertEqual(first.classified, 1)
            self.assertEqual(first.relevant, 1)
            self.assertEqual(first.notified, 1)
            self.assertEqual(len(sent_payloads), 1)
            self.assertIn("Entrevista", sent_payloads[0]["embeds"][0]["title"])
            self.assertEqual(sent_payloads[0]["content"], "@everyone")

            # Segunda corrida: ya fueron vistos, no debe re-notificar
            second = vigia.run_once(
                paths,
                now_fn=lambda: datetime(2026, 12, 15, 15, 15, tzinfo=timezone.utc),
                fetch_fn=fake_fetch,
                classify_fn=fake_classify,
                notify_fn=fake_notify,
            )
            self.assertTrue(second.ok)
            self.assertEqual(second.unseen, 0)
            self.assertEqual(second.notified, 0)
            self.assertEqual(len(sent_payloads), 1)

            state = vigia.load_state(paths)
            self.assertEqual(len(state["recent_alerts"]), 1)
            self.assertTrue(state["recent_alerts"][0]["notified"])
            self.assertEqual(len(state["recent_decisions"]), 2)

            # Re-evaluar conserva el ID ya notificado y libera los descartados
            removed = vigia.reset_seen_preserving_notified(paths)
            self.assertGreater(removed, 0)
            after_reset = vigia.load_state(paths)
            self.assertEqual(after_reset["seen_ids"], ["<entrevista-10@acme.cl>"])

    def test_render_systemd_units_and_cron_line(self) -> None:
        service_text, timer_text = vigia.render_systemd_units(Path("/tmp/datos_personales"), 15)
        self.assertIn("CHAMBATRON_PERSONAL_DIR=", service_text)
        self.assertIn("--once", service_text)
        self.assertIn("OnActiveSec=1min", timer_text)
        self.assertIn("OnUnitActiveSec=15min", timer_text)

        cron = vigia.cron_command_for(Path("/tmp/datos_personales"), 15)
        self.assertTrue(cron.startswith("*/15 * * * * "))
        self.assertIn("--once", cron)

    def test_connect_gmail_normalizes_spaces_tests_first_and_disconnects(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            paths = vigia.VigiaPaths.from_personal_dir(Path(tmp))
            fake = _FakeImapClient({})

            # Contraseña inválida (menos de 16 letras) no debe guardar nada
            with self.assertRaises(vigia.VigiaError):
                vigia.connect_gmail(paths, "usuario@gmail.com", "corta", imap_factory=lambda h, p, timeout=20: fake)
            self.assertEqual(vigia.load_config(paths).imap_user, "")

            # Contraseña válida con espacios: se prueba en solo lectura, se normaliza y guarda
            res = vigia.connect_gmail(
                paths,
                "Usuario@gmail.com",
                "abcd efgh ijkl mnop",
                imap_factory=lambda h, p, timeout=20: fake,
            )
            self.assertTrue(res["ok"])
            self.assertEqual(res["usuario"], "us•••@gmail.com")
            self.assertEqual(vigia.load_config(paths).imap_user, "usuario@gmail.com")
            self.assertEqual(vigia.load_secrets(paths).imap_password, "abcdefghijklmnop")
            self.assertIn(("select", ("INBOX", True)), fake.calls)

            # Desconectar limpia usuario y contraseña
            disc = vigia.disconnect_email(paths)
            self.assertTrue(disc["ok"])
            self.assertEqual(vigia.load_config(paths).imap_user, "")
            self.assertEqual(vigia.load_secrets(paths).imap_password, "")
# endregion Tests


if __name__ == "__main__":
    unittest.main()
