import unittest
import json
import tempfile
from pathlib import Path

from scripts.check_standards import bip_candidates, changed_sources, write_status, ecosystem_signals, fips_signal, iana_signals, nist_discovery, rfc_signals


class StandardsTest(unittest.TestCase):
    def test_successor_is_not_lost(self):
        xml = b"""<rfc-index xmlns="example"><rfc-entry><doc-id>RFC10024</doc-id>
        <title>Post-Quantum TLS</title><current-status>PROPOSED STANDARD</current-status>
        <updated-by><doc-id>RFC12345</doc-id></updated-by></rfc-entry></rfc-index>"""
        signals = rfc_signals(xml, {"rfc10024"})
        self.assertEqual(signals["tracked"]["rfc10024"]["updated-by"], ["RFC12345"])
        self.assertIn("rfc10024", signals["pqc_title_matches"])
        with self.assertRaises(ValueError):
            rfc_signals(xml, {"rfc9846"})

    def test_registered_draft_stays_visible_for_review(self):
        rows = b"Value,Description,DTLS-OK,Recommended,Reference\n4588,X25519MLKEM768,Y,Y,[RFC 10024]\n9000,NewMLKEM,Y,N,[draft]\n"
        self.assertEqual(iana_signals(rows, {"X25519MLKEM768": 4588})["9000"]["Reference"], "[draft]")
        with self.assertRaises(ValueError):
            iana_signals(b"Value,Name\n", {})

    def test_nist_errata_content_changes_at_the_same_url(self):
        url = "https://csrc.nist.gov/pubs/fips/203/final"
        page = b"""<h1 id="pub-title">ML-KEM</h1><span id="pub-release-date">2024</span>
        <span id="pub-history-container">Final</span><span id="pub-planning-note">See the update</span>
        <a href="/files/errata.xlsx">Errata</a>"""
        first = fips_signal(url, lambda path: page if path == url else b"initial")
        second = fips_signal(url, lambda path: page if path == url else b"revised")
        self.assertNotEqual(first["errata_sha256"], second["errata_sha256"])
        with self.assertRaises(ValueError):
            fips_signal(url, lambda _: b"<title>Unavailable</title>")

    def test_new_nist_number_is_a_candidate(self):
        html = b"<main>FIPS 203, FIPS 204, FIPS 205, and FIPS 299 draft</main>"
        self.assertIn("299", nist_discovery(html))
        with self.assertRaises(ValueError):
            nist_discovery(b"<p>status page</p>")


    def test_ecosystem_sources_require_recognizable_documents(self):
        def fetch(path):
            if "/s3/" in path:
                return b'{"shapes":{"ServerSideEncryption":{"enum":["AES256","aws:kms"]}}}'
            if "esplora/" in path:
                return b"/outspends"
            if path.endswith(".json"):
                return b'{"shapes":{"KeySpec":{"enum":["RSA_3072"]},"KeyUsageType":{"enum":["ENCRYPT_DECRYPT"]}}}'
            return b"Baseline Requirements" if "cabforum/" in path else b"X25519MLKEM768"

        result = ecosystem_signals(fetch)
        self.assertEqual(result["aws_kms"]["KeySpec"], ["RSA_3072"])
        self.assertEqual(len(result["cloudflare_origin"]), 64)
        with self.assertRaises(ValueError):
            ecosystem_signals(lambda url: b"{}")

    def test_bitcoin_draft_and_deployment_are_distinct(self):
        row = b"\n|-\n| [[bip-0360.mediawiki|360]]\n| Consensus\n| P2MR\n| Authors\n| Specification\n| Draft"
        before = {"bitcoin_proposals": bip_candidates(row)}
        after = {"bitcoin_proposals": bip_candidates(row.replace(b"Draft", b"Deployed"))}
        self.assertEqual(before["bitcoin_proposals"]["bip0360"]["status"], "Draft")
        self.assertEqual(changed_sources(before, after), ["BIP 360"])
        self.assertEqual(changed_sources(before, before), [])

    def test_public_comparison_distinguishes_failed_and_changed_sources(self):
        registry = {"version": "0.2.0", "reviewedOn": "2026-12-06"}
        with tempfile.TemporaryDirectory() as directory:
            status = Path(directory) / "status.json"
            write_status(status, registry, "changed", ["BIP 360"], {
                "bip0360": {"title": "P2MR", "status": "Draft", "file": "bip-0360.mediawiki"}})
            result = json.loads(status.read_text())
            self.assertEqual(result["changes"], ["BIP 360"])
            self.assertEqual(result["bitcoinProposals"][0]["status"], "Draft")
            write_status(status, registry, "unavailable")
            failure = json.loads(status.read_text())
            self.assertEqual(failure["state"], "unavailable")
            self.assertTrue(failure["checkedAt"])
