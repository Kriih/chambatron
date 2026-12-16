"""Pruebas unitarias y de integración ligera para server.py."""

from __future__ import annotations

# region Imports
import http.client
import json
from pathlib import Path
import tempfile
import threading
import unittest

import server
# endregion Imports


# region Helpers
class _SilentHandler(server.ChambatronHandler):
    def log_message(self, format: str, *args: object) -> None:
        return


def _make_config(base_dir: Path, personal_dir: Path) -> server.ServerConfig:
    data_dir = base_dir / "data"
    return server.ServerConfig(
        base_dir          = base_dir,
        data_dir          = data_dir,
        personal_dir      = personal_dir,
        prefs_file        = personal_dir / "preferencias.json",
        empresas_file     = personal_dir / "empresas.json",
        demo_empresas     = data_dir / "empresas.json",
        local_offers_file = personal_dir / "ofertas.acumuladas.json",
        intl_offers_file  = personal_dir / "ofertas.internacionales.json",
        host              = "127.0.0.1",
        port              = 0,
    )
# endregion Helpers


# region Tests
class ServerHelpersTest(unittest.TestCase):
    def test_ensure_personal_data_dir_creates_missing_and_preserves_existing(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            base_dir = root / "app"
            personal_dir = root / "datos_personales"
            base_dir.mkdir()
            config = _make_config(base_dir, personal_dir)

            self.assertFalse(personal_dir.exists())
            created = server.ensure_personal_data_dir(config)
            self.assertTrue(created)
            self.assertTrue(personal_dir.is_dir())
            self.assertEqual(server.read_json_file(config.local_offers_file)["ofertas"], [])
            self.assertEqual(server.read_json_file(config.intl_offers_file)["ofertas"], [])
            self.assertEqual(server.read_json_file(config.empresas_file)["empresas"], [])

            # Modificar un archivo existente y comprobar que no se sobrescribe.
            custom_local = {"ofertas": [{"id": "real-1", "cargo": "Dev", "empresa": "Acme"}]}
            server.write_json_atomic(config.local_offers_file, custom_local)

            created_again = server.ensure_personal_data_dir(config)
            self.assertFalse(created_again)
            self.assertEqual(server.read_json_file(config.local_offers_file), custom_local)

    def test_list_offer_data_files_combines_personal_and_demo_and_filters_non_offers(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            data_dir = root / "data"
            personal_dir = root / "datos_personales"
            data_dir.mkdir()
            personal_dir.mkdir()

            (personal_dir / "empresas.json").write_text("{}", encoding="utf-8")
            (personal_dir / "preferencias.json").write_text("{}", encoding="utf-8")
            (personal_dir / "perfil.usuario.json").write_text("{}", encoding="utf-8")
            (personal_dir / "ofertas.acumuladas.json").write_text("[]", encoding="utf-8")

            (data_dir / "empresas.json").write_text("{}", encoding="utf-8")
            (data_dir / "perfil.usuario.json").write_text("{}", encoding="utf-8")
            (data_dir / "ofertas.a.json").write_text("[]", encoding="utf-8")
            (data_dir / "notas.txt").write_text("ignored", encoding="utf-8")

            files = server.list_offer_data_files(data_dir, personal_dir)
            self.assertEqual(
                files,
                [
                    {
                        "name"   : "ofertas.acumuladas.json",
                        "url"    : "/api/personal-data/ofertas.acumuladas.json",
                        "source" : "personal",
                    },
                    {
                        "name"   : "ofertas.a.json",
                        "url"    : "/data/ofertas.a.json",
                        "source" : "demo",
                    },
                ],
            )

    def test_resolve_safe_personal_json_rejects_traversal_and_sensitive_files(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            personal_dir = root / "datos_personales"
            personal_dir.mkdir()
            (root / "secreto.json").write_text("{}", encoding="utf-8")
            (personal_dir / "preferencias.json").write_text("{}", encoding="utf-8")
            (personal_dir / "perfil.usuario.json").write_text("{}", encoding="utf-8")
            ok_file = personal_dir / "ofertas.run-1.json"
            ok_file.write_text("[]", encoding="utf-8")

            self.assertIsNone(server.resolve_safe_personal_json(personal_dir, "../secreto.json"))
            self.assertIsNone(server.resolve_safe_personal_json(personal_dir, "preferencias.json"))
            self.assertIsNone(server.resolve_safe_personal_json(personal_dir, "perfil.usuario.json"))
            self.assertIsNone(server.resolve_safe_personal_json(personal_dir, "no-existe.json"))
            self.assertEqual(
                server.resolve_safe_personal_json(personal_dir, "ofertas.run-1.json"),
                ok_file.resolve(),
            )

    def test_parse_content_length_validates_non_negative(self) -> None:
        self.assertEqual(server.parse_content_length(None), 0)
        self.assertEqual(server.parse_content_length("42"), 42)
        with self.assertRaises(ValueError):
            server.parse_content_length("-1")


class ServerHttpEndpointsTest(unittest.TestCase):
    def setUp(self) -> None:
        self._tmpdir = tempfile.TemporaryDirectory()
        root = Path(self._tmpdir.name)
        base_dir = root / "el-chambatron"
        data_dir = base_dir / "data"
        personal_dir = root / "datos_personales"
        data_dir.mkdir(parents=True)

        (base_dir / "index.html").write_text("<h1>Chambatron</h1>", encoding="utf-8")
        (data_dir / "empresas.json").write_text(
            json.dumps({"empresas": [{"id": "demo-co", "nombre": "Demo Co", "rubro": "Demo"}]}),
            encoding="utf-8",
        )
        (data_dir / "ofertas.demo.json").write_text("[]", encoding="utf-8")

        self.config = _make_config(base_dir, personal_dir)
        server.ensure_personal_data_dir(self.config)
        server.write_json_atomic(
            self.config.local_offers_file,
            {"ofertas": [{"id": "ext-1", "cargo": "Backend Dev", "empresa": "Personal Co"}]},
        )
        server.write_json_atomic(
            self.config.empresas_file,
            {"empresas": [{"id": "personal-co", "nombre": "Personal Co", "rubro": "Real"}]},
        )

        handler_cls = type("TestHandler", (_SilentHandler,), {"config": self.config})
        self.httpd = server.ReusableHTTPServer(("127.0.0.1", 0), handler_cls)
        self.port = self.httpd.server_address[1]
        self._thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self._thread.start()

    def tearDown(self) -> None:
        self.httpd.shutdown()
        self.httpd.server_close()
        self._thread.join(timeout=2)
        self._tmpdir.cleanup()

    def _request(
        self,
        method : str,
        path   : str,
        body   : bytes | None = None,
    ) -> tuple[int, dict[str, object]]:
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=3)
        headers = {"Content-Type": "application/json"} if body is not None else {}
        conn.request(method, path, body=body, headers=headers)
        res = conn.getresponse()
        raw = res.read().decode("utf-8")
        status = res.status
        conn.close()
        return status, json.loads(raw)

    def test_ofertas_endpoint_reads_external_accumulated_files(self) -> None:
        status, payload = self._request("GET", "/api/ofertas")
        self.assertEqual(status, 200)
        self.assertTrue(payload["ok"])
        self.assertEqual(payload["personalDir"], "datos_personales")
        self.assertEqual(len(payload["local"]["ofertas"]), 1)
        self.assertEqual(payload["local"]["ofertas"][0]["id"], "ext-1")
        self.assertEqual(payload["international"]["ofertas"], [])

    def test_preferencias_get_404_then_post_then_get_200(self) -> None:
        status, payload = self._request("GET", "/api/preferencias")
        self.assertEqual(status, 404)
        self.assertEqual(payload, {"ok": False, "exists": False})

        prefs = {
            "version"     : "1.0",
            "perfil_base" : {"nombre_etiqueta": "Usuario"},
        }
        status, post_payload = self._request(
            "POST",
            "/api/preferencias",
            body=json.dumps(prefs).encode("utf-8"),
        )
        self.assertEqual(status, 200)
        self.assertTrue(post_payload["ok"])
        self.assertEqual(post_payload["file"], "preferencias.json")
        self.assertTrue(self.config.prefs_file.exists())

        status, get_payload = self._request("GET", "/api/preferencias")
        self.assertEqual(status, 200)
        self.assertEqual(get_payload["preferencias"], prefs)

    def test_preferencias_post_rejects_invalid_and_non_object_json(self) -> None:
        status, payload = self._request("POST", "/api/preferencias", body=b"{invalid")
        self.assertEqual(status, 400)
        self.assertEqual(payload["error"], "JSON inválido.")

        status, payload = self._request("POST", "/api/preferencias", body=b"[1, 2, 3]")
        self.assertEqual(status, 400)
        self.assertFalse(payload["ok"])

    def test_empresas_merges_demo_and_personal_and_serves_personal_data_files(self) -> None:
        status, emp_payload = self._request("GET", "/api/empresas")
        self.assertEqual(status, 200)
        names = [e["nombre"] for e in emp_payload["data"]["empresas"]]
        self.assertEqual(names, ["Demo Co", "Personal Co"])

        status, files_payload = self._request("GET", "/api/data-files")
        self.assertEqual(status, 200)
        self.assertIn(
            {
                "name"   : "ofertas.acumuladas.json",
                "url"    : "/api/personal-data/ofertas.acumuladas.json",
                "source" : "personal",
            },
            files_payload["files"],
        )
        self.assertIn(
            {
                "name"   : "ofertas.demo.json",
                "url"    : "/data/ofertas.demo.json",
                "source" : "demo",
            },
            files_payload["files"],
        )

        status, file_payload = self._request(
            "GET",
            "/api/personal-data/ofertas.acumuladas.json",
        )
        self.assertEqual(status, 200)
        self.assertEqual(file_payload["ofertas"][0]["id"], "ext-1")

        bad_status, bad_payload = self._request("GET", "/api/personal-data/../index.html")
        self.assertEqual(bad_status, 404)
        self.assertFalse(bad_payload["ok"])

    def test_unknown_post_returns_404(self) -> None:
        status, payload = self._request("POST", "/api/desconocida", body=b"{}")
        self.assertEqual(status, 404)
        self.assertFalse(payload["ok"])

    def test_vigia_endpoints_save_config_and_never_expose_secrets(self) -> None:
        status, initial = self._request("GET", "/api/vigia")
        self.assertEqual(status, 200)
        self.assertTrue(initial["ok"])
        self.assertFalse(initial["config"]["enabled"])
        self.assertFalse(initial["secrets"]["has_gemini_api_key"])

        save_body = {
            "config" : {
                "enabled"          : True,
                "interval_minutes" : 15,
                "imap_user"        : "dev@gmail.com",
                "gemini_model"     : "gemini-4-hydrogen",
                "discord_mention"  : "@everyone",
            },
            "secrets" : {
                "imap_password"       : "super-secret-imap",
                "gemini_api_key"      : "super-secret-gemini",
                "discord_webhook_url" : "https://discord.com/api/webhooks/99/super-secret-discord",
            },
        }
        status, saved = self._request(
            "POST",
            "/api/vigia/config",
            body=json.dumps(save_body).encode("utf-8"),
        )
        self.assertEqual(status, 200)
        self.assertTrue(saved["ok"])
        self.assertTrue(saved["config"]["enabled"])
        self.assertTrue(saved["secrets"]["has_imap_password"])
        self.assertTrue(saved["secrets"]["has_gemini_api_key"])
        self.assertTrue(saved["secrets"]["has_discord_webhook"])

        serialized = json.dumps(saved)
        self.assertNotIn("super-secret-imap", serialized)
        self.assertNotIn("super-secret-gemini", serialized)
        self.assertNotIn("super-secret-discord", serialized)

        # Verificar que vigia.secretos.json y vigia.config.json nunca se listan ni se sirven
        status, files_payload = self._request("GET", "/api/data-files")
        self.assertEqual(status, 200)
        listed_names = [f["name"] for f in files_payload["files"]]
        self.assertNotIn("vigia.secretos.json", listed_names)
        self.assertNotIn("vigia.config.json", listed_names)

        sec_status, sec_payload = self._request("GET", "/api/personal-data/vigia.secretos.json")
        self.assertEqual(sec_status, 404)
        self.assertFalse(sec_payload["ok"])

        # Probar validación de objetivo inválido en /api/vigia/test
        bad_test_status, bad_test_payload = self._request(
            "POST",
            "/api/vigia/test",
            body=json.dumps({"target": "otro"}).encode("utf-8"),
        )
        self.assertEqual(bad_test_status, 400)
        self.assertFalse(bad_test_payload["ok"])

        # Probar validación de connect-gmail con contraseña de formato incorrecto
        bad_gmail_status, bad_gmail_payload = self._request(
            "POST",
            "/api/vigia/connect-gmail",
            body=json.dumps({"email": "dev@gmail.com", "app_password": "123"}).encode("utf-8"),
        )
        self.assertEqual(bad_gmail_status, 400)
        self.assertFalse(bad_gmail_payload["ok"])

        # Probar disconnect-email
        disc_status, disc_payload = self._request("POST", "/api/vigia/disconnect-email", body=b"{}")
        self.assertEqual(disc_status, 200)
        self.assertTrue(disc_payload["ok"])
        self.assertFalse(disc_payload["email_connected"])
        self.assertFalse(disc_payload["secrets"]["has_imap_password"])
# endregion Tests


if __name__ == "__main__":
    unittest.main()
