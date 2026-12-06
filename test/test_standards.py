import unittest

from scripts.check_standards import ecosystem_signals, fips_signal, iana_signals, nist_discovery, rfc_signals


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
            if path.endswith(".json"):
                return b'{"shapes":{"KeySpec":{"enum":["RSA_3072"]},"KeyUsageType":{"enum":["ENCRYPT_DECRYPT"]}}}'
            return b"Baseline Requirements" if "cabforum/" in path else b"X25519MLKEM768"

        result = ecosystem_signals(fetch)
        self.assertEqual(result["aws_kms"]["KeySpec"], ["RSA_3072"])
        self.assertEqual(len(result["cloudflare_origin"]), 64)
        with self.assertRaises(ValueError):
            ecosystem_signals(lambda url: b"{}")
