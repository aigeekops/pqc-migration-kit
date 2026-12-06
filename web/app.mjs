import { writeText, writeAttribute } from './language-ui.mjs';
import { websiteProbeRequest } from './probe-config.mjs';
import { language, translate, verbatim, message as localizedMessage } from './i18n.mjs';
import { detailPanel } from './detail-panel.mjs';
import { reportUrl, domainInUrl, sampleDomain } from './site-route.mjs';
import { buildSiteReport, renderSiteReport, sampleReport } from './site-report.mjs';
import { capture, saveSiteObservations } from './workbench.mjs';
import { websiteScope, storageScope, bitcoinScope, publicMaterialScope, parseClient, clientExample } from './materials.mjs';
import catalog, { evidenceArea } from './standards.mjs';
import { localCheck, migrationTasks, migrationText } from './migration.mjs';
import { formatTime, inspectStorage, normalizeDomain } from './evidence.mjs';
import { inspectPublicKey } from './public-key.mjs';
import { describeAddress, describeTransaction, normalizeAddress, parseBitcoinTarget } from './bitcoin.mjs';

const $ = id => document.getElementById(id);
const ledgerProviders = [
  { name: 'Blockstream', origin: 'https://blockstream.info' },
  { name: 'mempool.space', origin: 'https://mempool.space' }
];
const firstPayment = 'f4184fc596403b9d638783cf57adfe4c75c605f6356fbc91338530e9831e9e16';
const sshExample = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAINdamAGCsQq31Uv+08lkBzoO4XLz2qYjJa8CGmj3B1Ea';
const storageExamples = {
  bucket: { ServerSideEncryptionConfiguration: { Rules: [{ ApplyServerSideEncryptionByDefault: { SSEAlgorithm: 'AES256' } }] } },
  object: { ServerSideEncryption: 'aws:kms', SSEKMSKeyId: 'fixture-symmetric-key', VersionId: 'example-version' },
  kms: { KeyMetadata: { KeyId: 'fixture-rsa-key', KeySpec: 'RSA_3072', KeyUsage: 'ENCRYPT_DECRYPT', KeyState: 'Enabled' } }
};

function element(tag, value, className) {
  const node = document.createElement(tag);
  if (value !== undefined) writeText(node, value);
  if (className) node.className = className;
  return node;
}

function recordsGroup(group) {
  const list = element('div');
  const more = element('button', '再显示 20 条', 'example');
  more.type = 'button';
  let index = 0;
  function next() {
    const end = Math.min(index + 20, group.records.length);
    while (index < end) {
      const [heading, ...lines] = group.records[index++];
      const row = element('div', undefined, 'record');
      row.append(element('b', heading));
      for (const line of lines) if (line) row.append(element('span', line));
      list.append(row);
    }
    more.hidden = index >= group.records.length;
  }
  next();
  more.addEventListener('click', next);
  const section = element('section');
  section.append(element('h3', group.title), list, more);
  return section;
}

function actionCard(report, scope, domain) {
  const task = migrationTasks[report.guide];
  const check = localCheck(report, domain);
  const card = element('section', undefined, 'migration-action');
  const heading = element('h5', task.title);
  const labels = element('dl');
  for (const [label, text] of [['修改位置', task.owner], ['第一步', task.first], ['怎样验收', task.verify]]) {
    labels.append(element('dt', label), element('dd', text));
  }
  const buttons = element('div', undefined, 'task-buttons');
  const copy = element('button', '复制含原始对象的任务', 'example');
  copy.type = 'button';
  const status = element('span', '', 'copy-status');
  status.setAttribute('role','status');
  const fallback = element('textarea');
  fallback.rows = 5;
  fallback.readOnly = true;
  fallback.hidden = true;
  writeAttribute(fallback, 'aria-label', '可复制的迁移任务');
  copy.addEventListener('click', async () => {
    const text = migrationText(report, scope, check, language);
    try {
      await navigator.clipboard.writeText(text);
      writeText(status, '任务已复制');
    } catch {
      fallback.value = text;
      fallback.hidden = false;
      fallback.focus();
      fallback.select();
      writeText(status, '任务文本已选中，可手动复制');
    }
  });
  buttons.append(copy);
  if (domain) {
    const retest = element('button', '复测这个入口', 'example');
    retest.type = 'button';
    retest.addEventListener('click', () => {
      $('site-target').value = domain;
      writeText($('site-submit'), '检查网站');
      $('site-form').requestSubmit();
      $('site-context').scrollIntoView({ block: 'center' });
    });
    buttons.append(retest);
  }
  buttons.append(status);
  card.append(element('p', '下一步', 'task-label'), heading, labels);
  if (check) {
    const details = element('section', undefined, 'task-command');
    const code = element('code', check.command);
    const link = element('a', '命令文档', 'result-link');
    link.href = check.url; link.target = '_blank'; link.rel = 'noreferrer';
    details.append(element('h5', check.label), code, element('p', check.note, 'result-note'), link);
    card.append(details);
  }
  card.append(buttons, fallback);
  return card;
}

function render(id, report, scope = report.taskScope, domain = '', options) {
  const state = element('span', report.state[0], 'state');
  state.dataset.tone = report.state[1];
  const content = document.createDocumentFragment();
  content.append(state, element('h4', report.title, 'result-title'), element('p', report.detail, 'result-description'));
  const highlights = (report.rows || []).filter(([label]) =>
    ['公钥算法', '签发算法', '所查范围', '已确认链上的未花费输出'].includes(label));
  if (highlights.length) {
    const fields = element('dl', undefined, 'observed-values');
    for (const [label,value] of highlights) fields.append(element('dt',label), element('dd',value));
    content.append(fields);
  }
  if (report.rows?.length || report.groups?.length || report.note || report.link) {
    const details = element('div');
    const list = element('dl', undefined, 'evidence-list');
    for (const [label, value] of report.rows ?? []) {
      const row = element('div');
      row.append(element('dt', label), element('dd', ['对象记录的 KMS 密钥','对象版本','密钥标识','证书主体','签发者'].includes(label) ? verbatim(value) : value));
      list.append(row);
    }
    if (list.childElementCount) details.append(list);
    if (report.guide) {
      const area = evidenceArea(report.guide);
      const link = element('a','采用标准','result-link');
      link.href = '#/standards/' + (area === 'tls' ? 'https' : area);
      details.append(link);
    }
    if (report.note) details.append(element('p', report.note, 'result-note'));
    if (report.link) {
      const link = element('a', report.link[0], 'result-link');
      link.href = report.link[1];
      link.target = '_blank';
      link.rel = 'noreferrer';
      details.append(link);
    }
    for (const group of report.groups ?? []) details.append(recordsGroup(group));
    content.append(detailPanel('检查证据', details));
  }
  if (migrationTasks[report.guide]) {
    const task = migrationTasks[report.guide];
    content.append(element('h5',task.title), element('p',task.first),
      detailPanel('升级与验收步骤', actionCard(report, scope, domain)));
  }
  $(id).replaceChildren(content);
  if (report.facts && options) {
    const area = evidenceArea(report.guide);
    void capture($(id), area === 'tls' ? 'https' : area, report.facts, options, true);
  }
}

function message(id, value) {
  $(id).replaceChildren(element('p', value, 'empty-state'));
}

function siteContext(value) {
  $('site-context').classList.remove('sr-status');
  writeText($('site-context'), value);
  $('site-context').hidden = !value;
}

const tasks = new Map();
function cancel(slot) {
  const previous = tasks.get(slot);
  if (previous) {
    clearTimeout(previous.timer);
    previous.controller.abort();
    tasks.delete(slot);
  }
}

async function run(slot, work, onError) {
  cancel(slot);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  const task = { controller, timer };
  tasks.set(slot, task);
  try {
    const show = await work(controller.signal);
    if (tasks.get(slot) === task) show();
  } catch (error) {
    if (tasks.get(slot) === task) {
      onError(controller.signal.aborted ? '查询超时，请重试。' : error.message);
    }
  } finally {
    clearTimeout(timer);
    if (tasks.get(slot) === task) tasks.delete(slot);
  }
}

async function readJson(url, signal) {
  let response;
  try {
    response = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' });
  } catch {
    throw new Error('查询服务暂时无法连接，请检查网络后重试。');
  }
  if (response.status === 429) throw new Error('查询服务暂时限流，请稍后重试。');
  if (response.status === 404) throw new Error('查询服务未找到这条记录，请核对输入。');
  if (!response.ok) throw new Error('查询服务未能完成请求（HTTP ' + response.status + '），请核对输入或稍后重试。');
  try { return await response.json(); }
  catch { throw new Error('查询服务返回了无法读取的记录，请稍后重试。'); }
}

let activeDomain = null;
function showInput(show) {
  $('check-start').hidden = !show;
  $('report-entry').hidden = show;
}
$('switch-site').addEventListener('click', () => requestAnimationFrame(() => {
  $('site-target').focus();
  $('site-target').select();
}));
function siteError(text) {
  showInput(true);
  $('site-report').replaceChildren();
  $('site-report').removeAttribute('aria-busy');
  siteContext(text);
}
function showWebsite(report, sample) {
  const model = buildSiteReport(report, sample);
  const items = [
    ['https', model.tls.facts, websiteScope(report.domain, report, 'https')],
    ['identity', model.identity.facts, websiteScope(report.domain, report, 'identity')]
  ];
  if (sample) for (const item of items) Object.assign(item[2], {source:'fixture',sample:true});
  const host = $('site-report');
  renderSiteReport(host, model, {
    shareUrl: () => reportUrl(report.domain,undefined,language).href,
    retry: sample ? null : () => queryWebsite(report.domain),
    saveRecords: controls => void saveSiteObservations(controls, items)
  });
  host.removeAttribute('aria-busy');
  showInput(false);
  const title = host.querySelector('h1');
  title.tabIndex = -1;
  title.focus({preventScroll:true});
  siteContext('');
  writeText($('site-context'), '已生成 ' + report.domain + ' 的网站报告。');
  $('site-context').hidden = false;
  $('site-context').classList.add('sr-status');
}
function queryWebsite(domain) {
  activeDomain = domain;
  showInput(true);
  cancel('site');
  const host = $('site-report');
  host.replaceChildren();
  $('site-target').value = domain;
  writeText($('site-submit'), '检查网站');
  $('site-context').classList.remove('sr-status');
  if (domain === sampleDomain) { showWebsite(sampleReport,true); return; }
  host.setAttribute('aria-busy','true');
  siteContext('正在检查 ' + domain + ' 的连接与证书…');
  return run('site', async signal => {
    const request = await websiteProbeRequest(domain, signal);
    const report = await readJson(request, signal);
    if (typeof report?.domain !== 'string' || report.domain.toLowerCase() !== domain ||
        !report.raw || typeof report.raw !== 'object' || Array.isArray(report.raw)) {
      throw new Error('探针未取得对应域名的报告。');
    }
    return () => showWebsite(report, false);
  }, text => siteError(domain + ' · ' + text));
}
function navigateToSite(domain) {
  const url = reportUrl(domain);
  if (url.href === location.href) { queryWebsite(domain); return; }
  history.pushState(null, '', url);
  window.dispatchEvent(new Event('pqc:navigate'));
}
function syncWebsite(domain) {
  if (domain && domain !== activeDomain) queryWebsite(domain);
  if (!domain && activeDomain) {
    cancel('site');
    activeDomain = null;
    siteError('');
  }
}
window.addEventListener('pqc:page', event => syncWebsite(event.detail.domain));
syncWebsite(domainInUrl(new URL(location.href)));

async function ledgerReport(target, filter, order, signal) {
  const key = target.kind === 'tx' ? 'tx/' + target.id : 'address/' + target.address;
  const extra = target.kind === 'tx' ? '/outspends' : '/txs/chain';
  let partial;
  let failure;
  for (const provider of ledgerProviders) {
    if (signal.aborted) break;
    const attempt = new AbortController();
    const stop = () => attempt.abort();
    signal.addEventListener('abort', stop, { once: true });
    const timer = setTimeout(stop, 10000);
    let main;
    let related;
    try {
      const base = provider.origin + '/api/' + key;
      [main, related] = await Promise.all([
        readJson(base, attempt.signal), readJson(base + extra, attempt.signal).catch(() => null)
      ]);
    } catch (error) {
      failure = error;
      continue;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      stop();
    }
    const report = target.kind === 'tx' ? describeTransaction(target, main, related, filter) :
      describeAddress(target.address, main, related);
    const observedAt = new Date().toISOString();
    const readAt = formatTime(observedAt);
    report.observation = bitcoinScope(target,filter,provider.name === 'Blockstream' ? 'blockstream' : 'mempool',observedAt,order);
    report.rows.push(['索引来源', provider.name + ' · Bitcoin 主网'], ['读取时间', readAt]);
    report.taskScope += ' · ' + provider.name + ' · ' + readAt;
    report.link[1] = provider.origin + '/' + key + (target.kind === 'tx' && target.output !== null ? '#vout=' + target.output : '');
    if (Array.isArray(related) && (target.kind !== 'tx' || related.length === main.vout.length)) return report;
    partial ??= report;
  }
  if (partial) return partial;
  throw failure ?? new Error('查询超时，请重试。');
}

function queryBitcoin(target, filter, order, sample = false) {
  const id = target.kind === 'tx' ? target.id : target.address;
  message('bitcoin-result', '正在向主网索引查询 ' + id + '…');
  return run('bitcoin', async signal => {
    const report = await ledgerReport(target, filter, order, signal);
    if (sample) report.observation.sample = true;
    return () => render('bitcoin-result', report, report.taskScope, '', report.observation);
  }, text => message('bitcoin-result', text));
}

let bitcoinScopeId = '';
function syncOptions() {
  const page = document.querySelector('.tabs [aria-current="page"]')?.dataset.nav;
  let tx;
  try { tx = parseBitcoinTarget($('bitcoin-target').value); } catch { /* Validate on submit. */ }
  const id = tx?.kind === 'tx' ? tx.id : '';
  if (id !== bitcoinScopeId) clearFilter();
  bitcoinScopeId = id;
  const output = tx?.output;
  if (id && $('order-ref').dataset.output !== String(output)) $('order-ref').value = '';
  $('order-ref').dataset.output = String(output);
  $('payment-options').hidden = page !== 'bitcoin' || !id;
  $('payment-order-field').hidden = !id || output == null;
  writeText($('payment-options'), output == null ? '筛选收款输出' : '关联商家订单');
  $('storage-options').hidden = page !== 'storage' || !$('storage-json').value.trim();
}
function clearFilter() {
  $('order-ref').value = '';
  $('payment-address').value = '';
}
$('bitcoin-target').addEventListener('input', syncOptions);
$('storage-json').addEventListener('input', syncOptions);
window.addEventListener('pqc:page',syncOptions);
syncOptions();

$('site-form').addEventListener('submit', event => {
  event.preventDefault();
  const value = $('site-target').value.trim();
  $('site-target').removeAttribute('aria-invalid');
  cancel('site');
  try {
    const target = parseBitcoinTarget(value);
    if (target) {
      if ($('bitcoin-target').value !== value) clearFilter();
      $('bitcoin-target').value = value;
      location.hash = '#/bitcoin/tool';
      siteContext('已识别比特币主网记录，结果显示在下方。');
      $('bitcoin-form').requestSubmit();
      return;
    }
    navigateToSite(value.toLowerCase() === sampleDomain ? sampleDomain : normalizeDomain(value));
  } catch (error) {
    if (activeDomain) {
      const home = new URL('./#/https', import.meta.url); home.search = location.search;
      history.pushState(null, '', home);
      window.dispatchEvent(new Event('pqc:navigate'));
    }
    siteError(error.message);
    $('site-target').setAttribute('aria-invalid','true');
    $('site-target').focus();
  }
});

$('site-target').addEventListener('input', () => {
  $('site-target').removeAttribute('aria-invalid');
  let bitcoin = false;
  try { bitcoin = Boolean(parseBitcoinTarget($('site-target').value)); } catch { /* Validate on submit. */ }
  writeText($('site-submit'), bitcoin ? '查链上记录' : '检查网站');
});
for (const button of document.querySelectorAll('[data-site]')) {
  button.addEventListener('click', () => {
    $('site-target').value = button.dataset.site;
    writeText($('site-submit'), '检查网站');
    $('site-form').requestSubmit();
  });
}

$('bitcoin-form').addEventListener('submit', event => {
  event.preventDefault();
  cancel('bitcoin');
  try {
    const target = parseBitcoinTarget($('bitcoin-target').value);
    if (!target) throw new Error('请输入主网交易 ID、收款地址，或 mempool.space、blockstream.info 的交易或地址链接。普通网站网址只用于网站检测。');
    const filter = target.kind === 'tx' ? $('payment-address').value.trim() : '';
    if (filter && target.kind !== 'tx') throw new Error('限定收款地址适用于交易查询，请输入交易 ID 或清空限定地址。');
    const order = target.kind === 'tx' && target.output !== null ? $('order-ref').value.trim() : '';
    if (order && (target.kind !== 'tx' || target.output === null)) throw new Error('关联订单需要明确的 TXID 和收款输出编号。');
    queryBitcoin(target, filter ? normalizeAddress(filter) : '', order, target.kind === 'tx' && target.id === firstPayment);
  } catch (error) { message('bitcoin-result', error.message); }
});
$('bitcoin-example').addEventListener('click', () => {
  clearFilter();
  $('case-library').close();
  $('bitcoin-target').value = firstPayment;
  syncOptions();
  $('bitcoin-form').requestSubmit();
});

function bindLocal(formId, inputId, resultId, inspect, collect) {
  const field = $(inputId);
  field.addEventListener('beforeinput',()=>{ field.dataset.replaced = String(field.selectionStart === 0 && field.selectionEnd === field.value.length); });
  field.addEventListener('input',()=>{
    if (!field.value.trim() || field.dataset.replaced === 'true') delete field.dataset.sample;
  });
  $(formId).addEventListener('submit', event => {
    event.preventDefault();
    try {
      const input = $(inputId);
      const report = inspect(input.value);
      const isSample = Boolean(input.dataset.sample);
      const scope = locale => (isSample ? translate('演示样例', locale) + ' · ' : '') +
        translate(report.displayScope || report.taskScope, locale);
      if (isSample) report.detail = localizedMessage('演示样例。{0}', report.detail);
      const options = collect(input.value,Boolean(input.dataset.sample));
      render(resultId, report, scope, '', options);
    } catch (error) { message(resultId, error.message); }
  });
}
bindLocal('storage-form', 'storage-json', 'storage-result', inspectStorage, (value,sample) => storageScope(value,{
  sample, bucket:$('bucket-name').value, name:$('object-name').value, time:$('storage-time').value.trim(), unversioned:$('unversioned').checked
}));
bindLocal('public-key-form', 'public-key', 'public-key-result', inspectPublicKey, publicMaterialScope);
for (const button of document.querySelectorAll('[data-storage]')) {
  button.addEventListener('click', () => {
    $('case-library').close();
    $('storage-json').dataset.sample = 'true';
    $('storage-json').value = JSON.stringify(storageExamples[button.dataset.storage], null, 2);
    syncOptions();
    $('storage-form').requestSubmit();
  });
}
$('ssh-example').addEventListener('click', () => {
  $('case-library').close();
  $('public-key').dataset.sample = 'true';
  $('public-key').value = sshExample;
  $('public-key-form').requestSubmit();
});

$('open-key-file').addEventListener('click', () => $('key-file').click());
$('key-file').addEventListener('change', async () => {
  const file = $('key-file').files[0];
  if (!file) return;
  try {
    if (file.size > 200000) throw new Error('请选择小于 200 KB 的公开证书或公钥文本。');
    const body = await file.text();
    if (body.includes('PRIVATE KEY')) throw new Error('检测到私钥，请选择公开证书或公钥文件。');
    if (!body.includes('-----BEGIN ') && !/^(?:ssh-|ecdsa-|sk-)/.test(body.trim())) {
      throw new Error('请选择 PEM 或 OpenSSH 文本格式的公开材料。');
    }
    delete $('public-key').dataset.sample;
    $('public-key').value = body;
    $('public-key-form').requestSubmit();
  } catch (error) { message('public-key-result', error.message); }
  finally { $('key-file').value = ''; }
});

$('client-template').addEventListener('click',()=>{ $('client-json').value = JSON.stringify(clientExample,null,2); });
$('client-form').addEventListener('submit',event=>{
  event.preventDefault();
  try {
    const {facts,options}=parseClient($('client-json').value);
    $('client-dialog-error').replaceChildren();
    $('client-dialog').close();
    $('client-result').replaceChildren(element('h3','本机客户端记录'));
    requestAnimationFrame(() => $('client-result').scrollIntoView({block:'center'}));
    void capture($('client-result'),'https',facts,options);
  } catch(e){ message('client-dialog-error',e.message); }
});
$('bitcoin-unused').addEventListener('click',()=>{
  $('declaration-result').replaceChildren();
  $('declaration-dialog').showModal();
  void capture($('declaration-result'),'bitcoin',{kind:'unused'},{
    source:'manual',objectParts:['project-payment-method'],conditions:['merchant-declaration'],observedAt:new Date().toISOString()
  });
});

$('tool').addEventListener('submit',()=>{ $('case-preview').hidden = true; });

for (const id of ['bucket-name','object-name']) $(id).addEventListener('input',()=>{ $('unversioned').checked = false; });
