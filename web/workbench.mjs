import catalog from './standards.mjs';
import {
  rules,
  releases,
  labels,
  makeRecord,
  evaluate,
  compareRecords,
  shortSubject,
  taskForRecord,
  readProject,
  emptyProject,
  markdown
} from './reports.mjs';
import { examples, exampleOptions } from './cases.mjs';
import { selectStory, pauseStory } from './story.mjs';
import { initialProject, allProjects, save, remember, persistence } from './project-store.mjs';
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
const node = (tag, value, className) => {
  const el = document.createElement(tag);
  if (value != null) el.textContent = value;
  if (className) el.className = className;
  return el;
};
function link(text, href) {
  const el = node('a', text);
  el.href = href;
  if (href.startsWith('https:')) {
    el.target = '_blank';
    el.rel = 'noreferrer';
  }
  return el;
}
function button(text, handler, cls = 'example') {
  const el = node('button', text, cls);
  el.type = 'button';
  el.addEventListener('click', handler);
  return el;
}
function reportName(p) {
  return (p.project === demoProject ? '历史报告演示' : '项目') + ' · ' + p.project.slice(0, 8);
}
function status(text) {
  $('file-status').textContent = text;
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
function summaryText(result) {
  return node('p', result.summary, 'summary-text');
}
function factsTable(facts) {
  const table = node('dl', null, 'fact-list');
  for (const [key, value] of Object.entries(facts)) {
    table.append(node('dt', labels[key] || key), node('dd', valueText(value)));
  }
  return table;
}
function expand(title) {
  const el = node('details', null, 'report-details');
  el.append(node('summary', title));
  return el;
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
      const updated = await save({ format: 'pqc-project/1', project: identity, records: assigned });
      if (project.project === identity) {
        project = updated;
        updateCount();
      }
      btn.textContent = '已保存到项目报告';
      feedback.textContent =
        '已保存 ' + records.length + ' 项' + (persistence ? '' : '到当前窗口，请导出 JSON');
    } catch (e) {
      feedback.textContent = e.message;
      btn.disabled = false;
    }
  });
  controls.append(btn);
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
    host.append(link('项目报告', '#/reports'), feedback);
  } catch (e) {
    feedback.textContent = e.message;
    host.append(feedback);
  }
}

export async function capture(host, area, facts, options = {}, compact = false) {
  const identity = project.project;
  const panel = node('section', null, 'capture');
  host.append(panel);
  try {
    const record = await makeRecord(identity, area, facts, options);
    const result = evaluate(record),
      rule = rules[area];
    if (!compact) panel.append(statusBadge(result), summaryText(result), node('p', result.next));
    const controls = node('div', null, 'small-tools');
    const feedback = node('span', '', 'feedback');
    feedback.setAttribute('role', 'status');
    const withAssignment = () => ({
      ...record,
      component: $('component').value.trim() || record.component,
      owner: $('owner').value.trim() || record.owner
    });
    const copy = button('复制交接任务', async () => {
      const body = markdown({ records: [withAssignment()] });
      try {
        await navigator.clipboard.writeText(body);
        feedback.textContent = '交接任务已复制。';
      } catch {
        const box = node('textarea');
        box.readOnly = true;
        box.value = body;
        box.setAttribute('aria-label', '交接任务');
        panel.append(box);
        box.focus();
        box.select();
        feedback.textContent = '交接任务已选中，可手动复制。';
      }
    });
    addSaveButton(controls, feedback, identity, [record]);
    controls.append(
      copy,
      link('查看规则 r' + rule.revision, '#/updates/' + area),
      link('项目报告', '#/reports')
    );
    panel.append(
      node(
        'p',
        (record.sample ? '演示样例 · ' : '') + sources[record.source] + ' · ' + reportName(project),
        'field-note'
      ),
      controls,
      feedback
    );
    const detail = expand('本次核对的字段');
    detail.append(factsTable(record.facts));
    if (!compact) panel.append(detail);
  } catch (e) {
    panel.textContent = e.message;
  }
}

function updateCount() {
  $('report-count').textContent = String(project.records.length);
  for (const id of ['export-json', 'export-md']) $(id).disabled = project.records.length === 0;
}
function comparePanel(before, after) {
  const el = node('div', null, 'comparison'),
    c = compareRecords(before, after);
  el.append(node('strong', c.label), node('p', c.detail));
  if (c.label === '本次观察相同' || c.changes.length) {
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
            valueText(before.facts[key]) +
            ' → ' +
            valueText(after.facts[key])
        )
      );
  }
  return el;
}
function recordCard(r, records) {
  const rule = rules[r.area],
    result = evaluate(r),
    old = evaluate(r, r.revision);
  const card = node('article', null, 'entry');
  const head = node('div', null, 'entry-head');
  head.append(
    node('h3', (r.sample ? '演示 · ' : '') + (r.component || rule.title)),
    statusBadge(result)
  );
  card.append(
    head,
    node('p', rule.title + ' · ' + shortSubject(r) + ' · ' + sources[r.source], 'entry-meta'),
    summaryText(result),
    node('p', '下一步　' + result.next)
  );
  card.append(node('p', '验收方法　' + taskForRecord(r).verify));
  if (r.owner) card.append(node('p', '维护人　' + r.owner));
  const detail = expand('证据、规则和前后比较');
  detail.append(
    node(
      'p',
      '采集时间　' +
        (r.observedAt ? formatTime(r.observedAt) : '待补') +
        ' · 保存时间　' +
        formatTime(r.savedAt)
    )
  );
  detail.append(node('h4', '同一份证据的规则重评'));
  if (r.revision !== rule.revision) {
    detail.append(
      node('p', '保存时 r' + r.revision + '　' + old.summary),
      node('p', '当前 r' + rule.revision + '　' + result.summary),
      node('p', rule.impact)
    );
  } else detail.append(node('p', '保存时与当前使用同一版规则 r' + rule.revision + '。'));
  const links = node('div', null, 'small-tools');
  links.append(link(rule.id + ' · 更新记录', '#/updates/' + r.area), sourceLink(rule));
  detail.append(links, factsTable(r.facts), node('h4', '同一对象的两次采集'));
  const peers = r.subject
    ? records
        .filter(
          (p) =>
            p.id !== r.id &&
            p.area === r.area &&
            p.subject === r.subject &&
            p.sample === r.sample &&
            (p.savedAt < r.savedAt ||
              (p.savedAt === r.savedAt && records.indexOf(p) < records.indexOf(r)))
        )
        .reverse()
        .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
    : [];
  if (peers.length) {
    const select = node('select');
    select.setAttribute('aria-label', '用于比较的早期记录');
    peers.forEach((p, i) =>
      select.add(
        new Option(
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
    detail.append(select, comparison);
  } else
    detail.append(
      node(
        'p',
        r.subject ? '还没有保存这个对象的更早记录。' : '先补对象标识，才能和以后采集的结果比较。'
      )
    );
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
      link('检查第一个网站', '#/https/tool')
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
  project = projects.find((p) => p.project === project.project) || project;
  const select = $('project-select');
  select.replaceChildren();
  for (const p of projects)
    select.add(new Option(reportName(p) + '（' + p.records.length + ' 条）', p.project));
  select.value = project.project;
  updateCount();
  displayRecords();
}
async function choose(p) {
  project = p;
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
$('project-select').onchange = (e) => {
  const id = e.target.value;
  handle(async () => {
    const list = await allProjects();
    await choose(list.find((p) => p.project === id));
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
    download(markdown(project), 'text/markdown;charset=utf-8', 'md');
  });

function showUpdates(area) {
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
    if (release.title && (!area || !release.entries)) {
      const item = node('article', null, 'entry');
      item.append(
        node('p', release.date + ' · v' + release.version, 'entry-meta'),
        node('h2', release.title),
        node('p', release.note)
      );
      if (release.video) item.append(link('观看首版原理短片', release.video));
      list.append(item);
    }
    for (const [k, r] of Object.entries(release.entries || {})) {
      if (area && k !== area) continue;
      const card = node('article', null, 'entry');
      card.append(
        node(
          'p',
          release.date + ' · v' + release.version + ' · ' + r.id + ' / r' + r.revision,
          'entry-meta'
        ),
        node('h2', r.title),
        node('p', r.change),
        node('p', '对旧报告的影响　' + r.impact),
        sourceLink(r)
      );
      const related = project.records.filter(
        (row) => row.area === k && row.revision < r.revision
      ).length;
      if (related) card.append(link('本项目有 ' + related + ' 条早期记录，查看重评', '#/reports'));
      list.append(card);
    }
  }
}
function showCases(area) {
  $('case-preview').hidden = true;
  $('case-preview').replaceChildren();
  $('case-buttons').replaceChildren();
  examples[area].forEach(([label, , facts], index) => {
    $('case-buttons').append(
      button(label, () => {
        const box = $('case-preview');
        box.hidden = false;
        box.replaceChildren(node('h3', label));
        void capture(box, area, facts, exampleOptions(area, index));
      })
    );
  });
}
const featureCopy = {
  https: [
    '检查网站的加密连接与证书',
    '输入一个域名，看看连接如何加密、网站用什么证书证明身份，以及该从哪里开始升级。'
  ],
  identity: [
    '检查手里的证书或公钥',
    '粘贴 PEM 证书、公开密钥或 OpenSSH 公钥，读取算法与签发信息。材料只在这个浏览器解析。'
  ],
  storage: [
    '检查存储数据怎么加密',
    '从一份 AWS 配置开始。选择桶、对象或 KMS 密钥，查看它能证明什么，还需要核对哪一层。'
  ],
  bitcoin: [
    '检查一笔比特币收款',
    '输入交易或收款地址，查看输出如何锁定、公钥是否可见，以及哪些信息还需要商家核实。'
  ]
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
function route() {
  const url = new URL(location.href);
  const domain = domainInUrl(url);
  if (domain) {
    const canonical = reportUrl(domain);
    if (canonical.href !== url.href) history.replaceState(null, '', canonical);
  } else if (url.hash && url.pathname !== appBase.pathname) {
    const tab = new URL(appBase);
    tab.hash = url.hash;
    history.replaceState(null, '', tab);
  }
  const hash = location.hash.slice(1);
  const [requested, part] = (
    (Object.hasOwn(aliases, hash) ? aliases[hash] : '') ||
    hash.replace(/^\/+/, '') ||
    'https'
  ).split('/');
  const page = [...areas, 'reports', 'updates'].includes(requested) ? requested : 'https';
  const feature = areas.includes(page);
  $('feature').hidden = !feature;
  $('reports-page').hidden = page !== 'reports';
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
    $('feature-name').textContent = rules[page].title;
    [$('tool-heading').textContent, $('tool-intro').textContent] = featureCopy[page];
    document.querySelector('.skip').href = '#/' + page + '/tool';
    $('area-updates').href = '#/updates/' + page;
    if (part === 'story' || hash === 'method') {
      $('story-guide').open = true;
      requestAnimationFrame(() => $('story-guide').scrollIntoView({ block: 'start' }));
    } else if (currentArea !== page) $('story-guide').open = false;
    if (part === 'material') requestAnimationFrame(() => $('public-key').focus());
    if (part === 'tool' || part === 'material') requestAnimationFrame(() => $('tool').focus());
  } else {
    pauseStory();
    if (page === 'updates') showUpdates(areas.includes(part) ? part : '');
    if (page === 'reports') handle(displayProjects);
  }
  if (!['tool', 'material', 'story'].includes(part) && hash !== 'method') window.scrollTo(0, 0);
  document.title =
    (domain || (feature ? featureCopy[page][0] : page === 'reports' ? '项目报告' : '更新记录')) +
    ' · 密码学升级工具箱';
  currentArea = page;
  window.dispatchEvent(new CustomEvent('pqc:page', { detail: { page, domain } }));
}
$('story-jump').addEventListener('click', () => {
  $('story-guide').open = true;
  $('story-guide').querySelector('summary').focus();
  $('story-guide').scrollIntoView({ block: 'start' });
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
