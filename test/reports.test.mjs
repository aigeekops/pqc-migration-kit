import test from 'node:test';
import assert from 'node:assert/strict';
import catalog from '../web/standards.mjs';
import {
  emptyProject,
  makeRecord,
  readProject,
  evaluate,
  compareRecords,
  earlierObservations,
  markdown,
  releases
} from '../web/reports.mjs';
import { examples, exampleOptions } from '../web/cases.mjs';
import {
  parseClient,
  clientExample,
  websiteScope,
  storageScope,
  bitcoinScope,
  publicMaterialScope
} from '../web/materials.mjs';
import { describeTls, inspectStorage } from '../web/evidence.mjs';
import { replay } from '../scripts/replay-report.mjs';

for (const [area, items] of Object.entries(examples)) {
  for (const [i, [name, code, facts]] of items.entries())
    test(area + ' example ' + name, async () => {
      const p = emptyProject(),
        r = await makeRecord(p.project, area, facts, exampleOptions(area, i));
      assert.ok(r.sample);
      assert.equal(evaluate(r).code, code);
      assert.deepEqual(readProject(JSON.stringify({ ...p, records: [r] })).records[0], r);
    });
}
const client = (p, overrides = {}, options = {}) => {
  const item = parseClient(JSON.stringify({ ...clientExample, example: false, ...overrides }));
  return makeRecord(p.project, 'https', item.facts, { ...item.options, ...options });
};
test('retests use observation times and prefer the same collection conditions', async () => {
  const p = emptyProject();
  const current = await client(p, { observedAt: '2026-12-06T11:00:00Z' });
  const earlier = { ...current, id: 'earlier', observedAt: '2026-12-06T10:00:00Z', savedAt: '2026-12-07T00:00:00Z' };
  const otherClient = { ...earlier, id: 'other client', observedAt: '2026-12-06T10:59:00Z', condition: 'different' };
  const peers = [current, otherClient, earlier,
    { ...earlier, observedAt: '2026-12-06T19:00:00+08:00' },
    { ...earlier, observedAt: null }, { ...earlier, sample: !current.sample }, { ...earlier, subject: null }];
  assert.deepEqual(earlierObservations(current, peers), [earlier, otherClient]);
  assert.deepEqual(earlierObservations({ ...current, observedAt: null }, peers), []);
});
test('names, AWS metadata and public material cannot travel in the default export', async () => {
  const p = emptyProject();
  const raw = JSON.stringify({
    KeyMetadata: {
      KeySpec: 'SYMMETRIC_DEFAULT',
      KeyUsage: 'ENCRYPT_DECRYPT',
      Arn: 'secret-arn-800',
      Description: 'secret description'
    }
  });
  const options = storageScope(raw, { time: '2026-12-03T09:00:00Z' });
  const kms = await makeRecord(p.project, 'storage', inspectStorage(raw).facts, options);
  const rawObject = JSON.stringify({
    ServerSideEncryption: 'aws:kms',
    SSEKMSKeyId: 'secret-arn-800',
    VersionId: 'confidential-version',
    Metadata: { Authorization: 'private header' }
  });
  const object = await makeRecord(
    p.project,
    'storage',
    inspectStorage(rawObject).facts,
    storageScope(rawObject, {
      bucket: 'customer123',
      name: 'private-backup',
      time: '2026-12-03T09:00:00Z'
    })
  );
  assert.equal(object.facts.mode, 'aws:kms');
  assert.equal(object.facts.reference, kms.subject);
  const other = await makeRecord(p.project, 'storage', kms.facts, {
    ...options,
    objectParts: ['another-key']
  });
  assert.notEqual(kms.subject, other.subject);
  const otherProject = await makeRecord(emptyProject().project, 'storage', kms.facts, options);
  assert.notEqual(kms.subject, otherProject.subject);
  const body = JSON.stringify({ ...p, records: [kms, object] });
  assert.doesNotMatch(
    body,
    /customer123|private-backup|secret-arn|confidential-version|Authorization|secret description/
  );
  assert.match(markdown({ ...p, records: [object] }), /验收方法/);
  assert.equal(evaluate(object).code, 'observed');
  const noVersion = await makeRecord(
    p.project,
    'storage',
    inspectStorage(rawObject).facts,
    storageScope('{"ServerSideEncryption":"aws:kms","SSEKMSKeyId":"secret-arn-800"}', {
      bucket: 'a',
      name: 'b'
    })
  );
  assert.equal(evaluate(noVersion).code, 'missing');
});
test('verified client requires the actual default, successful request, trust and measurement scope', async () => {
  const p = emptyProject();
  assert.equal(evaluate(await client(p)).code, 'verified');
  for (const change of [
    { method: 'forced' },
    { hostnameAndChainVerified: null },
    { serverIp: '' },
    { client: '' },
    { testCase: '' },
    { handshakeCompleted: false, stage: 'Finished' },
    { httpStatus: null },
    { expectedResponse: null },
    { protocol: 'TLSv1.3-local' }
  ]) {
    assert.notEqual(evaluate(await client(p, change)).code, 'verified');
  }
  assert.equal(evaluate(await client(p, { expectedResponse: false })).code, 'action');
  assert.throws(
    () => parseClient(JSON.stringify({ ...clientExample, observedAt: '2026-12-03T07:00:00' })),
    /时区/
  );
  assert.throws(() => parseClient('null'), /主机名/);
});
test('the same hostname under different clients, nodes or modes is not a comparable retest', async () => {
  const p = emptyProject(),
    a = await client(p, { observedAt: '2026-12-03T00:00:00Z' });
  const moved = await client(p, { serverIp: '192.0.2.11', client: 'Different SDK' });
  assert.equal(a.subject, moved.subject);
  assert.match(compareRecords(a, moved).detail, /节点.*客户端/);
  const domain = clientExample.host,
    ext = {
      resolvedIp: '192.0.2.10',
      scannedAt: '2026-12-01T00:00:00Z',
      raw: {
        tlsVersion: 'TLSv1.3',
        helloRetryRequest: false,
        keyExchangeGroup: 'X25519MLKEM768',
        keyExchangeGroupSource: 'server-hello',
        probeMethod: 'hybrid'
      }
    };
  const probe = await makeRecord(p.project, 'https', describeTls(ext).facts, {
    ...websiteScope(domain, ext, 'https'),
    revision: 1
  });
  assert.equal(a.subject, probe.subject);
  assert.equal(evaluate(probe, 1).code, 'observed');
  assert.equal(evaluate(probe).code, 'missing');
  assert.equal(compareRecords(probe, a).label, '测量条件不同或待补');
  const same = await client(p, { observedAt: '2026-12-03T00:00:00Z' });
  assert.equal(compareRecords(a, same).label, '没有更新的采集记录');
});
test('local replay flags only a newer comparable verified-to-action regression', async () => {
  const p = emptyProject(),
    a = await client(p, { observedAt: '2026-12-01T00:00:00Z' });
  const b = await client(p, { observedAt: '2026-12-02T00:00:00Z', group: 'X25519' });
  let out = replay({ ...p, records: [b, a] });
  assert.deepEqual(out.comparisons[0].fields, ['group']);
  assert.ok(out.comparisons[0].regression);
  assert.deepEqual(out.records[0].current, evaluate(b));
  const conflicting = await client(p, { observedAt: b.observedAt, group: 'X25519MLKEM768' });
  assert.equal(replay({ ...p, records: [a, b, conflicting] }).comparisons.length, 0);
  const recovered = await client(p, { observedAt: '2026-12-03T00:00:00Z' });
  assert.equal(replay({ ...p, records: [a, b, recovered] }).comparisons[0].regression, false);
  out = replay({ ...p, records: [a, { ...b, sample: true }] });
  assert.equal(out.comparisons.length, 0);
});
test('malformed reports, mismatched provenance and duplicate records cannot be imported', async () => {
  const p = emptyProject(),
    a = await client(p);
  for (const r of [
    { ...a, subject: 'raw-host' },
    { ...a, id: [a.id] },
    { ...a, revision: 99 },
    { ...a, rule: 'unknown' },
    { ...a, source: 'probe' },
    { ...a, facts: { ...a.facts, secret: 'x' } },
    { ...a, context: { node: '192.0.2.25' } },
    { ...a, savedAt: 'bad' }
  ]) {
    assert.throws(() => readProject(JSON.stringify({ ...p, records: [r] })));
  }
  assert.throws(() => readProject(JSON.stringify({ ...p, records: [a, a] })));
  assert.throws(() => readProject(JSON.stringify({ ...p, project: [p.project] })));
  assert.equal(releases.find((release) => release.entries).version, catalog.version);
});
test('specific BTC outpoints and self-reported orders preserve their scope', async () => {
  const p = emptyProject(),
    t = { kind: 'tx', id: 'abcd', output: 1 };
  const opt = bitcoinScope(t, '', 'blockstream', '2026-12-05T03:00:00Z', 'order-991');
  const a = await makeRecord(p.project, 'bitcoin', { ...examples.bitcoin[0][2], keys: 1 }, opt);
  assert.equal(evaluate(a).code, 'action');
  assert.ok(a.facts.order);
  assert.doesNotMatch(JSON.stringify(a), /order-991/);
  const b = await makeRecord(
    p.project,
    'bitcoin',
    a.facts,
    bitcoinScope({ ...t, output: 2 }, '', 'blockstream', '2026-12-06T03:00:00Z', '')
  );
  assert.equal(compareRecords(a, b).label, '对象不可比');
  assert.equal(
    bitcoinScope({ ...t, output: null }, '', 'blockstream', null, 'user-order').orderReference,
    ''
  );
  const unused = await makeRecord(p.project, 'bitcoin', { kind: 'unused' }, { source: 'manual' });
  assert.equal(evaluate(unused).code, 'notApplicable');
});
test('public key identity ignores optional SSH comments and the comparison requires actual collection time', async () => {
  const p = emptyProject(),
    f = { kind: 'material', key: 'Ed25519', leaf: false };
  const a = await makeRecord(
    p.project,
    'identity',
    f,
    publicMaterialScope('ssh-ed25519 AAAA one', false)
  );
  const b = await makeRecord(
    p.project,
    'identity',
    f,
    publicMaterialScope('ssh-ed25519 AAAA two', false)
  );
  assert.equal(a.subject, b.subject);
  assert.equal(a.observedAt, null);
  assert.equal(compareRecords(a, b).label, '需补采集时间');
});
