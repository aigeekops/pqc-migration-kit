import { stat, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { translate } from '../web/i18n.mjs';
import catalog from '../web/standards.mjs';
import { readProject, evaluate, compareRecords, rules } from '../web/reports.mjs';
import { compatibilityRegressions } from '../web/tls-observations.mjs';

export function replay(project, locale = 'zh') {
  const finding = (result) => ({
    ...result,
    summary: translate(result.summary, locale),
    next: translate(result.next, locale)
  });
  const records = project.records.map((r) => ({
    id: r.id,
    area: r.area,
    subject: r.subject,
    source: r.source,
    sample: r.sample,
    observedAt: r.observedAt,
    rule: rules[r.area].id,
    savedRevision: r.revision,
    currentRevision: rules[r.area].revision,
    atSave: finding(evaluate(r, r.revision)),
    current: finding(evaluate(r))
  }));
  const groups = new Map();
  for (const r of project.records) {
    if (r.sample || !r.subject || !r.condition || !r.observedAt) continue;
    const key = JSON.stringify([r.area, r.subject, r.source, r.condition]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const comparisons = [];
  for (const list of groups.values()) {
    list.sort((a, b) => a.observedAt.localeCompare(b.observedAt));
    const latest = list.at(-1),
      timestamps = new Map();
    for (const r of list) {
      const others = timestamps.get(r.observedAt) || [];
      others.push(r);
      timestamps.set(r.observedAt, others);
    }
    const times = [...timestamps.keys()];
    if (times.length < 2) continue;
    const before = timestamps.get(times.at(-2)),
      after = timestamps.get(latest.observedAt);
    // Conflicting observations at the same upstream timestamp cannot establish a regression.
    const conflict = (rows) =>
      rows.some((r) => JSON.stringify(r.facts) !== JSON.stringify(rows[0].facts));
    if (conflict(before) || conflict(after)) continue;
    const first = before[0],
      last = after[0],
      result = compareRecords(first, last);
    comparisons.push({
      before: first.id,
      after: last.id,
      fields: result.changes,
      label: translate(result.label, locale),
      regression: result.changes.length > 0 && (
        (evaluate(first).code === 'verified' && evaluate(last).code === 'action') ||
        (last.area === 'https' && compatibilityRegressions(first.facts, last.facts).length > 0)
      )
    });
  }
  return {
    format: 'pqc-replay/1',
    project: project.project,
    ruleset: catalog.version,
    records,
    comparisons
  };
}

async function main(args) {
  const usage =
    '用法：node scripts/replay-report.mjs REPORT.json [--fail-on-regression] [--lang zh|en]';
  const index = args.indexOf('--lang');
  const locale = index < 0 ? 'zh' : args[index + 1];
  if (!['en', 'zh'].includes(locale)) throw new Error(translate(usage, 'en'));
  if (index >= 0) args.splice(index, 2);
  const fail = args.includes('--fail-on-regression');
  const paths = args.filter((arg) => arg !== '--fail-on-regression');
  try {
    if (paths.length !== 1 || paths[0].startsWith('--')) throw new Error(usage);
    const file = await stat(paths[0]);
    if (!file.isFile() || file.size > 4_000_000) throw new Error('请选择上限为 4 MB 的报告文件。');
    const result = replay(readProject(await readFile(paths[0], 'utf8')), locale);
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    if (fail && result.comparisons.some((c) => c.regression)) process.exitCode = 1;
  } catch (error) {
    throw new Error(translate(error.message, locale));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 2;
  });
