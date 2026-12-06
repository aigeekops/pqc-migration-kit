import socket
import subprocess
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import collect_site as site


BRIEF = """CONNECTION ESTABLISHED
Protocol version: TLSv1.3
Ciphersuite: TLS_AES_128_GCM_SHA256
Verification: OK
Negotiated TLS1.3 group: X25519MLKEM768
"""


class Collector(unittest.TestCase):
    def test_remote_alerts_network_errors_and_client_failures_remain_distinct(self):
        for line, outcome in [
            ("tlsv1 alert protocol version", "protocol_version"),
            ("ssl/tls alert handshake failure", "handshake_failure"),
            ("write:errno=104", "reset"), ("unexpected eof while reading", "closed"),
            ("no protocols available", "client_unavailable"),
            ("certificate verify failed", "certificate_error"), ("something else", "inconclusive"),
        ]:
            with self.subTest(outcome=outcome):
                self.assertEqual(site.handshake(line, None)["outcome"], outcome)
        self.assertEqual(site.handshake("", "timeout")["outcome"], "timeout")

    def test_http_status_and_group_belong_to_the_verified_default_socket(self):
        with patch.object(site, "run_client", return_value=("HTTP/1.1 200 OK\r\n\r\n", BRIEF, "timeout")) as run:
            result = site.attempt("example.org", "1.1.1.1", path="/application/")
        self.assertTrue(result["finished"] and result["verified"] and result["expectedResponse"])
        self.assertEqual(result["group"], "X25519MLKEM768")
        self.assertNotIn("-groups", run.call_args.args[2])
        self.assertIn("HEAD /application/ HTTP/1.1\r\n", run.call_args.args[3])
        with patch.object(site, "run_client", return_value=("HTTP/1.1 200 OK\r\n", BRIEF, None)):
            self.assertNotIn("httpStatus", site.attempt("example.org", "1.1.1.1", path="/"))
        with patch.object(site, "run_client", return_value=("", BRIEF, None)) as forced:
            result = site.attempt("example.org", "1.1.1.1", ["-tls1_3", "-groups", site.GROUP])
        self.assertNotIn("httpStatus", result)
        self.assertEqual(forced.call_args.args[3], "")

    def test_target_is_bound_to_the_repository_and_a_public_address(self):
        self.assertEqual(site.repository_site("Acme/App"), ("acme.github.io", "/App/"))
        self.assertEqual(site.repository_site("Acme/acme.github.io"), ("acme.github.io", "/"))
        with self.assertRaises(ValueError):
            site.repository_site("acme/a?b")
        with patch.object(socket, "getaddrinfo", return_value=[(socket.AF_INET, 1, 6, "", ("127.0.0.1", 443))]):
            with self.assertRaises(ValueError):
                site.public_address("example.org")
        with patch.object(site, "public_address", return_value="1.1.1.1"), \
                patch.object(socket, "create_connection", side_effect=OSError("no verified declaration")), \
                patch.object(site, "collect") as collect:
            with self.assertRaises(OSError):
                site.verified_site("Acme/App", "example.org")
            collect.assert_not_called()

    def test_tls_timeout_retains_any_existing_evidence(self):
        failure = subprocess.TimeoutExpired("openssl", 9, output=b"partial", stderr=BRIEF.encode())
        with patch.object(subprocess, "run", side_effect=failure):
            stdout, stderr, error = site.run_client("example.org", "1.1.1.1", ["-brief"])
        self.assertEqual(stdout, "partial")
        self.assertTrue(site.handshake(stderr, error)["finished"])
