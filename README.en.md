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

A public HTTPS check measures the endpoint serving the submitted hostname. When the report identifies a CDN, it retains the visitor-facing TLS and certificate results and prompts you to retest your self-managed origin. For internal services, import a local client observation and inspect public certificates and keys in the browser.

## Project reports and CI

- **Keep and share evidence.** Save or delete local observations, compare retests and export JSON or Markdown. The domain link opens the latest available report. Print or save a PDF to retain a single observation.
- **Reassess offline.** Use Node.js 24 to replay previously collected evidence. With regression checking enabled, CI fails when the latest two comparable real observations go from verified to requiring action. [GitHub Action](action.yml)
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

[Apache License 2.0](LICENSE)
