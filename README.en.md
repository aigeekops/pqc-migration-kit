# Cryptography Upgrade Toolkit

[简体中文](README.md) · English

Start with something you maintain, check the evidence, and give the person making the change an acceptance test. The website, offline command and GitHub Action share a versioned rule engine. A development board order illustrates how the connection, the site's identity, the order backup and the Bitcoin payment each depend on a different use of cryptography.

## Run locally

```sh
python3 -B scripts/preview.py --port 8000
```

Open the [local website](http://127.0.0.1:8000/?lang=en) or the [sample website report](http://127.0.0.1:8000/board-shop.example?lang=en). The static site runs in a current browser with native JavaScript modules. The samples work without API keys or a package install.

| Start with | Evidence you get | Where to make changes |
| --- | --- | --- |
| A domain or HTTPS URL | The TLS group selected or requested in a retry, plus the certificate chain and trust result from a separate connection | CDN, load balancer, reverse proxy, certificate issuance and renewal |
| A PEM certificate, public key or OpenSSH public key | Public-key algorithm and, for a certificate, its issuer signature and validity | The service or signing process that uses the material |
| AWS CLI JSON | S3 bucket defaults, a particular object version's encryption metadata, or KMS key capabilities | Backup configuration or the application that uses the key |
| A Bitcoin mainnet transaction, `TXID:vout` or address | An output's locking script and spend status, or address statistics and a recent sample | The merchant's mapping from an order to a payment output |

### Languages and sharing

Use **中文 / EN** in the header at any time, including while filling out a form or reading a report. A language in the shared URL takes priority over a saved selection, followed by the browser's preferred languages. English is the fallback. Copying a domain report link includes the selected language. A clean `/<domain>` link also works. Real-domain links request the latest available observation when opened. Print or save a PDF to retain a particular result.

All four walkthroughs, checks, evidence explanations, migration tasks and the changelog are available in both languages. The language selector also applies to Markdown handoffs. JSON files use the same fields in both languages. Names entered by a maintainer, raw public identifiers and commands retain their original spelling.

### Connect a public TLS probe

Live domain checks need an HTTPS endpoint returning a JSON report for a GET request with a `domain` parameter. Enable CORS for the site's origin when hosting the endpoint elsewhere. Set the `TLS_PROBE_URL` environment variable locally, then run `node scripts/configure-probe.mjs` to generate `web/probe-config.json`. The URL is visible to the browser, so use a public endpoint without embedded credentials. The local parsers, sample website, Bitcoin index lookup and report replay work independently. [Report parser](web/evidence.mjs) · [Sample payloads](test/evidence.test.mjs)

## Verify an upgrade

1. Each check opens with an interactive three-step board shop walkthrough and its upgrade plan. Jump directly to the input if you have evidence ready, or try a fixture. The website check also covers managed CDN and self-hosted NGINX configurations.
2. Read the observation, recommended change and acceptance criteria below the input. A website check shows transport and identity together. Shared domain links open that same form with the domain filled in. To confirm a full application request, import a client observation with the target, node, client version, test case, negotiation mode, final group, trust checks, HTTP status and expected response. Client samples are marked `example: true`.
3. Save the observation with the component and owner. On a later measurement of the same asset, the report prioritizes earlier observations collected under matching conditions. Saving an observation again does not count as a retest. If a rule revision changes the assessment or the next step, the record explains the change and links to that revision.
4. Export JSON to continue in another browser or Markdown to hand off the task. Import merges records by ID. The historical demo opens a separate sample project showing how a rule revision differs from a new measurement.

## Evidence and privacy

Project reports let you delete individual records or an entire local project. The confirmation identifies the project and the number of records it contains. Export JSON first if you want a copy.

A website lookup sends the normalized hostname to the configured probe. The report includes the observed node and upstream collection time. Mainnet lookups send the requested public address or transaction ID to Blockstream and may query mempool.space for incomplete records. The merchant associates an order with a specific output locally, and can record that the project does not accept on-chain payments.

AWS JSON and public key material are parsed in the browser. Bucket defaults, a versioned object and KMS DescribeKey metadata produce separate observations. An object is linked to a key only when the identifiers match. Cross-region multi-Region keys require an ARN. When VersionId is absent, a maintainer can explicitly confirm that the object has no separate version.

Saved projects use IndexedDB. Exports contain selected measurement fields, sources, times, and the component and owner supplied by the user. SHA-256 identifiers scoped to a project allow comparison of domains, nodes, clients, orders, objects and keys. Public or predictable inputs may be identifiable by guessing. Review an export before sharing. Project files are unsigned and client measurements are self-reported.

## Rules, releases and CI

Four versioned rules and twelve replayable fixtures cover the four tools. Revision 1 describes earlier observations. Revision 2 adds asset binding and acceptance conditions. The [Standards page](http://127.0.0.1:8000/?lang=en#/standards) lists the sources behind each check, the latest comparison time and any differences or unavailable sources. The separate [changelog](http://127.0.0.1:8000/?lang=en#/updates) is available for the whole site or an individual check and explains how a revision affects older evidence. Once Pages is enabled, the daily standards workflow (03:17 UTC) compares upstream publications and registries with a reviewed snapshot. Maintainers review changes before updating rules. [Rules and releases](web/reports.mjs) · [Fixtures](web/cases.mjs) · [Reviewed snapshot](standards/reviewed.json) · [Contribution guide](CONTRIBUTING.en.md)

Use Node.js 24 to reassess an exported project offline.

```sh
node scripts/replay-report.mjs project.json --lang en
node scripts/replay-report.mjs project.json --lang en --fail-on-regression
```

The replay returns JSON. With regression checking enabled, exit code 1 means the latest two comparable, dated, non-sample observations went from verified to requiring action. Invalid input returns 2. In another repository, check out the report and invoke the composite action by a pinned commit SHA. Pass the report path, optional `language` (`en` or `zh`) and optional `fail-on-regression`. [GitHub Action](action.yml)

To publish with GitHub Pages, select GitHub Actions as the Pages source. Set repository variable `TLS_PROBE_URL` under Settings → Secrets and variables → Actions → Variables to enable live website checks. A push to `main` runs the tests and deploys the verified site. [Pages workflow](.github/workflows/pages.yml)

Released under the [Apache License 2.0](LICENSE).
