import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSiteReport, sampleReport } from '../web/site-report.mjs';
import { handshakeGroups, legacyEvidence, forcedHandshakeVerified, defaultRequestVerified } from '../web/tls-observations.mjs';
import { matchesSiteObservation, parseClient, clientExample, websiteScope } from '../web/materials.mjs';
import { emptyProject, evaluate, makeRecord, markdown, readProject } from '../web/reports.mjs';
import { localCheck } from '../web/migration.mjs';
import { replay } from '../scripts/replay-report.mjs';

const rsaCipher = 'TLS_RSA_WITH_AES_256_GCM_SHA384';
const legacyApi = {
  tlsVersion: 'TLSv1.3', helloRetryRequest: false, keyExchangeGroup: 'X25519', keyExchangeHex: '0x001d',
  cipherSuite: 'TLS_AES_256_GCM_SHA384', probeMethod: 'pq-client-hello', minTlsVersion: 'TLSv1.0',
  acceptsRsaKeyExchange: 'accepted', rsaKeyExchangeCipher: rsaCipher, serverHeader: 'TencentEdgeOne'
};

test('the public API shape retains the EdgeOne hint, unattributed group and positive compatibility evidence', () => {
  const report = buildSiteReport({ ...sampleReport, domain: 'checkout.example.org', provider: null, raw: legacyApi });
  assert.equal(report.cdnProvider, 'Tencent EdgeOne');
  assert.equal(report.edgeHint, true);
  assert.equal(report.tls.facts.group, '');
  assert.equal(report.tls.facts.reportedGroup, 'X25519');
  assert.equal(report.tls.facts.stage, 'ServerHello');
  assert.equal(report.tls.facts.tls10, 'accepted');
  assert.equal(report.tls.facts.tls11, 'unreported');
  assert.equal(report.tls.facts.tls12, 'accepted');
  assert.equal(report.tls.facts.rsaCipher, rsaCipher);
  assert.doesNotMatch(report.headline, /传统密钥交换/);
  for (const serverHeader of ['nginx', 'unrelated-TencentEdgeOne.example']) {
    assert.equal(buildSiteReport({ ...sampleReport, raw: { serverHeader } }).cdnProvider, null);
  }
});

test('groups retain their connection and message, including a certificate connection with a hybrid group', () => {
  const group = 'X25519MLKEM768';
  const raw = { ...legacyApi, keyExchangeGroup: group };
  for (const [retry, source] of [[false, 'server-hello'], [true, 'hello-retry-request']]) {
    const current = { ...raw, helloRetryRequest: retry, keyExchangeGroupSource: source, certificateConnectionGroup: 'X25519' };
    const report = buildSiteReport({ ...sampleReport, raw: current });
    assert.equal(report.tls.facts.group, group);
    assert.equal(report.transport.find(row => row.label === '服务端选中的密钥组').value, retry ? null : group);
    assert.equal(report.identity.facts.certificateGroup, 'X25519');
    assert.equal(handshakeGroups({ ...current, helloRetryRequest: !retry }).group, '');
  }
  const certOnly = { ...raw, keyExchangeGroupSource: 'certificate-connection' };
  assert.equal(handshakeGroups(certOnly).group, '');
  assert.equal(handshakeGroups(certOnly).certificateGroup, group);
  assert.equal(handshakeGroups(raw).reportedGroup, group);
  assert.equal(handshakeGroups({ ...raw, tlsVersion: 'TLSv1.2', keyExchangeGroupSource: 'server-hello' }).group, '');
  assert.equal(legacyEvidence({ helloRetryRequest: true, minTlsVersion: 'TLSv1.3' }).tls13, 'unreported');
});

test('disconnects, generic alerts, bare negative summaries and missing RSA suite never prove a refusal', () => {
  const base = { ...legacyApi, minTlsVersion: 'TLSv1.2', acceptsRsaKeyExchange: 'rejected', rsaKeyExchangeCipher: null };
  assert.equal(legacyEvidence(base).rsaStatus, 'unconfirmed');
  assert.equal(legacyEvidence(base).tls10, 'unreported');
  assert.equal(legacyEvidence({ ...base, acceptsRsaKeyExchange: 'accepted' }).rsaStatus, 'inconclusive');
  for (const outcome of ['reset', 'closed', 'timeout', 'handshake_failure', 'protocol_version']) {
    const item = { outcome };
    const facts = legacyEvidence({ ...base, legacyProbes: { tls10: item, staticRsa: item } });
    assert.equal(facts.tls10, outcome);
    assert.equal(facts.rsaStatus, outcome);
    assert.equal(facts.rsaCipher, undefined);
  }
  const mismatch = { outcome: 'server-hello', version: 'TLSv1.2', cipher: 'TLS_ECDHE_RSA_WITH_AES_256_GCM_SHA384' };
  const facts = legacyEvidence({ legacyProbes: { tls10: mismatch, staticRsa: mismatch } });
  assert.equal(facts.tls10, 'inconclusive');
  assert.equal(facts.rsaStatus, 'inconclusive');
});

test('default and hybrid-only imports stay distinct, scoped and dated', async () => {
  const model = buildSiteReport(sampleReport, true);
  const make = change => parseClient(JSON.stringify({ ...clientExample, ...change }));
  const current = make({});
  assert.ok(matchesSiteObservation(model, current));
  assert.ok(defaultRequestVerified(current.facts));
  assert.equal(forcedHandshakeVerified(current.facts), false);
  for (const change of [{ host: 'other.example' }, { serverIp: '192.0.2.11' }, { example: false }, { observedAt: '2026-12-01T00:00:00Z' }])
    assert.equal(matchesSiteObservation(model, make(change)), false);
  assert.throws(() => make({ transport: 'quic' }), /TCP 443/);
  const forced = make({ method: 'forced', offeredGroups: [clientExample.group], expectedResponse: null, httpStatus: null });
  assert.ok(forcedHandshakeVerified(forced.facts));
  assert.equal(defaultRequestVerified(forced.facts), false);
  assert.equal(evaluate(await makeRecord(emptyProject().project, 'https', forced.facts, forced.options)).code, 'observed');
  for (const extra of [{ offeredGroups: [] }, { offeredGroups: [clientExample.group, 'X25519'] }, { group: 'X25519' },
    { handshakeCompleted: false }, { hostnameAndChainVerified: false }]) {
    assert.equal(forcedHandshakeVerified(make({ method: 'forced', offeredGroups: [clientExample.group], ...extra }).facts), false);
  }
  const scoped = localCheck(model.tls, 'shop.example.org', '2001:db8::1');
  assert.match(scoped.command, /-connect \[2001:db8::1\]:443 -servername shop\.example\.org/);
  assert.match(scoped.command, /-verify_hostname shop\.example\.org/);
});

test('project JSON, Markdown, offline comparisons and CI keep individual compatibility outcomes', async () => {
  const project = emptyProject();
  async function record(raw, day) {
    const report = { ...sampleReport, raw, scannedAt: '2026-12-0' + day + 'T01:00:00Z' };
    return makeRecord(project.project, 'https', buildSiteReport(report).tls.facts, websiteScope(report.domain, report, 'https'));
  }
  const cleared = { ...legacyApi, minTlsVersion: 'TLSv1.2', acceptsRsaKeyExchange: 'rejected', rsaKeyExchangeCipher: null,
    legacyProbes: { tls10: { outcome: 'protocol_version' }, staticRsa: { outcome: 'no_shared_cipher' } } };
  const before = await record(cleared, 5), after = await record(legacyApi, 6);
  const restored = readProject(JSON.stringify({ ...project, records: [before, after] }));
  assert.deepEqual(restored.records[1].facts, after.facts);
  assert.equal(evaluate(after).code, 'action');
  const changes = replay(restored).comparisons[0];
  for (const key of ['tls10', 'rsaStatus', 'rsaCipher']) assert.ok(changes.fields.includes(key));
  assert.equal(changes.regression, true);
  assert.ok(markdown(restored, 'en').includes('TLS\\_RSA\\_WITH\\_AES\\_256\\_GCM\\_SHA384'));
  const interrupted = await record({ ...cleared, legacyProbes: { tls10: { outcome: 'reset' }, staticRsa: { outcome: 'closed' } } }, 5);
  assert.equal(replay({ ...project, records: [interrupted, after] }).comparisons[0].regression, false);
  const old = { ...before, revision: 2, facts: { kind: 'endpoint', group: 'X25519', protocol: 'TLSv1.3', stage: 'ServerHello', method: 'pq-client-hello' } };
  const imported = readProject(JSON.stringify({ ...project, records: [old] })).records[0];
  assert.equal(evaluate(imported, 2).code, 'action');
  assert.equal(evaluate(imported).code, 'missing');
});
