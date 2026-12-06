import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseLanguage, languageUrl, message, translate, verbatim } from '../web/i18n.mjs';
import { domainInUrl, reportUrl } from '../web/site-route.mjs';
import { examples, exampleOptions } from '../web/cases.mjs';
import {
  emptyProject,
  makeRecord,
  markdown,
  readProject,
  rules,
  releases
} from '../web/reports.mjs';
import { migrationTasks, migrationText } from '../web/migration.mjs';
import { formatTime, inspectStorage } from '../web/evidence.mjs';
import { stories } from '../web/stories.mjs';
import { replay } from '../scripts/replay-report.mjs';

const han = /\p{Script=Han}/u;

test('a share preference takes priority over storage and supported browser languages', () => {
  assert.equal(chooseLanguage('en', 'zh', ['zh-CN']), 'en');
  assert.equal(chooseLanguage(undefined, 'zh', ['en-GB']), 'zh');
  assert.equal(chooseLanguage('invalid', '', ['de-DE', 'zh-TW', 'en-US']), 'zh');
  assert.equal(chooseLanguage(null, '', ['en-US', 'zh-CN']), 'en');
  assert.equal(chooseLanguage(null, null, ['fr-FR']), 'en');
});

test('clean and language-specific links resolve to the same asset on a Pages project path', () => {
  const base = new URL('https://example.org/project/');
  for (const locale of ['en', 'zh', null]) {
    const url = reportUrl('shop.example.org', base, locale);
    assert.equal(url.pathname, '/project/shop.example.org');
    assert.equal(url.searchParams.get('lang'), locale);
    assert.equal(domainInUrl(url, base), 'shop.example.org');
  }
  const switched = languageUrl(new URL('?lang=zh#/storage', base), 'en');
  assert.equal(switched.search, '?lang=en');
  assert.equal(switched.hash, '#/storage');
});

test('presentation templates localize measurement time and preserve opaque names', () => {
  assert.equal(translate('已取得 4 / 6 项', 'en'), '4 / 6 fields observed');
  assert.equal(translate('服务器选中 X25519MLKEM768', 'en'), 'The server selected X25519MLKEM768');
  assert.match(translate(formatTime('2026-12-06T04:00:37Z'), 'en'), /2026-12-06 12:00:37.*UTC\+8/);
  assert.equal(translate(message('签发者 {0}', verbatim('项目报告')), 'en'), 'Issued by 项目报告');
  assert.equal(translate(message('签发者 {0}', verbatim('项目报告')), 'zh'), '签发者 项目报告');
  const object = inspectStorage('{"ServerSideEncryption":"AES256","VersionId":"项目报告"}');
  assert.match(
    migrationText(object, object.displayScope, null, 'en'),
    /HeadObject · Version 项目报告/
  );
});

test('all published rules, tasks, story steps and example labels have English text', () => {
  function check(value) {
    if (typeof value === 'string' && han.test(value)) {
      assert.doesNotMatch(translate(value, 'en'), han, value);
      assert.equal(translate(value, 'zh'), value);
    } else if (value && typeof value === 'object') {
      for (const sub of Object.values(value)) check(sub);
    }
  }
  for (const object of [stories, rules, releases, examples, migrationTasks]) check(object);
});

test('all twelve English handoffs and offline findings keep the same evidence and decision codes', async () => {
  const project = emptyProject();
  for (const [area, fixtures] of Object.entries(examples)) {
    for (const [i, [, , facts]] of fixtures.entries()) {
      project.records.push(await makeRecord(project.project, area, facts, exampleOptions(area, i)));
    }
  }
  const original = JSON.stringify(project);
  const en = replay(project, 'en'),
    zh = replay(project, 'zh');
  assert.equal(en.ruleset, zh.ruleset);
  assert.deepEqual(en.comparisons, zh.comparisons);
  en.records.forEach((record, index) => {
    assert.equal(record.id, zh.records[index].id);
    for (const key of ['atSave', 'current']) {
      assert.equal(record[key].code, zh.records[index][key].code);
      assert.doesNotMatch(record[key].summary + record[key].next, han);
    }
  });
  const tasks = markdown(project, 'en');
  assert.match(tasks, /Acceptance criteria/);
  assert.doesNotMatch(tasks, han);
  assert.match(markdown(project, 'zh'), /验收方法/);
  assert.equal(JSON.stringify(project), original);
  assert.deepEqual(readProject(original), project);
  const raw = { ...project.records[0], component: '存储加密', owner: '项目报告' };
  const withNames = markdown({ records: [raw] }, 'en');
  assert.match(withNames, /存储加密/);
  assert.match(withNames, /Owner: 项目报告/);
});
