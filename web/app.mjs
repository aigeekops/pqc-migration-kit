import { writeAttribute, writeText } from './language-ui.mjs';
import { checkWebsite } from './probe-config.mjs';
import { importedSiteReport } from './site-collection.mjs';
import { language, translate, verbatim } from './i18n.mjs';
import { copyControl, element, taskSummary } from './result-view.mjs';
import { reportUrl, domainInUrl, sampleDomain } from './site-route.mjs';
import { buildSiteReport, renderSiteReport, sampleReport } from './site-report.mjs';
import { capture, saveSiteObservations } from './workbench.mjs';
import { websiteScope, storageScope, bitcoinScope, publicMaterialScope, parseClient, clientExample } from './materials.mjs';
import { evidenceArea } from './standards.mjs';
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

function recordsGroup(group) {
  const list = element('div');
  const more = element('button', '再显示 20 条', 'quiet-action');
  more.type = 'button';
  let index = 0;
  function next(limit) {
    const end = Math.min(index + limit, group.records.length);
    while (index < end) {
      const [heading, ...lines] = group.records[index++];
      const row = element('div', undefined, 'record');
      row.append(element('b', heading));
      for (const line of lines) if (line) row.append(element('span', line));
      list.append(row);
    }
    more.hidden = index >= group.records.length;
  }
  next(3);
  more.addEventListener('click', () => next(20));
  const section = element('section');
  section.append(element('h3', group.title), list, more);
  return section;
}


function render(id, report, scope, options) {
  const content = document.createDocumentFragment();
  const meta = element('div', undefined, 'result-meta');
  const state = element('span', report.state[0], 'state');
  state.dataset.tone = report.state[1];
  meta.append(state);
  if (options?.sample) meta.append(element('span', '演示样例', 'sample-label'));
  content.append(meta, element('h3', report.title, 'result-title'));
  if (report.summary) content.append(element('p', report.summary, 'finding-note'));
  const task = migrationTasks[report.guide];
  const check = localCheck(report);
  const checklist = copyControl('复制升级清单', () => migrationText(report, scope, check, language));
  if (!options?.sample && report.includesIdentifier)
    writeAttribute(checklist.querySelector('button'), 'title', '清单含本次报告的对象标识');
  content.append(taskSummary(task, checklist));
  if (report.rows?.length) {
    const fields = element('dl', undefined, 'evidence-list readable-facts');
    for (const [label, value] of report.rows) {
      if (label === '公钥算法' && report.guide === 'localKey') continue;
      const row = element('div');
      const raw = ['对象记录的 KMS 密钥', '对象版本', '密钥标识', '证书主体', '签发者'].includes(label);
      row.append(element('dt', label), element('dd', raw ? verbatim(value) : value));
      fields.append(row);
    }
    if (fields.childElementCount) content.append(fields);
  }
  for (const group of report.groups ?? []) content.append(recordsGroup(group));
  if (report.link) {
    const source = element('a', report.link[0], 'result-link');
    source.href = report.link[1];
    source.target = '_blank';
    source.rel = 'noreferrer';
    content.append(source);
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

async function readJson(url, signal, cache = 'default') {
  let response;
  try {
    response = await fetch(url, { signal, cache, credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' });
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
let activeMeasurementKey, updateClientCheck;
const siteClientRecords = new Map();
function siteError(text) {
  activeDomain = null;
  updateClientCheck = null;
  $('site-report').replaceChildren();
  $('client-result').replaceChildren();
  $('site-report').removeAttribute('aria-busy');
  siteContext(text);
}
function showWebsite(report, sample) {
  const model = buildSiteReport(report, sample);
  const items = report.supplementError ? [] : [
    ['https', model.tls.facts, websiteScope(report.domain, report, 'https')],
    ['identity', model.identity.facts, websiteScope(report.domain, report, 'identity')]
  ];
  if (sample) for (const item of items) Object.assign(item[2], {source:'fixture',sample:true});
  const host = $('site-report');
  const measurementKey = JSON.stringify([model.domain, model.ip, report.scannedAt, sample, Boolean(report.imported)]);
  if (activeMeasurementKey !== measurementKey) siteClientRecords.clear();
  activeMeasurementKey = measurementKey;
  for (const [method, record] of model.collection?.clients || []) {
    const saved = siteClientRecords.get(method);
    if (!saved || Date.parse(saved.options.observedAt) < Date.parse(record.options.observedAt)) siteClientRecords.set(method, record);
    items.push(['https', record.facts, record.options]);
  }
  const live = model.live;
  if (live?.protocol) {
    const scope = websiteScope(model.domain, { resolvedIp: live.ip, scannedAt: live.observedAt,
      raw: { probeMethod: live.client + ' GET /' } }, 'https');
    items.push(['https', { kind: 'homepage', stage: 'Finished', trusted: true, protocol: live.protocol.replace('TLS ', 'TLSv'),
      group: live.group, cipher: live.cipher, httpStatus: live.httpStatus }, scope]);
  }
  updateClientCheck = renderSiteReport(host, model, {
    clientRecords: siteClientRecords,
    shareUrl: () => reportUrl(report.domain,undefined,language).href,
    checkOrigin: () => {
      const input = $('site-target');
      input.scrollIntoView({ block: 'center' });
      input.focus({ preventScroll: true });
      input.select();
    },
    retry: sample ? null : () => queryWebsite(report.domain),
    saveRecords: controls => { if (items.length) void saveSiteObservations(controls, items); }
  });
  host.removeAttribute('aria-busy');
  siteContext('');
  writeText($('site-context'), '已生成 ' + report.domain + ' 的网站报告。');
  $('site-context').hidden = false;
  $('site-context').classList.add('sr-status');
}
function queryWebsite(domain) {
  updateClientCheck = null;
  if ($('client-result').dataset.host !== domain) $('client-result').replaceChildren();
  activeDomain = domain;
  cancel('site');
  const host = $('site-report');
  host.replaceChildren();
  $('site-target').value = domain;
  $('site-target').removeAttribute('aria-invalid');
  writeText($('site-submit'), '检查网站');
  $('site-context').classList.remove('sr-status');
  if (domain === sampleDomain) { showWebsite(sampleReport,true); return; }
  host.setAttribute('aria-busy','true');
  siteContext('正在检查 ' + domain + ' 的连接与证书…');
  $('site-context').classList.add('sr-status');
  const loading = element('div', null, 'measurement-loading');
  loading.setAttribute('aria-hidden', 'true');
  loading.append(element('strong', verbatim(domain)), element('p', '正在核对实时 HTTPS 请求和公网探针记录…'));
  host.append(loading);
  return run('site', async signal => {
    const report = await checkWebsite(domain, signal, readJson);
    return () => showWebsite(report, false);
  }, text => siteError(domain + ' · ' + text));
}
function navigateToSite(domain) {
  const url = reportUrl(domain);
  if (url.href === location.href) { queryWebsite(domain); return; }
  activeDomain = null;
  history.pushState(null, '', url);
  window.dispatchEvent(new Event('pqc:navigate'));
}
function syncWebsite(domain, page) {
  if (domain && domain !== activeDomain) queryWebsite(domain);
  if (!domain && (tasks.has('site') || page === 'https' && activeDomain)) {
    cancel('site');
    siteError('');
    if (page === 'https') $('site-target').value = '';
  }
}
window.addEventListener('pqc:page', event => syncWebsite(event.detail.domain, event.detail.page));
syncWebsite(domainInUrl(new URL(location.href)));

function updateSampleLink() {
  $('sample-site').href = reportUrl(sampleDomain).href;
}
updateSampleLink();
window.addEventListener('pqc:language', updateSampleLink);
$('site-record-file').addEventListener('change', async event => {
  const input = event.target, file = input.files[0];
  if (!file) return;
  try {
    if (file.size > 128000) throw new Error('请选择采集器生成的完整网站 JSON 记录。');
    const report = importedSiteReport(await file.text());
    cancel('site');
    activeDomain = report.domain;
    const url = reportUrl(report.domain);
    if (location.href !== url.href) history.pushState(null, '', url);
    window.dispatchEvent(new Event('pqc:navigate'));
    $('site-target').value = report.domain;
    $('client-result').replaceChildren();
    $('client-dialog-error').replaceChildren();
    $('client-dialog').close();
    showWebsite(report, false);
  } catch (error) { message('client-dialog-error', error.message); }
  input.value = '';
});
$('sample-site').addEventListener('click', event => {
  if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  $('site-target').removeAttribute('aria-invalid');
  navigateToSite(sampleDomain);
  $('site-target').focus({ preventScroll: true });
});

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
    const scope = locale => (sample ? translate('演示样例', locale) + ' · ' : '') +
      translate(report.taskScope, locale);
    return () => render('bitcoin-result', report, scope, report.observation);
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
    if (domainInUrl(new URL(location.href))) {
      const home = new URL('./#/https', import.meta.url); home.search = location.search;
      history.pushState(null, '', home);
      window.dispatchEvent(new Event('pqc:navigate'));
      $('site-target').value = value;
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
      const options = collect(input.value,Boolean(input.dataset.sample));
      render(resultId, report, scope, options);
    } catch (error) { message(resultId, error.message); }
  });
}
bindLocal('storage-form', 'storage-json', 'storage-result', inspectStorage, (value,sample) => storageScope(value,{
  sample, bucket:$('bucket-name').value, name:$('object-name').value, time:$('storage-time').value.trim(), unversioned:$('unversioned').checked
}));
bindLocal('public-key-form', 'public-key', 'public-key-result', inspectPublicKey, publicMaterialScope);
for (const button of document.querySelectorAll('[data-storage]')) {
  button.addEventListener('click', () => {
    $('storage-json').dataset.sample = 'true';
    $('storage-json').value = JSON.stringify(storageExamples[button.dataset.storage], null, 2);
    syncOptions();
    $('storage-form').requestSubmit();
  });
}
$('ssh-example').addEventListener('click', () => {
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
$('forced-template').addEventListener('click', () => {
  const { httpStatus, expectedResponse, ...handshake } = clientExample;
  $('client-json').value = JSON.stringify({ ...handshake, method: 'forced', offeredGroups: [handshake.group], testCase: 'hybrid-handshake' }, null, 2);
});
$('client-form').addEventListener('submit',event=>{
  event.preventDefault();
  try {
    const {facts,options}=parseClient($('client-json').value);
    $('client-dialog-error').replaceChildren();
    $('client-dialog').close();
    const host = options.objectParts[0];
    const attached = updateClientCheck?.({ facts, options });
    $('client-result').dataset.host = host;
    $('client-result').replaceChildren(element('h3','本机客户端记录 · ' + host));
    if (updateClientCheck && !attached) $('client-result').append(element('p', '此记录单独展示。核对域名、节点、客户端、用例、时间及演示标记后，可与公网报告关联。'));
    requestAnimationFrame(() => $('client-result').scrollIntoView({block:'center'}));
    void capture($('client-result'),'https',facts,options);
  } catch(e){ message('client-dialog-error',e.message); }
});
$('bitcoin-unused').addEventListener('click',()=>{
  $('declaration-result').replaceChildren();
  void capture($('declaration-result'),'bitcoin',{kind:'unused'},{
    source:'manual',objectParts:['project-payment-method'],conditions:['merchant-declaration'],observedAt:new Date().toISOString()
  });
});

$('tool').addEventListener('submit',()=>{ $('case-preview').hidden = true; });

for (const id of ['bucket-name','object-name']) $(id).addEventListener('input',()=>{ $('unversioned').checked = false; });
