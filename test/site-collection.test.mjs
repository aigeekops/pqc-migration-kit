import test from 'node:test';
import assert from 'node:assert/strict';
import { collectedEvidence, importedSiteReport } from '../web/site-collection.mjs';
import { websiteReport } from '../web/probe-config.mjs';
import { legacyEvidence } from '../web/tls-observations.mjs';
import { buildSiteReport, sampleReport } from '../web/site-report.mjs';
import { siteVerdict } from '../web/site-verdict.mjs';
import { translate } from '../web/i18n.mjs';

const host = 'acme.github.io', ip = '192.0.2.7', stamp = '2026-12-07T01:00:00Z';
const client = { host, serverIp: ip, observedAt: stamp, client: 'OpenSSL 3.5.10', handshakeCompleted: true,
  protocol: 'TLSv1.3', group: 'X25519MLKEM768', hostnameAndChainVerified: true, outcome: 'server-hello' };
const source = () => ({
  ...structuredClone(sampleReport), domain: host, resolvedIp: ip, scannedAt: stamp,
  raw: { ...sampleReport.raw, probeMethod: 'openssl-default-https',
    legacyProbes: Object.fromEntries(['tls10','tls11','tls12','tls13','staticRsa'].map((key, i) => [
      key, { observedAt: stamp, ...(i < 2 ? {outcome: 'protocol_version'} : i < 4 ?
        {outcome: 'server-hello', version: i === 2 ? 'TLSv1.2' : 'TLSv1.3'} : {outcome:'no_shared_cipher'}) }])) },
  collection: { schema: 1, completedAt: stamp, certificateAt: stamp, defaultPath: '/app/', clients: [
    {...client, method:'forced', testCase:'handshake', offeredGroups:[client.group]},
    {...client, method:'default', testCase:'HEAD /app/ (HTTP 200)', httpStatus:200, expectedResponse:true}
  ] }
});

test('all eight attempts share a node and batch; the default request carries an HTTP outcome', () => {
  const report = source(), batch = collectedEvidence(report);
  assert.equal(batch.count, 8);
  const site = buildSiteReport(report), verdict = siteVerdict(site, batch.clients);
  const detail = verdict.checks.find(check => check.area === 'default');
  assert.equal(detail.state, 'ok');
  assert.match(translate(detail.finding, 'en'), /HTTP 200/);
  assert.equal(verdict.checks.find(check => check.area === 'forced').state, 'ok');
  for (const change of [
    r => { r.collection.clients[0].serverIp = '192.0.2.9'; },
    r => { r.collection.clients[1].observedAt = '2026-12-07T00:55:00Z'; },
    r => { r.raw.legacyProbes.tls11.observedAt = '2026-12-06T01:00:00Z'; },
    r => { delete r.raw.legacyProbes.tls10; },
  ]) {
    const bad = source(); change(bad);
    assert.throws(() => importedSiteReport(JSON.stringify(bad)));
  }
  report.publication = 'https://example.org/untrusted';
  const imported = importedSiteReport(JSON.stringify(report));
  assert.equal(imported.imported, true);
  assert.equal(imported.publication, undefined);
});

test('publication, fresh fallback, archive, abort and wrong-host results stay distinct', async t => {
  const config = { measuredDomain: host, tlsProbeUrl: 'https://ismywebsitepostquantum.vercel.app/api/v1/check' };
  t.mock.method(globalThis, 'fetch', async () => Response.json(config));
  const signal = new AbortController().signal, now = Date.parse(stamp);
  const fresh = await websiteReport(host, signal, async url => {
    assert.match(url.pathname, /measurements\/site.json$/);
    return source();
  }, now);
  assert.ok(fresh.publication);
  const calls = [];
  const read = async url => {
    calls.push(url.href);
    if (url.search) return { domain: host, raw: { minTlsVersion: 'TLSv1.2' } };
    return source();
  };
  const later = now + 48 * 3600000;
  const publicOnly = await websiteReport(host, signal, read, later);
  assert.equal(publicOnly.raw.probeContract, 'ismywebsitepostquantum-v1');
  assert.equal(calls.length, 2);
  const fallback = async url => { if (url.search) throw Error('offline'); return source(); };
  assert.equal((await websiteReport(host, signal, fallback, later)).stale, true);
  await assert.rejects(websiteReport(host, AbortSignal.abort(), fallback, later), /offline/);
  await assert.rejects(websiteReport('other.example.org', signal, async () => source(), now), /对应域名/);
});

test('the public summary never supplies a specific alert or an unsupported pass', () => {
  const facts = raw => legacyEvidence({ probeContract:'ismywebsitepostquantum-v1', ...raw });
  const modern = facts({ minTlsVersion:'TLSv1.2' });
  assert.equal(modern.tls10, 'not_negotiated');
  assert.equal(modern.tls11, 'not_negotiated');
  const old = facts({ minTlsVersion:'TLSv1.0' });
  assert.equal(old.tls10, 'accepted');
  assert.equal(old.tls11, 'attempted');
  assert.equal(old.tls13, 'unreported');
  assert.equal(legacyEvidence({minTlsVersion:'TLSv1.2'}).tls11, 'unreported');
});
