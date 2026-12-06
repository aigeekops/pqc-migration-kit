import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSiteReport, sampleReport } from '../web/site-report.mjs';
import { domainInUrl, reportDomain, reportUrl, sampleDomain } from '../web/site-route.mjs';
import { upgradeActions, upgradeSources, websiteEntrances } from '../web/website-upgrade.mjs';
import { translate } from '../web/i18n.mjs';

const base = new URL('https://pages.example.com/project/');
const row = (group, label) => group.find((r) => r.label === label);
function withRaw(facts, chain = sampleReport.chain) {
  return buildSiteReport({ ...sampleReport, raw: { ...sampleReport.raw, ...facts }, chain });
}

test('one website observation describes transport and identity at their respective scopes', () => {
  const report = buildSiteReport(sampleReport, true);
  assert.match(report.headline, /混合密钥组.*传统公钥/);
  assert.equal(report.transport.filter((r) => r.value).length, 6);
  assert.equal(report.certificates.filter((r) => r.value).length, 4);
  assert.equal(report.chain.length, 2);
  assert.equal(report.chain[0].subject, sampleDomain);
  assert.equal(report.chain[0].issuer, 'Board Shop Demo CA');
  assert.equal(report.chain[0].from, '2026-12-01');
  assert.equal(report.sample, true);
});
test('a retry with a hybrid group cannot fill the selected group evidence row', () => {
  const report = withRaw({ helloRetryRequest: true });
  assert.match(report.headline, /要求重试/);
  assert.equal(row(report.transport, '服务端选中的密钥组').value, null);
  assert.match(report.transportNote, /X25519MLKEM768/);
  assert.equal(report.steps[0].guide, 'tlsRetry');
});
test('a traditional fallback and an incomplete handshake do not establish hybrid support', () => {
  assert.match(
    withRaw({ probeMethod: 'classical-fallback', keyExchangeGroup: 'X25519' }).headline,
    /回退探测/
  );
  const report = withRaw({ helloRetryRequest: undefined, keyExchangeGroup: 'X25519MLKEM768' });
  assert.equal(row(report.transport, '服务端选中的密钥组').value, null);
  assert.match(report.headline, /证据不足/);
});
test('failed trust is observed, actionable and ordered ahead of other issues', () => {
  const report = withRaw({
    authorized: false,
    authorizationError: 'CERT_HAS_EXPIRED',
    minTlsVersion: 'TLSv1.0'
  });
  assert.equal(row(report.certificates, '域名与信任链校验').tone, 'error');
  assert.match(report.headline, /^网站证书未通过/);
  assert.equal(report.steps[0].guide, 'certTrust');
  assert.match(report.steps[1].title, /旧版/);
  assert.equal(report.error, 'CERT_HAS_EXPIRED');
});
test('missing certificate collection and inconclusive probes stay unmeasured', () => {
  const report = withRaw({
    certificatesAvailable: false,
    minTlsVersion: 'inconclusive',
    acceptsRsaKeyExchange: 'inconclusive'
  });
  assert.equal(report.chain.length, 0);
  assert.equal(report.certificates.filter((r) => r.value).length, 0);
  assert.equal(row(report.transport, '探测到的最低版本').value, null);
  assert.equal(row(report.transport, 'TLS 1.2 静态 RSA').value, null);
  assert.match(report.headline, /尚未取得网站证书/);
  assert.deepEqual(report.steps[1].state, ['待补证据', 'neutral']);
});
test('observed legacy settings produce scoped changes before hybrid and certificate work', () => {
  const report = withRaw({
    keyExchangeGroup: 'X25519',
    minTlsVersion: 'TLSv1.0',
    acceptsRsaKeyExchange: 'accepted'
  });
  const [legacy, hybrid, cert] = report.steps;
  assert.equal(legacy.state[0], '优先处理');
  assert.match(legacy.finding('en'), /TLSv1\.0.*static RSA/);
  assert.match(upgradeActions(legacy, 'other').join(' '), /最低 TLS 版本设为 1\.2.*停用静态 RSA/);
  assert.match(legacy.goal, /完成业务请求/);
  assert.equal(hybrid.guide, 'tlsClassical');
  assert.equal(cert.guide, 'certTraditional');
  const rsaOnly = withRaw({ minTlsVersion: 'inconclusive', acceptsRsaKeyExchange: 'accepted' });
  assert.doesNotMatch(upgradeActions(rsaOnly.steps[0], 'other').join(' '), /最低 TLS 版本/);
  const oldProtocolOnly = withRaw({ minTlsVersion: 'TLSv1.1' });
  assert.doesNotMatch(upgradeActions(oldProtocolOnly.steps[0], 'other').join(' '), /静态 RSA/);
  assert.equal(buildSiteReport(sampleReport, true).steps.length, 2);
});
test('upgrade instructions match the chosen endpoint and observed settings in both languages', () => {
  const report = withRaw({
    keyExchangeGroup: 'X25519',
    minTlsVersion: 'TLSv1.0',
    acceptsRsaKeyExchange: 'accepted'
  });
  const [legacy, hybrid] = report.steps;
  assert.match(upgradeActions(legacy, 'cloudflare').join(' '), /Minimum TLS Version.*TLS_RSA_WITH_/);
  assert.match(upgradeActions(legacy, 'nginx').join(' '), /ssl_protocols.*:!kRSA.*nginx -t/);
  assert.match(upgradeActions(hybrid, 'nginx').join(' '), /nginx -V.*ssl_ecdh_curve/);
  const rsaOnly = withRaw({ minTlsVersion: 'inconclusive', acceptsRsaKeyExchange: 'accepted' }).steps[0];
  assert.doesNotMatch(upgradeActions(rsaOnly, 'nginx').join(' '), /ssl_protocols/);
  assert.match(upgradeSources(rsaOnly, 'cloudflare')[0][1], /cipher-suites/);
  for (const [entrance, label] of websiteEntrances) {
    const names = [
      label,
      ...report.steps.flatMap(step => upgradeActions(step, entrance)),
      ...report.steps.flatMap(step => upgradeSources(step, entrance).map(([name]) => name))
    ];
    for (const name of names) assert.doesNotMatch(translate(name, 'en'), /\p{Script=Han}/u, name);
  }
});
test('clean report links work at a root or a project prefix and contain only a hostname', () => {
  for (const prefix of [base, new URL('/', base)]) {
    const url = reportUrl('EXAMPLE.COM.', prefix);
    assert.equal(url.href, prefix.href + 'example.com');
    assert.equal(domainInUrl(url, prefix), 'example.com');
    assert.equal(domainInUrl(new URL('example.com/', prefix), prefix), 'example.com');
    assert.equal(domainInUrl(new URL('?site=example.com', prefix), prefix), 'example.com');
    assert.equal(domainInUrl(new URL('example.com#/storage', prefix), prefix), null);
    assert.equal(reportUrl('例子.中国', prefix).hostname, prefix.hostname);
    assert.match(reportUrl('例子.中国', prefix).pathname, /xn--/);
  }
});
test('invalid or non-local paths never dispatch a measurement or an external redirect', () => {
  for (const bad of [
    'https://example.com',
    '127.0.0.1',
    'internal.local',
    'localhost',
    'name:pass@example.com',
    'example.com/path',
    'example.com?token=1',
    '%2f%2fother.com'
  ]) {
    assert.equal(reportDomain(bad), null);
    assert.throws(() => reportUrl(bad, base));
  }
  for (const wrong of [
    '../example.com',
    'sub/example.com',
    '%2F%2Fother.com',
    '?site=x%2Fy.com',
    'https://other.com/project/example.com',
    '404.html',
    'index.html'
  ]) {
    assert.equal(domainInUrl(new URL(wrong, base), base), null);
  }
});
test('the reserved demonstration route can be shared without a public probe', () => {
  assert.equal(domainInUrl(new URL('#/https/example', base), base), sampleDomain);
  assert.equal(domainInUrl(reportUrl(sampleDomain, base), base), sampleDomain);
  assert.equal(reportDomain('another.example'), null);
});
