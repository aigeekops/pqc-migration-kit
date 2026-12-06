"""Compare official publication and registry metadata against the reviewed snapshot."""
import argparse
import concurrent.futures
import csv
from datetime import datetime, timezone
import difflib
import hashlib
import io
import json
import re
import sys
import time
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlparse
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
REGISTRY = ROOT / "web" / "standards.json"
BASELINE = ROOT / "standards" / "reviewed.json"
RFC_INDEX = "https://www.rfc-editor.org/rfc-index.xml"
IANA_GROUPS = "https://www.iana.org/assignments/tls-parameters/tls-parameters-8.csv"
NIST_PQC = "https://csrc.nist.gov/projects/post-quantum-cryptography/post-quantum-cryptography-standardization"
PQC_TITLE = re.compile(r"post[- ]quantum|quantum[- ]resistant|ML[- ]?(?:KEM|DSA)|SLH[- ]DSA", re.I)
MAX_BYTES = 32 * 1024 * 1024


def download(url):
    for attempt in range(4):
        try:
            req = Request(url, headers={"User-Agent": "post-quantum-check/0.3 standards monitor"})
            with urlopen(req, timeout=35) as response:
                data = response.read(MAX_BYTES + 1)
            if not data or len(data) > MAX_BYTES:
                raise ValueError("Empty or oversized response from " + url)
            return data
        except OSError as error:
            if attempt == 3:
                raise OSError(url + " — " + str(error)) from error
            headers = getattr(error, "headers", None)
            retry = headers.get("Retry-After", "") if headers else ""
            delay = min(45, int(retry)) if retry.isdigit() else 2 ** (attempt + 1)
            time.sleep(delay)


def rfc_signals(data, watched):
    root = ET.fromstring(data)
    records, discovery = {}, {}
    for entry in root.findall("{*}rfc-entry"):
        name = entry.findtext("{*}doc-id", "").lower()
        title = " ".join(entry.findtext("{*}title", "").split())
        if PQC_TITLE.search(title):
            discovery[name] = title
        if name in watched:
            record = {"title": title, "status": entry.findtext("{*}current-status")}
            for relation in ("updated-by", "obsoleted-by"):
                record[relation] = sorted(n.text for n in entry.findall("{*}" + relation + "/{*}doc-id"))
            if not record["status"]:
                raise ValueError("Missing RFC status for " + name)
            records[name] = record
    if records.keys() != watched or not discovery:
        raise ValueError("RFC index lacks required entries")
    return {"tracked": records, "pqc_title_matches": discovery}


def iana_signals(data, expected):
    rows = csv.DictReader(io.StringIO(data.decode("utf-8-sig")))
    required = {"Value", "Description", "Recommended", "Reference"}
    if not required.issubset(rows.fieldnames or ()):
        raise ValueError("IANA Supported Groups columns changed")
    groups = {}
    for row in rows:
        if re.search(r"mlkem|kyber", row["Description"], re.I):
            groups[row["Value"]] = {key: row[key] for key in ("Description", "Recommended", "Reference")}
    if not groups or not set(map(str, expected.values())).issubset(groups):
        raise ValueError("IANA Supported Groups lacks the reviewed code points")
    return groups


class Publication(HTMLParser):
    fields = {"pub-title", "pub-release-date", "pub-planning-note", "pub-history-container"}
    void = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}

    def __init__(self, data):
        super().__init__(convert_charrefs=True)
        self.stack, self.links, self.words = [], [], []
        self.parts = {field: [] for field in self.fields}
        self.feed(data.decode("utf-8-sig"))
        self.close()

    def handle_starttag(self, tag, attrs):
        attr = dict(attrs)
        if tag == "a" and attr.get("href"):
            self.links.append(attr["href"])
        if tag not in self.void:
            self.stack.append((tag, attr.get("id")))

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, -1, -1):
            if self.stack[i][0] == tag:
                del self.stack[i:]
                break

    def handle_data(self, data):
        if not data.strip() or any(tag in {"script", "style"} for tag, _ in self.stack):
            return
        self.words.append(data)
        for _, key in self.stack:
            if key in self.parts:
                self.parts[key].append(data)

    def field(self, name):
        return " ".join(" ".join(self.parts[name]).split())


def fips_signal(url, fetch):
    page = Publication(fetch(url))
    record = {key: page.field(key) for key in sorted(page.fields)}
    if not all(record[key] for key in ("pub-title", "pub-release-date", "pub-history-container")):
        raise ValueError("NIST publication format changed at " + url)
    errata = {}
    for link in sorted(set(page.links)):
        target = urljoin(url, link)
        parsed = urlparse(target)
        if re.search(r"errata|potential[-_]updates", parsed.path, re.I):
            if parsed.scheme != "https" or parsed.hostname not in {"csrc.nist.gov", "nvlpubs.nist.gov"}:
                raise ValueError("Unexpected NIST errata host")
            errata[target] = hashlib.sha256(fetch(target)).hexdigest()
    record["errata_sha256"] = errata
    return record


def nist_discovery(data):
    text = " ".join(Publication(data).words)
    numbers = sorted(set(re.findall(r"\bFIPS\s+(2\d\d)\b", text, re.I)))
    if not {"203", "204", "205"}.issubset(numbers):
        raise ValueError("NIST PQC standardization page format changed")
    return numbers


def bip_candidates(data):
    candidates = {}
    for row in data.decode("utf-8").split("\n|-"):
        cells = [line[2:].strip() for line in row.splitlines() if line.startswith("| ")]
        if len(cells) < 6:
            continue
        number = re.fullmatch(r"\[\[bip-(\d+)\.(?:md|mediawiki)\|\d+\]\]", cells[0])
        if number and (PQC_TITLE.search(cells[2]) or number[1] in {"0360", "0361"}):
            candidates["bip" + number[1]] = {"title": cells[2], "status": cells[5], "file": cells[0][2:].split("|", 1)[0]}
    if not candidates:
        raise ValueError("Bitcoin proposal index format changed")
    return candidates


def ecosystem_signals(fetch):
    root = "https://raw.githubusercontent.com/"
    kms = json.loads(fetch(root + "boto/botocore/develop/botocore/data/kms/2014-11-01/service-2.json"))
    shapes = kms.get("shapes", {})
    values = {}
    for field in ("KeySpec", "KeyUsageType"):
        terms = shapes.get(field, {}).get("enum", [])
        if not isinstance(terms, list) or not terms or not all(isinstance(term, str) for term in terms):
            raise ValueError("AWS KMS model no longer exposes " + field)
        values[field] = sorted(terms)
    s3 = json.loads(fetch(root + "boto/botocore/develop/botocore/data/s3/2006-03-01/service-2.json"))
    s3_shapes = s3["shapes"]
    encryption = s3_shapes["ServerSideEncryption"].get("enum")
    if not isinstance(encryption, list) or "AES256" not in encryption:
        raise ValueError("S3 model lacks encryption modes")
    signals = {"aws_kms": values, "s3_encryption": sorted(encryption)}
    documents = {
        "cabf_tls_baseline": ("cabforum/servercert/main/docs/BR.md", b"Baseline Requirements"),
        "esplora": ("Blockstream/esplora/master/API.md", b"/outspends"),
        "cloudflare_origin": ("cloudflare/cloudflare-docs/production/src/content/docs/ssl/post-quantum-cryptography/pqc-to-origin.mdx", b"X25519MLKEM768"),
    }
    for key, (path, marker) in documents.items():
        data = fetch(root + path).replace(b"\r\n", b"\n")
        if marker not in data:
            raise ValueError("Unexpected document format for " + key)
        signals[key] = hashlib.sha256(data).hexdigest()
    return signals


def collect(registry, fetch=download):
    sources = registry["sources"]
    watched = {key for key, value in sources.items() if value["kind"] == "rfc"}
    def nist_records():
        records = {"nist_programme_fips_numbers": nist_discovery(fetch(NIST_PQC))}
        for key, source in sources.items():
            if source["kind"] == "nist":
                records[key] = fips_signal(source["url"], fetch)
        return records

    tasks = {
        "bitcoin_proposals": lambda: bip_candidates(fetch("https://raw.githubusercontent.com/bitcoin/bips/master/README.mediawiki")),
        "ietf": lambda: rfc_signals(fetch(RFC_INDEX), watched),
        "iana_groups": lambda: iana_signals(fetch(IANA_GROUPS), registry["hybridGroups"]),
        "nist": nist_records,
        "ecosystem": lambda: ecosystem_signals(fetch),
    }
    for key, source in sources.items():
        if source["kind"] == "bip":
            url = "https://raw.githubusercontent.com/bitcoin/bips/master/bip-" + key[3:] + ".mediawiki"
            def bip_signal(url=url):
                data = fetch(url)
                if b"<pre>" not in data[:150] or b"BIP:" not in data[:150]:
                    raise ValueError("Unexpected BIP document at " + url)
                return hashlib.sha256(data.replace(b"\r\n", b"\n")).hexdigest()
            tasks[key] = bip_signal
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
        jobs = {key: pool.submit(task) for key, task in tasks.items()}
        result = {}
        for key, job in jobs.items():
            try:
                value = job.result()
                if key == 'nist':
                    result.update(value)
                else:
                    result[key] = value
            except (OSError, ValueError, KeyError, ET.ParseError, csv.Error) as error:
                raise ValueError(key + " — " + str(error)) from error
        return result


def changed_sources(previous, current):
    labels = {"iana_groups": "IANA TLS Supported Groups", "nist_programme_fips_numbers": "NIST PQC"}
    changed = []
    for key in sorted(set(previous) | set(current)):
        old, new = previous.get(key), current.get(key)
        if old == new:
            continue
        if key == "ietf":
            for field in ("tracked", "pqc_title_matches"):
                changed.extend(changed_sources((old or {}).get(field, {}), (new or {}).get(field, {})))
        elif key in {"bitcoin_proposals", "ecosystem"}:
            changed.extend(changed_sources(old or {}, new or {}))
        elif re.fullmatch(r"(?:rfc|bip|fips)\d+", key):
            prefix, number = re.fullmatch(r"([a-z]+)(\d+)", key).groups()
            changed.append(f"{prefix.upper()} {int(number)}")
        else:
            names = {"aws_kms": "AWS KMS", "s3_encryption": "AWS S3", "esplora": "Esplora",
                     "cabf_tls_baseline": "CA/Browser Forum", "cloudflare_origin": "Cloudflare"}
            changed.append(labels.get(key, names.get(key, key)))
    return sorted(set(changed))


def write_status(path, registry, state, changes=(), proposals=None):
    if path is None:
        return
    payload = {"version": registry["version"], "reviewedOn": registry["reviewedOn"],
               "checkedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
               "state": state, "changes": list(changes)}
    payload["bitcoinProposals"] = [
        {"number": int(key[3:]), **details, "url": "https://github.com/bitcoin/bips/blob/master/" + details["file"]}
        for key, details in sorted((proposals or {}).items())
    ]
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--accept", action="store_true", help="write a new candidate snapshot for manual review and a pull request")
    parser.add_argument("--status-file", type=Path, help="write the dated upstream comparison for the website")
    parser.add_argument("--candidate-file", type=Path, help="save the observed data separately for review")
    options = parser.parse_args()
    registry = json.loads(REGISTRY.read_text(encoding="utf-8"))
    try:
        data = collect(registry)
    except (OSError, ValueError, KeyError, ET.ParseError, csv.Error) as error:
        write_status(options.status_file, registry, "unavailable")
        print("Unable to verify authoritative sources: " + str(error), file=sys.stderr)
        return 2
    current = json.dumps(data, ensure_ascii=False, sort_keys=True, indent=2) + "\n"
    previous = BASELINE.read_text(encoding="utf-8") if BASELINE.exists() else ""
    if options.candidate_file:
        options.candidate_file.write_text(current, encoding="utf-8")
    changes = changed_sources(json.loads(previous or "{}"), data)
    write_status(options.status_file, registry, "changed" if changes else "matches", changes, data["bitcoin_proposals"])
    if not changes:
        print("Official source metadata matches the reviewed snapshot.")
        return 0
    difference = difflib.unified_diff(previous.splitlines(), current.splitlines(), fromfile="reviewed", tofile="upstream", lineterm="")
    print("\n".join(difference))
    if options.accept:
        BASELINE.parent.mkdir(exist_ok=True)
        temporary = BASELINE.with_suffix(".tmp")
        temporary.write_text(current, encoding="utf-8")
        temporary.replace(BASELINE)
        print("Candidate snapshot saved. Review the affected rules before committing.")
        return 0
    print("Official sources changed. Review the differences and add relevant rule tests.")
    return 1


if __name__ == "__main__":
    sys.exit(main())
