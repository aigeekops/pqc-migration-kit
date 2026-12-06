import { normalizeDomain } from './evidence.mjs';
import { matchesSiteObservation, parseClient } from './materials.mjs';
import { validTime } from './reports.mjs';
import { nodeAddress } from './tls-observations.mjs';

const attempts = ['tls10', 'tls11', 'tls12', 'tls13', 'staticRsa'];
const outcomes = new Set(['server-hello', 'protocol_version', 'no_shared_cipher', 'handshake_failure',
  'reset', 'closed', 'timeout', 'certificate_error', 'client_unavailable', 'inconclusive']);

export function collectedEvidence(report) {
  const batch = report?.collection;
  if (batch?.schema !== 1 || !report.raw || !validTime(report.scannedAt) || !validTime(batch.completedAt) ||
      !nodeAddress(report.resolvedIp) || !Array.isArray(batch.clients) || batch.clients.length > 2 ||
      typeof batch.defaultPath !== 'string' || !/^\/[a-zA-Z0-9/_.%~-]{0,199}$/.test(batch.defaultPath)) return null;
  const start = Date.parse(report.scannedAt), end = Date.parse(batch.completedAt);
  const within = value => validTime(value) && Date.parse(value) >= start && Date.parse(value) <= end;
  if (end < start || end - start > 300000) return null;
  const model = { domain: report.domain, ip: report.resolvedIp, observedAt: report.scannedAt, sample: false };
  const clients = new Map();
  for (const input of batch.clients) {
    try {
      const record = parseClient(JSON.stringify(input));
      if (clients.has(input.method) || !within(input.observedAt) || !outcomes.has(input.outcome) ||
          !matchesSiteObservation(model, record)) return null;
      record.probeOutcome = input.outcome;
      record.collector = true;
      clients.set(input.method, record);
    } catch { return null; }
  }
  const probes = report.raw.legacyProbes || {};
  const measured = attempts.filter(key => within(probes[key]?.observedAt) && outcomes.has(probes[key].outcome));
  if (attempts.some(key => probes[key] && !measured.includes(key))) return null;
  return { clients, measured, count: measured.length + clients.size + Number(within(batch.certificateAt)), total: 8 };
}

export function importedSiteReport(input) {
  const invalid = () => new Error('请选择采集器生成的完整网站 JSON 记录。');
  if (input.length > 128000) throw invalid();
  let report;
  try {
    report = JSON.parse(input);
    if (report.domain !== normalizeDomain(report.domain) || collectedEvidence(report)?.count !== 8 ||
        !Array.isArray(report.chain) || report.chain.length > 20) throw invalid();
  } catch { throw invalid(); }
  delete report.publication;
  delete report.stale;
  return { ...report, imported: true };
}
