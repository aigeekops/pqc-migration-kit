import assert from 'node:assert/strict';
import test from 'node:test';
import { checkWebsite } from '../web/probe-config.mjs';
import { readLiveHttps, validateLiveRecord, liveReasons } from '../web/live-https.mjs';
import { siteVerdict } from '../web/site-verdict.mjs';
import { buildSiteReport } from '../web/site-report.mjs';
import { emptyProject, evaluate, makeRecord, readProject } from '../web/reports.mjs';
import { translate } from '../web/i18n.mjs';

const domain = 'owned.example', endpoint = 'https://operator.example/check';
const signal = new AbortController().signal;
const record = (id, extra = {}) => ({ schema: 1, domain, requestId: id, observedAt: new Date().toISOString(),
  client: 'Go crypto/tls', method: 'GET', path: '/', protocol: 'TLS 1.3', group: 'X25519MLKEM768', httpVersion: 'http/1.1', httpStatus: 404, ...extra });

test('each check starts a fresh request to the fixed endpoint and preserves its real status', async t => {
  const ids = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(String(url), endpoint);
    assert.equal(options.method, 'POST');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.body, undefined);
    const id = options.headers['X-PQC-Run'];
    ids.push(id);
    return Response.json(record(id));
  });
  for (let i = 0; i < 2; i++) {
    const live = await readLiveHttps(domain, endpoint, signal);
    assert.equal(live.httpStatus, 404);
    assert.equal(live.group, 'X25519MLKEM768');
  }
  assert.notEqual(ids[0], ids[1]);
});

test('a response must match this run, domain, method and time. Partial TLS evidence survives missing HTTP', () => {
  for (const delta of [{ requestId: 'previous' }, { domain: 'another.site' }, { path: '/other' }, { method: 'HEAD' },
    { observedAt: '2020-01-01T10:00:00Z' }, { httpStatus: 999 }, { protocol: null }]) {
    assert.equal(validateLiveRecord(record('id', delta), domain, 'id').error, 'invalid_record');
  }
  const partial = validateLiveRecord(record('id', { httpStatus: null, httpVersion: null, httpReason: 'no_response' }), domain, 'id');
  assert.equal(partial.group, 'X25519MLKEM768');
  assert.equal(partial.httpStatus, null);
  assert.equal(partial.httpReason, 'no_response');
  assert.equal(validateLiveRecord(record('id', { group: null }), domain, 'id').tlsReason, 'no_group');
});

test('the public report cannot supply the live group or HTTP status for an unenrolled site', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    assert.match(String(url), /probe-config\.json$/);
    return Response.json({ measuredDomain: domain, liveProbeUrl: endpoint, tlsProbeUrl: 'https://public.example/data' });
  });
  const report = await checkWebsite('other.example', signal, async url => {
    assert.equal(url.searchParams.get('domain'), 'other.example');
    return { domain: 'other.example', raw: { keyExchangeGroup: 'X25519', tlsVersion: 'TLSv1.3' } };
  });
  assert.deepEqual(report.live, { error: 'not_enrolled' });
  assert.equal(report.raw.keyExchangeGroup, 'X25519');
});

test('supplemental outages leave the live result and do not create business failures or manual tasks', async t => {
  t.mock.method(globalThis, 'fetch', async (url, options) => String(url).endsWith('probe-config.json') ?
    Response.json({ measuredDomain: domain, liveProbeUrl: endpoint }) : Response.json(record(options.headers['X-PQC-Run'])));
  const report = await checkWebsite(domain, signal, async () => { throw new Error('offline'); });
  assert.ok(report.supplementError);
  const verdict = siteVerdict(buildSiteReport(report));
  assert.deepEqual(verdict.checks.map(x => [x.area, x.state]), [['live', 'ok']]);
  const project = emptyProject();
  const facts = { kind: 'homepage', stage: 'Finished', trusted: true, group: report.live.group,
    protocol: 'TLSv1.3', httpStatus: 404 };
  project.records.push(await makeRecord(project.project, 'https', facts,
    { source: 'probe', objectParts: [domain], observedAt: report.live.observedAt }));
  const saved = readProject(JSON.stringify(project)).records[0];
  assert.equal(saved.facts.httpStatus, 404);
  assert.equal(evaluate(saved).code, 'observed');
});

test('every unavailable reason has an English explanation', () => {
  for (const reason of Object.values(liveReasons)) assert.doesNotMatch(translate(reason, 'en'), /\p{Script=Han}/u);
});
