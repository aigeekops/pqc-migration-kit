import { writeText, writeAttribute, optionLabel } from './language-ui.mjs';
import { translate, language, languageUrl, message, verbatim } from './i18n.mjs';
import { copyControl, element as node, taskSummary } from './result-view.mjs';
import catalog from './standards.mjs';
import comparison from './standards-status.json' with { type: 'json' };
import {
  rules,
  releases,
  labels,
  factDisplay,
  makeRecord,
  evaluate,
  compareRecords,
  earlierObservations,
  shortSubject,
  taskForRecord,
  readProject,
  emptyProject,
  markdown,
  assignmentText
} from './reports.mjs';
import { examples, exampleOptions } from './cases.mjs';
import { selectStory, pauseStory } from './story.mjs';
import {
  initialProject, allProjects, save, removeProject, removeRecord, onProjectChange, remember, persistence
} from './project-store.mjs';
import { appBase, domainInUrl, reportUrl } from './site-route.mjs';
import { formatTime } from './evidence.mjs';

const $ = (id) => document.getElementById(id);
const areas = Object.keys(rules);
const demoProject = 'deb0b04d-0000-4000-8000-000000000001';
const states = {
  verified: '本次请求已验收',
  observed: '已取得观测',
  missing: '待补证据',
  action: '需要处理',
  notApplicable: '不适用'
};
const sources = {
  probe: '公网 TLS 探针',
  client: '本机客户端自报',
  manual: '手动导入或声明',
  blockstream: 'Blockstream 主网索引',
  mempool: 'mempool.space 主网索引',
  fixture: '合成演示'
};
let project = await initialProject();
let currentArea,
  visibleRecords = 12;
function link(text, href, className) {
  const el = node('a', text, className);
  el.href = href;
  if (href.startsWith('https:')) {
    el.target = '_blank';
    el.rel = 'noreferrer';
  }
  return el;
}
function button(text, handler, cls = 'quiet-action') {
  const el = node('button', text, cls);
  el.type = 'button';
  el.addEventListener('click', handler);
  return el;
}
function reportName(p) {
  return (p.project === demoProject ? '历史报告演示' : '项目') + ' · ' + p.project.slice(0, 8);
}
function status(text) {
  writeText($('file-status'), text);
}
function valueText(v) {
  return v == null ? '待补' : typeof v === 'boolean' ? (v ? '是' : '否') : String(v);
}
function statusBadge(result) {
  const el = node('span', states[result.code], 'decision');
  el.dataset.code = result.code;
  return el;
}
function sourceLink(rule) {
  const s = catalog.sources[rule.source];
  return link(s.label, s.url);
}
function summaryText(result, facts) {
  const observed = facts.key || facts.mode || facts.spec;
  const summary = observed ? message('{0} · {1}', result.summary, verbatim(observed)) : result.summary;
  return node('p', summary, 'summary-text');
}
function factsTable(facts) {
  const table = node('dl', null, 'fact-list');
  for (const [key, value] of Object.entries(facts)) {
    table.append(node('dt', labels[key] || key), node('dd', valueText(factDisplay(key, value))));
  }
  return table;
}
function identityList(group) {
  return group.length ? group.join(' · ') : '未指定';
}

function addSaveButton(controls, feedback, identity, records) {
  const btn = button('保存到项目报告', async () => {
    btn.disabled = true;
    try {
      if (identity !== project.project) throw new Error('当前项目已切换，请在此项目重新检查。');
      const assigned = records.map((r) => ({
        ...r,
        component: $('component').value.trim() || r.component,
        owner: $('owner').value.trim() || r.owner
      }));
      const updated = await save({ format: 'pqc-project/1', project: identity, records: assigned }, { requireExisting: true });
      if (project.project === identity) {
        project = updated;
        updateCount();
        if (currentArea === 'reports') await displayProjects();
      }
      writeText(btn, '已保存到项目报告');
      assign.hidden = true;
      controls.append(link('项目报告', '#/reports', 'quiet-action'));
      writeText(
        feedback,
        '已保存 ' + records.length + ' 项' + (persistence ? '' : '到当前窗口，请导出 JSON')
      );
    } catch (e) {
      writeText(feedback, e.message);
      btn.disabled = false;
    }
  });
  const assign = button('填写归属', () => $('assignment').showModal());
  controls.append(btn, assign);
}

export async function saveSiteObservations(host, items) {
  const identity = project.project;
  const feedback = node('span', '', 'feedback');
  feedback.setAttribute('role', 'status');
  try {
    const records = await Promise.all(
      items.map(([area, facts, options]) => makeRecord(identity, area, facts, options))
    );
    addSaveButton(host, feedback, identity, records);
    host.append(feedback);
  } catch (e) {
    writeText(feedback, e.message);
    host.append(feedback);
  }
}

export async function capture(host, area, facts, options = {}, compact = false) {
  const identity = project.project;
  const panel = node('section', null, 'capture');
  host.append(panel);
  try {
    const record = await makeRecord(identity, area, facts, options);
    if (!compact) {
      const result = evaluate(record);
      const task = taskForRecord(record);
      const checklist = copyControl('复制升级清单', () => markdown({ records: [{
        ...record,
        component: $('component').value.trim() || record.component,
        owner: $('owner').value.trim() || record.owner
      }] }, language));
      panel.append(
        statusBadge(result), summaryText(result, record.facts),
        taskSummary({ title: result.next, goal: task.goal || task.verify }, checklist),
        factsTable(record.facts)
      );
    }
    const controls = node('div', null, 'small-tools');
    const feedback = node('span', '', 'feedback');
    feedback.setAttribute('role', 'status');
    addSaveButton(controls, feedback, identity, [record]);
    if (!compact) panel.append(node('p', sources[record.source] + ' · ' + reportName(project), 'field-note'));
    panel.append(controls, feedback);
  } catch (e) {
    writeText(panel, e.message);
  }
}

function updateCount() {
  writeText($('report-count'), String(project.records.length));
  for (const id of ['export-json', 'export-md']) $(id).disabled = project.records.length === 0;
}
function comparePanel(before, after) {
  const el = node('div', null, 'comparison'),
    c = compareRecords(before, after);
  el.append(node('strong', c.label), node('p', c.detail));
  if (c.changes.length) {
    el.append(
      node(
        'p',
        '统一按 r' +
          rules[after.area].revision +
          ' 判断：' +
          evaluate(before).summary +
          ' → ' +
          evaluate(after).summary
      )
    );
    for (const key of c.changes)
      el.append(
        node(
          'p',
          (labels[key] || key) +
            '　' +
            valueText(factDisplay(key, before.facts[key])) +
            ' → ' +
            valueText(factDisplay(key, after.facts[key]))
        )
      );
  }
  return el;
}
function recordCard(r, records) {
  const rule = rules[r.area],
    result = evaluate(r),
    old = r.revision !== rule.revision ? evaluate(r, r.revision) : null;
  const card = node('article', null, 'entry');
  const head = node('div', null, 'entry-head');
  const actions = node('div', null, 'record-actions');
  const remove = button('删除记录', () => confirmRemoval(r), 'quiet-action danger-action');
  remove.setAttribute('aria-haspopup', 'dialog');
  actions.append(statusBadge(result), remove);
  head.append(
    node(
      'h3',
      (locale) =>
        (r.sample ? translate('演示', locale) + ' · ' : '') +
        (assignmentText(r, 'component', locale) || translate(rule.title, locale))
    ),
    actions
  );
  card.append(
    head,
    node('p', rule.title + ' · ' + shortSubject(r) + ' · ' + sources[r.source], 'entry-meta'),
    summaryText(result, r.facts)
  );
  const task = taskForRecord(r);
  card.append(taskSummary({ title: result.next, goal: task.goal || task.verify },
    copyControl('复制升级清单', () => markdown({ records: [r] }, language))));
  if (r.owner)
    card.append(
      node(
        'p',
        (locale) =>
          translate('维护人', locale) +
          (locale === 'en' ? ': ' : '　') +
          assignmentText(r, 'owner', locale)
      )
    );
  const detail = node('div', null, 'record-review');
  detail.append(
    node(
      'p',
      message(
        '采集时间　{0} · 保存时间　{1}',
        r.observedAt ? formatTime(r.observedAt) : '待补',
        formatTime(r.savedAt)
      ), 'field-note'
    )
  );
  if (old && (old.code !== result.code || old.summary !== result.summary || old.next !== result.next)) {
    const change = old.summary === result.summary ? 'next' : 'summary';
    detail.append(
      node('h4', '规则变更对这条记录的影响'),
      node('p', '保存时 r' + r.revision + '　' + old[change]),
      node('p', '当前 r' + rule.revision + '　' + result[change]),
      link('查看规则修订', '#/updates/' + r.area + '/r' + rule.revision, 'quiet-action')
    );
  }
  detail.append(factsTable(r.facts));
  const peers = earlierObservations(r, records);
  if (peers.length) {
    detail.append(node('h4', '同一对象的两次采集'));
    const select = node('select');
    writeAttribute(select, 'aria-label', '用于比较的早期记录');
    peers.forEach((p, i) =>
      select.add(
        optionLabel(
          (p.observedAt ? formatTime(p.observedAt) : '采集时间待补') +
            ' · ' +
            sources[p.source] +
            ' · ' +
            p.id.slice(0, 6),
          String(i)
        )
      )
    );
    const comparison = node('div');
    const show = () => comparison.replaceChildren(comparePanel(peers[Number(select.value)], r));
    select.onchange = show;
    show();
    if (peers.length > 1) {
      const field = node('span', null, 'select-field');
      field.append(select);
      detail.append(field);
    }
    detail.append(comparison);
  }
  if (r.area === 'storage' && r.facts.reference) {
    const kms = records
      .filter(
        (p) =>
          p.area === 'storage' &&
          p.facts.kind === 'kms' &&
          p.subject === r.facts.reference &&
          p.sample === r.sample
      )
      .at(-1);
    detail.append(
      node(
        'p',
        kms
          ? '已匹配同一密钥标识的 DescribeKey　' +
              identityList([kms.facts.spec, kms.facts.usage].filter(Boolean))
          : '该对象引用了一把密钥。补相同标识的 DescribeKey 后可在此关联。'
      )
    );
  }
  if (r.area === 'bitcoin' && r.facts.order)
    detail.append(node('p', '这项订单映射由商家填写，链上索引只提供输出和花费状态。'));
  const references = node('div', null, 'small-tools');
  references.append(sourceLink(rule));
  detail.append(references);
  card.append(detail);
  return card;
}
function displayRecords() {
  const list = $('report-items');
  list.replaceChildren();
  if (!project.records.length) {
    const empty = node('div', null, 'empty-project');
    empty.append(
      node('h2', '还没有检查记录'),
      node('p', '打开一个功能页，检查后点「保存到项目报告」，或导入同事交接的 JSON。'),
      link('检查第一个网站', '#/https/tool', 'quiet-action')
    );
    list.append(empty);
    return;
  }
  const sorted = project.records
    .slice()
    .reverse()
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  const overview = node('div', null, 'project-overview');
  const decisions = sorted.map((r) => evaluate(r).code);
  for (const [name, count] of [
    ['检查记录', sorted.length],
    ['需要处理', decisions.filter((x) => x === 'action').length],
    ['待补证据', decisions.filter((x) => x === 'missing').length]
  ]) {
    const cell = node('div');
    cell.append(node('strong', String(count)), node('span', name));
    overview.append(cell);
  }
  list.append(overview);
  for (const r of sorted.slice(0, visibleRecords)) list.append(recordCard(r, project.records));
  if (sorted.length > visibleRecords)
    list.append(
      button('再显示 12 条', () => {
        visibleRecords += 12;
        displayRecords();
      })
    );
}
async function displayProjects() {
  const projects = await allProjects();
  const selected = projects.find(p => p.project === project.project) || await initialProject(projects);
  if (selected.project !== project.project) {
    $('declaration-result').replaceChildren();
    visibleRecords = 12;
  }
  project = selected;
  const select = $('project-select');
  select.replaceChildren();
  for (const p of projects)
    select.add(optionLabel(reportName(p) + '（' + p.records.length + ' 条）', p.project));
  if (!projects.length) select.add(optionLabel('尚无已保存项目', project.project));
  select.value = project.project;
  select.disabled = !projects.length;
  $('delete-project').disabled = !projects.length;
  updateCount();
  displayRecords();
}
async function choose(p) {
  project = p;
  $('declaration-result').replaceChildren();
  remember(p.project);
  visibleRecords = 12;
  await displayProjects();
}
function download(body, type, suffix) {
  const href = URL.createObjectURL(new Blob([body], { type }));
  const a = link('', href);
  a.download = 'pqc-' + project.project.slice(0, 8) + '.' + suffix;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
async function historical() {
  const existing = (await allProjects()).find((p) => p.project === demoProject);
  if (existing) return choose(existing);
  const times = ['2026-12-03T09:00:00Z', '2026-12-04T09:00:00Z', '2026-12-05T09:00:00Z'];
  const records = [];
  for (let i = 0; i < 3; i++) {
    const facts =
      i === 0
        ? {
            kind: 'endpoint',
            protocol: 'TLSv1.3',
            group: 'X25519MLKEM768',
            method: 'probe',
            stage: 'ServerHello'
          }
        : { ...examples.https[0][2], group: i === 1 ? 'X25519' : 'X25519MLKEM768' };
    const r = await makeRecord(demoProject, 'https', facts, {
      ...exampleOptions('https', 0),
      conditions: i === 0 ? ['probe', 'edge-A'] : ['sdk2', 'edge-A', 'checkout'],
      revision: i === 0 ? 1 : 2,
      observedAt: times[i],
      owner: '结账网关维护者'
    });
    records.push({ ...r, id: 'deb0b04d-0000-4000-8000-00000000000' + (i + 2), savedAt: times[i] });
  }
  await choose(await save({ format: 'pqc-project/1', project: demoProject, records }));
}
async function handle(work) {
  try {
    await work();
  } catch (e) {
    status(e.message);
  }
}
let pendingRemoval;
const deleteDialog = $('delete-dialog');
function confirmRemoval(record) {
  status('');
  pendingRemoval = { snapshot: project, record };
  writeText($('delete-title'), record ? '删除这条检查记录？' : '删除整个项目？');
  const description = record
    ? message('{0} · {1} · 保存于 {2}', reportName(project), rules[record.area].title + ' · ' + shortSubject(record), formatTime(record.savedAt))
    : message('将从本机删除「{0}」和其中的 {1} 条记录。', reportName(project), project.records.length);
  writeText($('delete-description'), description);
  deleteDialog.showModal();
}
$('delete-project').onclick = () => confirmRemoval();
deleteDialog.addEventListener('close', () => { pendingRemoval = undefined; });
$('confirm-delete').onclick = () => handle(async () => {
  if (!pendingRemoval) return;
  const { snapshot, record } = pendingRemoval;
  pendingRemoval = undefined;
  deleteDialog.close();
  status('正在删除…');
  try {
    if (record) await removeRecord(snapshot.project, record.id);
    else await removeProject(snapshot);
  } finally {
    await displayProjects();
    ($('project-select').disabled ? $('new-project') : $('project-select')).focus({ preventScroll: true });
  }
  remember(project.project);
  status(record ? '已删除这条检查记录。' : '已删除本机项目。');
});
onProjectChange(() => handle(displayProjects));
$('project-select').onchange = (e) => {
  const id = e.target.value;
  handle(async () => {
    const list = await allProjects();
    const next = list.find((p) => p.project === id);
    if (!next) return displayProjects();
    await choose(next);
    status('已切换项目。');
  });
};
$('new-project').onclick = () =>
  handle(async () => {
    await choose(await save(emptyProject()));
    status('已建立空白项目。');
  });
$('historic-example').onclick = () =>
  handle(async () => {
    await historical();
    status('历史报告演示含三次合成观测。');
  });
$('import-btn').onclick = () => $('report-import').click();
$('report-import').onchange = (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (file)
    handle(async () => {
      if (file.size > 4_000_000) throw new Error('报告文件上限为 4 MB。');
      await choose(await save(readProject(await file.text())));
      status('已导入并合并项目。重复记录只保留一份。');
    });
};
$('export-json').onclick = () =>
  handle(async () => {
    await displayProjects();
    download(JSON.stringify(project, null, 2), 'application/json;charset=utf-8', 'json');
  });
$('export-md').onclick = () =>
  handle(async () => {
    await displayProjects();
    download(markdown(project, language), 'text/markdown;charset=utf-8', 'md');
  });

const sourceTypes = {
  nist: 'NIST 正式标准',
  rfc: 'IETF 已发布 RFC',
  iana: 'IANA 登记表',
  bip: '主网已部署的 BIP',
  ecosystem: '公共证书基线',
  vendor: '官方接口或部署文档'
};

function showStandards(area) {
  const states = {
    matches: '上次比对与采用版本一致',
    changed: '官方来源有变化，正在等待规则复核',
    unavailable: '本次未能核实全部来源',
    unchecked: '尚无自动比对记录'
  };
  const matchingBaseline =
    comparison.version === catalog.version && comparison.reviewedOn === catalog.reviewedOn;
  const state = matchingBaseline ? states[comparison.state] : states.unchecked;
  const checked = matchingBaseline && comparison.checkedAt ? new Date(comparison.checkedAt) : null;
  const meta = $('standards-meta');
  const dated = node(
    'p',
    (locale) => translate('采用版本核对日期', locale) + ' ' + catalog.reviewedOn
  );
  meta.replaceChildren(dated, node('strong', state || states.unchecked));
  if (checked && Number.isFinite(checked.getTime())) {
    meta.append(
      node(
        'p',
        (locale) =>
          translate('最近比对官方来源', locale) +
          ' ' +
          checked.toISOString().slice(0, 16).replace('T', ' ') +
          ' UTC'
      )
    );
    if (Date.now() - checked.getTime() > 2 * 86400000)
      meta.append(node('p', '上次比对已超过两天，等待刷新'));
  }
  if (matchingBaseline && comparison.state === 'changed')
    meta.append(node('p', comparison.changes.join(' · ')));
  const filters = $('standards-filter');
  filters.replaceChildren();
  for (const key of ['', ...areas]) {
    const tab = link(
      key === 'https' ? '网站检查' : key ? rules[key].title : '全部',
      '#/standards' + (key ? '/' + key : '')
    );
    if (key === area) tab.setAttribute('aria-current', 'page');
    filters.append(tab);
  }
  const list = $('standards-list');
  list.replaceChildren();
  for (const key of area === 'https' ? ['https', 'identity'] : area ? [area] : areas) {
    const rule = rules[key];
    const group = node('section', null, 'standards-group');
    const name = node('h2', rule.title);
    const revision = node(
      'p',
      (locale) => translate('采用规则', locale) + ' · ' + rule.id + ' / r' + rule.revision,
      'entry-meta'
    );
    group.append(name, revision);
    const rows = node('ul');
    for (const id of catalog.areas[key === 'https' ? 'tls' : key]) {
      const source = catalog.sources[id];
      const row = node('li');
      row.append(
        link(source.label, source.url),
        node('small', sourceTypes[source.kind]),
        node('p', source.use)
      );
      rows.append(row);
    }
    group.append(rows);
    if (key === 'bitcoin' && comparison.bitcoinProposals?.length) {
      const watch = node('div', null, 'proposal-watch');
      watch.append(node('h3', '跟踪中的提案'));
      for (const proposal of comparison.bitcoinProposals) {
        const row = node('p');
        row.append(
          link('BIP ' + proposal.number + ' · ' + proposal.title, proposal.url),
          node('small', proposal.status === 'Draft' ? '草案' : proposal.status)
        );
        watch.append(row);
      }
      group.append(watch);
    }
    list.append(group);
  }
  list.append(
    node(
      'p',
      '官方来源发生变化时会更新比对状态。涉及判定的变更须核对适用条件并回放样例，发布后可用原证据重新评估。',
      'field-note'
    )
  );
}

function showUpdates(area, revision) {
  const filters = $('update-filter');
  filters.replaceChildren();
  for (const key of ['', ...areas]) {
    const a = link(key ? rules[key].title : '全部', '#/updates' + (key ? '/' + key : ''));
    if (key === area) a.setAttribute('aria-current', 'page');
    filters.append(a);
  }
  const list = $('changes');
  list.replaceChildren();
  for (const release of releases) {
    if (!revision && release.title && (!area || !release.entries)) {
      const item = node('article', null, 'entry');
      const changes = node('ul', null, 'release-notes');
      for (const sentence of release.note.match(/[^。]+。?/gu) || []) changes.append(node('li', sentence));
      item.append(node('p', release.date + ' · v' + release.version, 'entry-meta'), node('h2', release.title), changes);
      if (release.video) {
        const player = node('video');
        player.controls = true;
        player.playsInline = true;
        player.preload = 'none';
        player.src = release.video;
        const track = node('track');
        track.kind = 'subtitles';
        track.srclang = 'en';
        track.label = 'English';
        track.src = './media/four-crypto-checks.en.vtt';
        player.append(track);
        const selectCaptions = () => {
          track.track.mode = language === 'en' ? 'showing' : 'disabled';
        };
        player.addEventListener('loadedmetadata', selectCaptions);
        selectCaptions();
        writeAttribute(player, 'aria-label', '观看首版原理短片');
        item.append(player, link('下载原版短片', release.video, 'quiet-action'));
      }
      list.append(item);
    }
    for (const [k, r] of Object.entries(release.entries || {})) {
      if ((area && k !== area) || (revision && r.revision !== revision)) continue;
      const card = node('article', null, 'entry');
      card.append(
        node(
          'p',
          release.date + ' · v' + release.version + ' · ' + r.id + ' / r' + r.revision,
          'entry-meta'
        ),
        node('h2', r.title),
        node('p', r.change),
        node('p', message('对旧报告的影响　{0}', r.impact)),
        sourceLink(r)
      );
      const related = project.records.filter(
        (row) => row.area === k && row.revision < r.revision
      ).length;
      if (related) {
        card.append(
          link('本项目有 ' + related + ' 条早期记录，查看重评', '#/reports', 'quiet-action')
        );
      }
      list.append(card);
    }
  }
}
window.addEventListener('pqc:language', () => {
  for (const video of $('changes').querySelectorAll('video'))
    if (video.textTracks[0]) video.textTracks[0].mode = language === 'en' ? 'showing' : 'disabled';
});

function showCases(area) {
  $('case-preview').hidden = true;
  $('case-preview').replaceChildren();
  $('case-buttons').replaceChildren();
  examples[area].forEach(([label, expected, facts], index) => {
    const row = node('div', null, 'case-row');
    const replay = button('回放', () => {
      const box = $('case-preview');
      box.hidden = false;
      box.replaceChildren(node('h3', label));
      void capture(box, area, facts, exampleOptions(area, index));
    }, 'quiet-action');
    writeAttribute(replay, 'aria-label', message('回放 {0}', label));
    row.append(node('span', label), statusBadge({ code: expected }), replay);
    $('case-buttons').append(row);
  });
}
const featureTitles = {
  https: '检查网站的加密连接与证书',
  identity: '检查手里的证书或公钥',
  storage: '检查存储数据怎么加密',
  bitcoin: '检查一笔比特币收款'
};
const aliases = {
  method: 'https',
  website: 'https/tool',
  'public-key-input': 'identity/material',
  bitcoin: 'bitcoin/tool',
  storage: 'storage/tool',
  identity: 'identity/tool',
  https: 'https/tool'
};
let renderedUrl;
function route(event) {
  // A single history traversal can emit both popstate and hashchange.
  if (location.href === renderedUrl) return;
  for (const video of $('changes').querySelectorAll('video')) video.pause();
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  const url = new URL(location.href);
  const domain = domainInUrl(url);
  if (domain) {
    const canonical = reportUrl(domain);
    if (canonical.href !== url.href) history.replaceState(null, '', canonical);
  } else if (url.hash && url.pathname !== appBase.pathname) {
    const tab = languageUrl(appBase, url.searchParams.get('lang'));
    tab.hash = url.hash;
    history.replaceState(null, '', tab);
  }
  renderedUrl = location.href;
  const hash = location.hash.slice(1);
  const [requested, part, revisionPart] = (
    (Object.hasOwn(aliases, hash) ? aliases[hash] : '') ||
    hash.replace(/^\/+/, '') ||
    'https'
  ).split('/');
  const page = [...areas, 'reports', 'updates', 'standards'].includes(requested)
    ? requested
    : 'https';
  const feature = areas.includes(page);
  const skip = document.querySelector('.skip');
  const destination = domain ? 'site-report' : !feature ? page + '-page' : null;
  skip.href = destination ? '#' + destination : '#/' + page + '/tool';
  writeText(skip, destination ? '跳到主要内容' : '跳到检查工具');
  skip.onclick = destination
    ? (event) => {
        event.preventDefault();
        const target = $(destination);
        target.tabIndex = -1;
        target.focus();
      }
    : focusCurrentTool;
  $('feature').hidden = !feature;
  $('reports-page').hidden = page !== 'reports';
  $('standards-page').hidden = page !== 'standards';
  $('story-guide').hidden = !feature || Boolean(domain);
  $('area-standards').href = '#/standards' + (feature ? '/' + page : '');
  $('area-updates').href = '#/updates' + (feature ? '/' + page : '');
  $('updates-page').hidden = page !== 'updates';
  for (const nav of document.querySelectorAll('[data-nav]')) {
    if (nav.dataset.nav === page) nav.setAttribute('aria-current', 'page');
    else nav.removeAttribute('aria-current');
  }
  if (feature) {
    for (const el of document.querySelectorAll('[data-show]'))
      el.hidden = !el.dataset.show.split(' ').includes(page);
    if (currentArea !== page) {
      selectStory(page);
      showCases(page);
    }
    writeText($('feature-name'), rules[page].title);
    writeText($('tool-heading'), featureTitles[page]);
    $('jump-to-check').href = '#/' + page + '/tool';
    writeText(
      $('jump-to-check'),
      {
        https: '直接检查网站',
        identity: '检查我的公钥或证书',
        storage: '检查我的配置',
        bitcoin: '检查我的收款'
      }[page]
    );
    if (part === 'story' || hash === 'method')
      requestAnimationFrame(() => $('story-guide').scrollIntoView({ block: 'start' }));
  } else {
    pauseStory();
    if (page === 'standards') showStandards(areas.includes(part) ? part : '');
    if (page === 'updates') {
      const area = areas.includes(part) ? part : '';
      const version = releases.find(release => {
        const entry = release.entries?.[area];
        return entry && 'r' + entry.revision === revisionPart;
      });
      showUpdates(area, version?.entries[area].revision);
    }
    if (page === 'reports') handle(displayProjects);
  }
  if (domain) {
    if (event?.type !== 'pqc:navigate') $('check-start').scrollIntoView({ block: 'start' });
  } else if (!['tool', 'material', 'story'].includes(part) && hash !== 'method') window.scrollTo(0, 0);
  writeText(
    document.querySelector('title'),
    (domain ||
      (feature
        ? featureTitles[page]
        : page === 'reports'
          ? '项目报告'
          : page === 'standards'
            ? '采用标准'
            : '更新记录')) + ' · 密码学升级工具箱'
  );
  currentArea = page;
  window.dispatchEvent(new CustomEvent('pqc:page', { detail: { page, domain } }));
  if (feature && (part === 'tool' || part === 'material')) {
    focusTool(page);
  }
}
function focusTool(page) {
  const field = $(
    {
      https: 'site-target',
      identity: 'public-key',
      storage: 'storage-json',
      bitcoin: 'bitcoin-target'
    }[page]
  );
  field.focus({ preventScroll: true });
  $('tool').scrollIntoView({ block: 'start' });
}
function focusCurrentTool(event) {
  if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    focusTool(currentArea);
  }
}
$('jump-to-check').addEventListener('click', focusCurrentTool);
document.addEventListener('click', (event) => {
  const trigger = event.target.closest('[data-panel]');
  if (trigger) $(trigger.dataset.panel).showModal();
  const close = event.target.closest('[data-close]');
  if (close) close.closest('dialog').close();
});
updateCount();
if (!persistence) status('浏览器未允许持久保存。请在关闭窗口前导出 JSON。');
window.addEventListener('hashchange', route);
window.addEventListener('popstate', route);
window.addEventListener('pqc:navigate', route);
window.addEventListener('pageshow', () => {
  if (location.hash.startsWith('#/reports')) handle(displayProjects);
});
route();
