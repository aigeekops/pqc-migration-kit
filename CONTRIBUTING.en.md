# Contributing

[简体中文](CONTRIBUTING.md) · English

Contributions can add a repeatable measurement, a migration step or a standards update. Use public material, synthetic fixtures or redacted observations.

## Change a rule

1. Identify the protected asset and what the evidence establishes. Record the primary source, its status and the review date in the [standards catalog](web/standards.json). Preserve the distinction between a draft, a published RFC, a registry value and a product capability.
2. Update the parser and the asset and measurement conditions in [materials](web/materials.mjs). Keep the persisted facts to those required for evaluation. Describe who can make the change, the first action and the evidence required to accept it. [Migration tasks](web/migration.mjs)
3. Preserve the previous revision and add a dated release entry with the source and the impact on historical records. Cover success, a plausible false positive and missing evidence. For TLS, distinguish an initial server response, a retry and a completed request by a real client. The browser and command-line tool use the same evaluators. [Versioned rules](web/reports.mjs) · [Fixtures](web/cases.mjs)
4. Run the tests and include the primary source, relevant fields, affected scope and retest results in the pull request.

```sh
node --test test/*.test.mjs
python3 -B -m unittest discover -s test -p 'test_*.py'
```

## Maintain the two languages

Update both the Chinese interface text and the [English catalog](web/locales/en.json). Translate the finding, evidence labels, next step and acceptance criteria together, so both languages describe the same scope. Keep externally supplied certificate names, key identifiers, commands and user assignments intact. Use locale-aware messages for dynamic labels and bind raw identifiers as verbatim values. Keep rule IDs, decision codes and saved evidence independent of language.

Open the same report with `?lang=en` and `?lang=zh`. Check keyboard focus, phone layout, a partly filled form, a shared domain link and an exported handoff. For more on the four evidence paths and the versioned rules, see the [project overview](README.en.md).

## Review upstream changes

The scheduled job runs daily at 03:17 UTC. Follow the runbook for adoption criteria, monitor exit codes, candidate snapshots, rule revisions and release checks. [Standards maintenance guide (Chinese)](docs/standards-maintenance.md)

## Preview and publish

Follow the [local preview instructions](README.en.md#local-preview-and-contributions). The interactive board shop stories are in [stories.mjs](web/stories.mjs) and [story.mjs](web/story.mjs). The original video has a separate [English subtitle track](web/media/four-crypto-checks.en.vtt). Re-rendering that archived clip requires ffmpeg, a CJK font and an optional canvas dependency.

```sh
npm install --no-save --package-lock=false @napi-rs/canvas@0.1.100
node scripts/render-lesson.mjs
```

If font detection fails, set `PQC_CJK_FONT` to a local font file. The output is `web/media/four-crypto-checks.mp4`. Check subtitle timings when changing a scene. Pull requests run tests and pushes to `main` publish the site once GitHub Pages is configured. The maintainer identity is `jadepam`. Contributors should retain their own Git authorship.
