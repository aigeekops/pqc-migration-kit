"""Collect HTTPS evidence for the publishing repository's own site."""

import argparse
import datetime as dt
import http.client
import ipaddress
import json
import os
from pathlib import Path
import re
import socket
import ssl
import subprocess
import tempfile


GROUP = "X25519MLKEM768"
CLIENT = os.environ.get("PQC_OPENSSL", "openssl")
VERSIONS = {"tls10": "-tls1", "tls11": "-tls1_1", "tls12": "-tls1_2", "tls13": "-tls1_3"}


def now():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def public_address(host):
    addresses = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    for family, _, _, _, address in sorted(addresses, key=lambda result: result[0] != socket.AF_INET):
        ip = ipaddress.ip_address(address[0])
        if family in (socket.AF_INET, socket.AF_INET6) and ip.is_global and not ip.is_multicast:
            return str(ip)
    raise ValueError(f"No publicly routable address for {host}")


def run_client(host, ip, flags, request=""):
    peer = f"[{ip}]:443" if ":" in ip else f"{ip}:443"
    args = [CLIENT, "s_client", "-connect", peer, "-servername", host, "-verify_hostname", host,
            "-verify_return_error", *flags]
    try:
        result = subprocess.run(args, input=request.encode("ascii"), capture_output=True, timeout=9)
    except subprocess.TimeoutExpired as timeout:
        return (timeout.stdout or b"").decode("latin1"), (timeout.stderr or b"").decode("latin1"), "timeout"
    return result.stdout.decode("latin1"), result.stderr.decode("latin1"), None


def field(text, key):
    match = re.search(r"^" + re.escape(key) + r":[ \t]*([^\r\n]+)", text, re.MULTILINE)
    return match[1].strip() if match else None


def handshake(stderr, error):
    protocol = field(stderr, "Protocol version")
    cipher = field(stderr, "Ciphersuite")
    if "CONNECTION ESTABLISHED" in stderr.splitlines() and protocol and cipher:
        return {"outcome": "server-hello", "version": "TLSv1.0" if protocol == "TLSv1" else protocol,
                "cipher": cipher, "group": field(stderr, "Negotiated TLS1.3 group"),
                "signature": field(stderr, "Signature type"),
                "verified": field(stderr, "Verification") == "OK", "finished": True}
    if error:
        return {"outcome": error}
    for pattern, outcome in [
        (r"alert protocol version\b", "protocol_version"),
        (r"alert handshake failure\b", "handshake_failure"),
        (r"certificate verify failed|verify error:num=", "certificate_error"),
        (r"no protocols available|no ciphers available|no cipher match", "client_unavailable"),
        (r"errno=(54|104)\b|connection reset by peer", "reset"),
        (r"unexpected eof|connection closed", "closed"),
    ]:
        if re.search(pattern, stderr, re.IGNORECASE):
            return {"outcome": outcome}
    return {"outcome": "inconclusive"}


def attempt(host, ip, flags=(), path=None):
    observed = now()
    request = f"HEAD {path} HTTP/1.1\r\nHost: {host}\r\nConnection: close\r\n\r\n" if path else ""
    stdout, stderr, error = run_client(host, ip, ["-brief", *flags, *(["-ign_eof"] if path else [])], request)
    result = handshake(stderr, error)
    result["observedAt"] = observed
    if path and result.get("finished"):
        match = re.match(r"HTTP/1\.[01] ([1-5]\d\d)\b", stdout)
        if match and "\r\n\r\n" in stdout[:65536]:
            result["httpStatus"] = int(match[1])
            result["expectedResponse"] = result["httpStatus"] == 200
    return result


def certificate(pem, position):
    flags = ["-noout", "-text", "-subject", "-issuer", "-nameopt", "RFC2253", "-dates", "-dateopt", "iso_8601"]
    text = subprocess.run([CLIENT, "x509", *flags], input=pem, text=True, capture_output=True, check=True).stdout
    def read(pattern):
        match = re.search(pattern, text, re.MULTILINE)
        return match[1].strip() if match else None
    subject = read(r"^subject=\s*(.+)")
    issuer = read(r"^issuer=\s*(.+)")
    sig = read(r"^\s*Signature Algorithm: (.+)")
    key = read(r"^\s*Public Key Algorithm: (.+)")
    bits = read(r"^\s*(?:RSA )?Public-Key: \((\d+) bit")
    if key == "rsaEncryption" and bits:
        key = f"RSA-{bits}"
    elif key == "id-ecPublicKey":
        key = "EC " + (read(r"^\s*ASN1 OID: (.+)") or (bits or ""))
    def iso(label):
        date = read("^" + label + "=(.+)")
        return date.replace(" ", "T").replace("TZ", "Z") if date else None
    return {"role": "leaf" if position == 0 else "root" if subject == issuer else "intermediate",
            "subject": subject, "issuer": issuer, "validFrom": iso("notBefore"), "validTo": iso("notAfter"),
            "crypto": {"publicKeyLabel": key, "signatureAlgorithm": sig}}


def certificate_chain(host, ip):
    observed = now()
    stdout, stderr, error = run_client(host, ip, ["-showcerts"])
    pems = re.findall(r"-----BEGIN CERTIFICATE-----[^-]+-----END CERTIFICATE-----", stdout)
    chain = [certificate(pem, i) for i, pem in enumerate(pems)]
    if chain and "Verify return code: 0 (ok)" in stdout:
        return chain, True, observed
    failed = handshake(stderr, error)["outcome"] == "certificate_error"
    return chain, False if failed else None, observed


def client_record(host, ip, client, method, result, path):
    record = {"host": host, "serverIp": ip, "observedAt": result["observedAt"], "client": client, "method": method,
              "testCase": f"HEAD {path} (HTTP 200)" if method == "default" else "TLS 1.3 / " + GROUP,
              "outcome": result["outcome"], "handshakeCompleted": result.get("finished", False),
              "protocol": result.get("version"), "group": result.get("group"),
              "hostnameAndChainVerified": result.get("verified", False if result["outcome"] == "certificate_error" else None)}
    if method == "forced":
        record["offeredGroups"] = [GROUP]
    else:
        record.update({key: result[key] for key in ("httpStatus", "expectedResponse") if key in result})
    return record


def collect(repo, host, ip, path, version):
    started = now()
    primary = attempt(host, ip, path=path)
    forced = attempt(host, ip, ["-tls1_3", "-groups", GROUP])
    probes = {}
    for key, flag in VERSIONS.items():
        # The retired versions need a capable diagnostic client. No HTTP data is sent.
        flags = [flag, "-cipher", "DEFAULT:@SECLEVEL=0"] if key in ("tls10", "tls11") else [flag]
        probes[key] = attempt(host, ip, flags)
    rsa = attempt(host, ip, ["-tls1_2", "-cipher", "kRSA"])
    if rsa.get("cipher"):
        mapping = subprocess.run([CLIENT, "ciphers", "-stdname", rsa["cipher"]], capture_output=True, text=True, check=True)
        suite = re.search(r"^\s*(TLS_RSA_WITH_\w+)\s+-\s+" + re.escape(rsa["cipher"]) + r"\s", mapping.stdout, re.MULTILINE)
        if suite:
            rsa["cipher"] = suite[1]
    probes["staticRsa"] = rsa
    chain, trusted, cert_time = certificate_chain(host, ip)
    raw = {"tlsVersion": primary.get("version"), "cipherSuite": primary.get("cipher"),
           "keyExchangeGroup": primary.get("group"), "probeMethod": "openssl-default-https",
           "handshakeSignature": primary.get("signature"),
           "legacyProbes": probes, "certificatesAvailable": bool(chain), "authorized": trusted}
    if primary.get("finished"):
        raw["helloRetryRequest"] = False  # This is the final selection, including after a retry.
        if primary.get("group"):
            raw["keyExchangeGroupSource"] = "server-hello"
    return {"domain": host, "resolvedIp": ip, "scannedAt": started, "raw": raw, "chain": chain,
            "collection": {"schema": 1, "repository": repo, "client": version, "completedAt": now(),
                           "defaultPath": path, "certificateAt": cert_time,
                           "clients": [client_record(host, ip, version, method, result, path)
                                       for method, result in (("default", primary), ("forced", forced))]}}


def repository_site(repo):
    if not re.fullmatch(r"[a-zA-Z0-9-]{1,39}/[a-zA-Z0-9_.-]{1,100}", repo or ""):
        raise ValueError("Set GITHUB_REPOSITORY to the Pages repository (owner/name)")
    owner, name = repo.split("/")
    host = owner.lower() + ".github.io"
    return host, "/" if name.lower() == host else f"/{name}/"


def verified_site(repo, site):
    host, path = repository_site(repo)
    if not site or site == host:
        return host, public_address(host), path
    if len(site) > 253 or not re.fullmatch(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}", site):
        raise ValueError("The custom site must be a public hostname")
    ip = public_address(site)
    # Pin ownership verification and all subsequent measurements to the same address.
    with socket.create_connection((ip, 443), timeout=6) as sock:
        with ssl.create_default_context().wrap_socket(sock, server_hostname=site) as tls:
            request = f"GET /.well-known/pqc-migration-kit.json HTTP/1.1\r\nHost: {site}\r\nConnection: close\r\n\r\n"
            tls.sendall(request.encode("ascii"))
            with http.client.HTTPResponse(tls) as response:
                response.begin()
                body = response.read(2049)
                if response.status != 200 or len(body) > 2048 or json.loads(body).get("repository") != repo:
                    raise ValueError("The site's HTTPS ownership declaration must name this repository")
    return site, ip, "/"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--site", help="An opted-in custom hostname (defaults to the repository's Pages host)")
    args = parser.parse_args()
    repo = os.environ.get("GITHUB_REPOSITORY")
    host, ip, path = verified_site(repo, args.site)
    version = subprocess.check_output([CLIENT, "version"], text=True).split(" (")[0].strip()
    match = re.match(r"OpenSSL (\d+)\.(\d+)", version)
    if not match or tuple(map(int, match.groups())) < (3, 5):
        raise ValueError("The collector requires OpenSSL 3.5 or newer")
    report = collect(repo, host, ip, path, version)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", dir=args.output.parent, delete=False) as tmp:
        json.dump(report, tmp, ensure_ascii=False, indent=2)
        tmp.write("\n")
    os.chmod(tmp.name, 0o644)
    os.replace(tmp.name, args.output)
    print(host, ip, report["scannedAt"], {k: v["outcome"] for k, v in report["raw"]["legacyProbes"].items()})


if __name__ == "__main__":
    main()
