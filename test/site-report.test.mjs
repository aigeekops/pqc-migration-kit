import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSiteReport, sampleReport } from '../web/site-report.mjs';
import { domainInUrl, reportDomain, reportUrl, sampleDomain } from '../web/site-route.mjs';
import { upgradeStep, upgradeSetup, upgradeSources, websiteEntrances } from '../web/website-upgrade.mjs';
import { translate } from '../web/i18n.mjs';

const base = new URL('https://pages.example.com/project/');
const row = (group, label) => group.find((r) => r.label === label);
const instructions = (step, entrance) => upgradeStep(step, entrance);
function withRaw(facts, chain = sampleReport.chain) {
  const raw = { ...sampleReport.raw, legacyProbes: undefined, ...facts };
  if (raw.acceptsRsaKeyExchange === 'accepted') raw.rsaKeyExchangeCipher = 'TLS_RSA_WITH_AES_256_GCM_SHA384';
  return buildSiteReport({ ...sampleReport, raw, chain });
}

test('one website observation describes transport and identity at their respective scopes', () => {
  const report = buildSiteReport(sampleReport, true);
  assert.match(report.headline, /混合密钥组.*传统公钥/);
  assert.equal(report.transport.filter((r) => r.value).length, 4);
  assert.equal(report.certificates.filter((r) => r.value).length, 4);
  assert.equal(report.chain.length, 2);
  assert.equal(report.chain[0].subject, sampleDomain);
  assert.equal(report.chain[0].issuer, 'Board Shop Demo CA');
  assert.equal(report.chain[0].from, '2026-12-01');
  assert.equal(report.sample, true);
});
test('a retry with a hybrid group cannot fill the selected group evidence row', () => {
  const report = withRaw({ helloRetryRequest: true, keyExchangeGroupSource: 'hello-retry-request' });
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
  assert.match(report.headline, /密钥组待核对/);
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
  assert.equal(translate(report.steps[1].finding, 'zh'), '入口仍接受 TLS 1.0');
  assert.equal(report.error, 'CERT_HAS_EXPIRED');
});
test('recognized CDN evidence retains public observations and keeps origin remediation separate', () => {
  const input = {
    ...sampleReport,
    domain: 'shop.example.org',
    raw: { ...sampleReport.raw, minTlsVersion: 'TLSv1.0', authorized: false, authorizationError: 'CERT_HAS_EXPIRED' }
  };
  const origin = buildSiteReport(input);
  for (const provider of [{ id: 'cloudflare', name: 'Cloudflare' }, { id: 'fastly', name: 'Fastly' }]) {
    const edge = buildSiteReport({ ...input, provider });
    assert.equal(edge.cdnProvider, provider.name);
    assert.deepEqual(edge.transport, origin.transport);
    assert.deepEqual(edge.certificates, origin.certificates);
    assert.deepEqual(edge.chain, origin.chain);
    assert.equal(edge.error, origin.error);
    assert.deepEqual(edge.steps, []);
  }
  assert.equal(buildSiteReport({ ...input, domain: 'shop.pages.dev' }).cdnProvider, 'Cloudflare');
  assert.equal(buildSiteReport({ ...input, domain: 'distribution.cloudfront.net' }).cdnProvider, 'Amazon CloudFront');
  const cloudHost = buildSiteReport({ ...input, domain: 'pages.dev.shop.example.org', provider: { id: 'aws' } });
  assert.equal(cloudHost.cdnProvider, null);
  assert.equal(cloudHost.steps[0].guide, 'certTrust');
});
test('missing certificate collection and inconclusive probes stay unmeasured', () => {
  const report = withRaw({
    certificatesAvailable: false,
    minTlsVersion: 'inconclusive',
    acceptsRsaKeyExchange: 'inconclusive'
  });
  assert.equal(report.chain.length, 0);
  assert.equal(report.certificates.filter((r) => r.value).length, 0);
  assert.equal(row(report.compatibility, '最低已观察到的版本').value, 'TLSv1.3');
  assert.equal(row(report.compatibility, 'TLS 1.0').value, '未提供逐项证据');
  assert.equal(row(report.compatibility, 'TLS 1.2 静态 RSA').value, '未测定');
  assert.match(report.headline, /尚未取得网站证书/);
  assert.deepEqual(report.steps[1].state, ['待补证据', 'neutral']);
});
test('observed legacy settings produce scoped changes before hybrid and certificate work', () => {
  const report = withRaw({
    keyExchangeGroup: 'X25519',
    minTlsVersion: 'TLSv1.0',
    acceptsRsaKeyExchange: 'accepted'
  });
  const [legacy, rsa, hybrid, cert] = report.steps;
  assert.equal(legacy.state[0], '优先处理');
  assert.equal(translate(legacy.finding, 'zh'), '入口仍接受 TLS 1.0');
  assert.match(legacy.goal, /TLS 1\.0 和 1\.1 的拒绝依据/);
  assert.match(rsa.finding, /TLS 1\.2.*静态 RSA/);
  assert.match(rsa.goal, /静态 RSA 套件的明确拒绝依据/);
  assert.doesNotMatch(instructions(legacy, 'other').actions[0], /静态 RSA/);
  assert.doesNotMatch(instructions(rsa, 'other').actions[0], /最低 TLS 版本/);
  assert.equal(hybrid.guide, 'tlsClassical');
  assert.equal(translate(hybrid.finding, 'zh'), '本次握手选中传统密钥组 X25519');
  assert.equal(cert.guide, 'certTraditional');
  const rsaOnly = withRaw({ minTlsVersion: 'inconclusive', acceptsRsaKeyExchange: 'accepted' });
  assert.doesNotMatch(instructions(rsaOnly.steps[0], 'other').actions.join(' '), /最低 TLS 版本/);
  const oldProtocolOnly = withRaw({ minTlsVersion: 'TLSv1.1' });
  assert.equal(translate(oldProtocolOnly.steps[0].finding, 'zh'), '入口仍接受 TLS 1.1');
  assert.doesNotMatch(instructions(oldProtocolOnly.steps[0], 'other').actions.join(' '), /静态 RSA/);
  assert.equal(buildSiteReport(sampleReport, true).steps.length, 2);
});
test('upgrade instructions match the chosen endpoint and observed settings in both languages', () => {
  const report = withRaw({
    keyExchangeGroup: 'X25519',
    minTlsVersion: 'TLSv1.0',
    acceptsRsaKeyExchange: 'accepted'
  });
  const [legacy, rsa, hybrid] = report.steps;
  assert.deepEqual(websiteEntrances.map(([id]) => id), ['nginx', 'other']);
  assert.match(upgradeSetup('other').prepare, /自己维护/);
  assert.equal(instructions(legacy, 'nginx').snippet.command, 'ssl_protocols TLSv1.2 TLSv1.3;');
  assert.match(instructions(legacy, 'nginx').requirement, /NGINX 1\.13\.0\+/);
  assert.equal(instructions(rsa, 'nginx').snippet.command, ':!kRSA');
  assert.equal(upgradeSetup('nginx').versionCheck.command, 'nginx -V');
  assert.equal(upgradeSetup('nginx').syntaxCheck.command, 'nginx -t');
  assert.match(instructions(hybrid, 'nginx').requirement, /OpenSSL 3\.5\+.*X25519MLKEM768/);
  assert.match(instructions(hybrid, 'nginx').actions.join(' '), /nginx -V.*ssl_ecdh_curve/);
  const rsaOnly = withRaw({ minTlsVersion: 'inconclusive', acceptsRsaKeyExchange: 'accepted' }).steps[0];
  assert.doesNotMatch(instructions(rsaOnly, 'nginx').actions.join(' '), /ssl_protocols/);
  assert.match(upgradeSources(rsaOnly, 'nginx')[0][1], /ssl_ciphers/);
  for (const [entrance, label] of websiteEntrances) {
    const { prepare, apply, versionCheck, syntaxCheck } = upgradeSetup(entrance);
    const names = [
      label, prepare, apply, versionCheck?.label, versionCheck?.note, syntaxCheck?.label,
      ...report.steps.flatMap(step => {
        const { title, location, requirement, snippet, actions } = instructions(step, entrance);
        return [step.finding, step.goal, title, location, requirement, snippet?.label, ...actions];
      }),
      ...report.steps.flatMap(step => upgradeSources(step, entrance).map(([name]) => name))
    ];
    for (const name of names) assert.doesNotMatch(translate(name, 'en'), /\p{Script=Han}/u, String(name));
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
