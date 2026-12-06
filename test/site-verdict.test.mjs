import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSiteReport, sampleReport } from '../web/site-report.mjs';
import { siteVerdict } from '../web/site-verdict.mjs';
import { parseClient, clientExample } from '../web/materials.mjs';
import { translate } from '../web/i18n.mjs';

const rsa = 'TLS_RSA_WITH_AES_128_GCM_SHA256';
const model = (raw = {}, extra = {}) => buildSiteReport({
  ...sampleReport, ...extra, raw: { ...sampleReport.raw, ...raw }
}, true);
const stateFor = (verdict, area) => verdict.checks.find(item => item.area === area)?.state;
const client = (data = {}) => parseClient(JSON.stringify({ ...clientExample, ...data }));

test('a TLS 1.3 observation does not mask a confirmed static RSA risk on a hosted endpoint', () => {
  const site = model({
    legacyProbes: undefined, acceptsRsaKeyExchange: 'accepted', rsaKeyExchangeCipher: rsa,
    keyExchangeGroupSource: undefined
  }, { domain: 'aigeekops.github.io', provider: { id: 'fastly' } });
  const result = siteVerdict(site);
  assert.equal(translate(result.protocol, 'en'), 'This probe observed TLS 1.3');
  assert.equal(site.tls.facts.minTlsVersion, 'TLSv1.2');
  assert.equal(result.state, 'risk');
  assert.match(translate(result.checks[0].finding, 'en'), new RegExp(rsa));
  assert.match(translate(result.checks[0].next, 'en'), /GitHub Pages support.*forward secrecy/);
  assert.equal(stateFor(result, 'connection'), 'pending');
  assert.equal(stateFor(result, 'identity'), 'plan');
  assert.ok(result.checks.some(check => check.area === 'identity' && check.state === 'ok'));
  assert.equal(stateFor(result, 'default'), 'pending');
  const direct = siteVerdict(model({ tlsVersion: 'TLSv1.2', cipherSuite: rsa, legacyProbes: undefined }));
  assert.equal(direct.state, 'risk');
});

test('unknowns and retries do not acquire a protocol or a pass from compatibility probes', () => {
  const incomplete = siteVerdict(model({ tlsVersion: undefined, helloRetryRequest: undefined, legacyProbes: undefined }));
  assert.equal(incomplete.protocol, '本次探测未取得协议版本');
  assert.equal(incomplete.state, 'pending');
  assert.equal(incomplete.checks.filter(item => item.area === 'compatibility').every(item => item.state === 'pending'), true);
  assert.ok(!incomplete.checks.some(check => /TLS 1\.[01]/.test(translate(check.finding, 'en'))));
  const refusal = siteVerdict(model({ legacyProbes: { tls12: { outcome: 'protocol_version' }, staticRsa: { outcome: 'reset' } } }));
  assert.ok(refusal.checks.some(check => check.state === 'pending' && translate(check.finding, 'en').includes('static RSA')));
  const retry = siteVerdict(model({ helloRetryRequest: true }));
  assert.equal(translate(retry.protocol, 'en'), 'Retry message reported TLS 1.3');
  assert.equal(stateFor(retry, 'connection'), 'pending');
  const fallback = siteVerdict(model({ tlsVersion: 'TLSv1.2', probeMethod: 'classical-fallback' }));
  assert.equal(translate(fallback.protocol, 'en'), 'Fallback probe observed TLS 1.2');
  assert.equal(stateFor(fallback, 'connection'), 'pending');
});

test('only matching client evidence advances its own check; actionable findings keep priority', () => {
  const chain = structuredClone(sampleReport.chain);
  chain[0].crypto = { publicKeyLabel: 'ML-DSA-65', signatureAlgorithm: 'ML-DSA-65' };
  const site = model({}, { chain });
  const forced = client({ method: 'forced', offeredGroups: [clientExample.group] });
  const records = new Map([['forced', forced], ['default', client({serverIp: '192.0.2.99'})]]);
  let result = siteVerdict(site, records);
  assert.equal(stateFor(result, 'forced'), 'ok');
  assert.equal(stateFor(result, 'default'), 'pending');
  records.set('default', client());
  assert.equal(siteVerdict(site, records).state, 'ok');
  records.set('default', client({ group: 'X25519' }));
  assert.equal(siteVerdict(site, records).state, 'plan');
  records.set('default', client({ httpStatus: 500, expectedResponse: false }));
  assert.equal(siteVerdict(site, records).state, 'failed');
  records.set('default', client({ hostnameAndChainVerified: false }));
  assert.equal(siteVerdict(site, records).state, 'risk');
  result = siteVerdict(model({ authorized: false, legacyProbes: undefined, minTlsVersion: 'TLSv1' }), records);
  assert.equal(result.checks[0].area, 'identity');
  assert.ok(result.checks.some(item => translate(item.finding, 'en').includes('TLS 1.0') && item.state === 'risk'));
});
