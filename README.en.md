# PQC Migration Kit

[简体中文](README.md) · English · [Online toolkit](https://aigeekops.github.io/pqc-migration-kit/?lang=en) · [Sample report](https://aigeekops.github.io/pqc-migration-kit/board-shop.example?lang=en)

An open-source toolkit for developers and operators upgrading the cryptography of services they deploy. Check the configuration in use, follow the remediation steps in the report, and keep evidence from the retest. The browser, offline CLI and GitHub Action share a versioned rule engine.

## Four checks

| Check | Input | Evidence you get |
| --- | --- | --- |
| Website HTTPS | Public hostname or HTTPS URL | Negotiated TLS version and key exchange group, legacy protocol and static RSA probe results, certificate chain and trust check |
| Local certificates and public keys | PEM certificate, PEM public key or OpenSSH public key | Public key algorithm, certificate issuer signature and validity. Verify deployment and client trust in the actual environment |
| Storage encryption | AWS CLI JSON from `GetBucketEncryption`, `HeadObject` or `DescribeKey` | New-object defaults, encryption metadata for a specific object version, and the permitted use and state of a KMS key |
| Bitcoin payments | Mainnet transaction ID, `TXID:vout`, address or explorer link | Output script, public key visibility and spend status. Match the payment output to the merchant’s order record |

## From findings to verification

1. **Record the baseline.** Save the current observation for an endpoint, certificate or object. Each report shows the finding, next action and acceptance criteria.
2. **Make changes in staging.** The self-managed NGINX guide shows where to edit, the required versions and the configuration to change. Read and copy individual configuration snippets and retest commands, or copy the full migration checklist.
3. **Retest the same asset.** For HTTPS, import a handshake and request from a supported browser or SDK, including the negotiated group, certificate verification and application response. The project report prioritizes earlier observations collected under matching conditions.

The public report identifies the hostname, IP, TCP port 443 and observation time. A group counts as selected only when the probe identifies the handshake that supplied it. Unattributed values stay visible separately. A TencentEdgeOne Server header identifies a possible edge service in the page and saved record. Confirm that you manage the TLS endpoint to open the NGINX guide.

Import a local retest under **Hybrid key exchange checks**. A `forced` record supplies exactly one target in `offeredGroups`, the final group and certificate verification. A `default` application request also includes its HTTP status and expected result. Records for the same hostname and node collected at or after the public observation appear alongside it with their own timestamps. Internal endpoints can be assessed separately. See the [probe evidence contract](ARCHITECTURE.md#website-probe-evidence).

## Project reports and CI

- **Keep and share evidence.** Save or delete local observations, compare retests and export JSON or Markdown. The domain link opens the latest available report. Print or save a PDF to retain a single observation.
- **Reassess offline.** Node.js 24 replays saved evidence. CI can fail when the latest two comparable real observations go from verified to requiring action or a previously refused legacy protocol or static RSA offer is accepted again. Resets, timeouts and unspecified rejection reasons stay inconclusive. [GitHub Action](action.yml)
- **Track standards.** Rules retain a version, references and replayable fixtures. A scheduled workflow checks upstream sources, and maintainers review changes before updating assessments. [Standards](https://aigeekops.github.io/pqc-migration-kit/?lang=en#/standards) · [Changelog](https://aigeekops.github.io/pqc-migration-kit/?lang=en#/updates) · [Standards maintenance guide (Chinese)](docs/standards-maintenance.md)

```sh
node scripts/replay-report.mjs project.json --lang en --fail-on-regression
```

## Data handling

The browser parses certificates, public keys and AWS configuration locally. Public lookups send the normalized hostname to the configured TLS probe or the requested transaction ID or address to the mainnet index. Projects are stored in local IndexedDB. JSON exports contain selected evidence and project-scoped asset identifiers. The website, reports and Markdown checklists support English and Simplified Chinese.

## Local preview and contributions

```sh
python3 -B scripts/preview.py --port 8000
```

Open the [local preview](http://127.0.0.1:8000/?lang=en). To check live hostnames from the preview, set `TLS_PROBE_URL` and run `node scripts/configure-probe.mjs`. The probe must expose an HTTPS JSON endpoint with a `domain` query parameter and allow the preview site’s origin when hosted elsewhere. [Probe examples](test/evidence.test.mjs) · [Architecture (Chinese)](ARCHITECTURE.md) · [Contributing](CONTRIBUTING.en.md)

Checking an enrolled site starts a fresh `GET /`. A Go TLS client uses its default groups, verifies the hostname and certificate chain, and reads the negotiated TLS version, group and first final HTTP status on that connection. It preserves redirects and error statuses such as 404. For other domains the page shows available public probe observations and explains why a fresh request was unavailable.

Pages also collects eight observations on one IP for the repository's site during deployments and daily refreshes. The collector tests four TLS versions, static RSA on TLS 1.2, a hybrid-only handshake, a default HTTPS request, and certificate trust. The report includes individual timestamps and the original JSON.

To collect evidence for a custom domain, publish `{"repository":"OWNER/REPO"}` at `/.well-known/pqc-migration-kit.json` on that domain and set the repository variable `PQC_SITE` to its hostname. For a local run, use Python 3 and OpenSSL 3.5+, then choose the output file in the website's client record dialog.

```sh
GITHUB_REPOSITORY=OWNER/REPO python3 scripts/collect_site.py --site www.example.org --output site.json
```

For on-demand checks of your own site, set the single target `SITE_HOST` and frontend origin `APP_ORIGIN` in `live-probe/wrangler.jsonc`. With Node.js 24 and Go 1.27 installed, run `npm ci` and `npx wrangler deploy` in `live-probe/`. Set the Pages repository variable `PQC_LIVE_URL` to the Worker's HTTPS `/check` endpoint and redeploy Pages. Only the ownership-verified `PQC_SITE` uses that endpoint.

[Apache License 2.0](LICENSE)
