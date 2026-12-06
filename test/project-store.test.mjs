import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyProject, makeRecord } from '../web/reports.mjs';

globalThis.document = { baseURI: 'https://example.org/tool/' };
const { allProjects, initialProject, save, removeRecord, removeProject } = await import('../web/project-store.mjs');

test('deleting a record preserves concurrent additions and removing the last project leaves an empty workspace', async () => {
  const draft = await initialProject();
  assert.equal((await allProjects()).length, 0);
  const facts = { kind: 'material', key: 'Ed25519' };
  const first = await makeRecord(draft.project, 'identity', facts);
  const second = await makeRecord(draft.project, 'identity', facts);
  const firstSnapshot = await save({ ...draft, records: [first] }, { requireExisting: true });
  await save({ ...draft, records: [second] }, { requireExisting: true });
  await assert.rejects(removeProject(firstSnapshot), /项目记录已变化/);
  const remaining = await removeRecord(draft.project, first.id);
  assert.deepEqual(remaining.records.map(r => r.id), [second.id]);
  assert.deepEqual(await removeRecord(draft.project, first.id), remaining);
  const other = await save(emptyProject());
  await removeProject(remaining);
  assert.deepEqual((await allProjects()).map(p => p.project), [other.project]);
  await assert.rejects(save({ ...draft, records: [first] }, { requireExisting: true }), /已删除/);
  await removeProject(other);
  assert.equal((await allProjects()).length, 0);
  assert.notEqual((await initialProject()).project, draft.project);
  assert.deepEqual(await save(firstSnapshot), firstSnapshot);
  await removeProject(firstSnapshot);
});
