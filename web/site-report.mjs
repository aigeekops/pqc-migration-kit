import { writeText, writeAttribute, optionLabel } from './language-ui.mjs';
import { translate, verbatim, message } from './i18n.mjs';
import { actionLine, copyControl, element as el } from './result-view.mjs';
import { describeTls, describeSiteIdentity, formatTime } from './evidence.mjs';
import { migrationTasks, localCheck } from './migration.mjs';
import { sampleDomain } from './site-route.mjs';
import { websiteEntrances, upgradeSetup, upgradeSources, upgradeStep } from './website-upgrade.mjs';
import catalog from './standards.mjs';
import { defaultRequestVerified, forcedHandshakeVerified, legacyLabels } from './tls-observations.mjs';
import { matchesSiteObservation } from './materials.mjs';
import { renderSiteVerdict } from './site-verdict.mjs';
import { collectedEvidence } from './site-collection.mjs';
import { liveReasons } from './live-https.mjs';

export const sampleReport = {
  domain: sampleDomain,
  resolvedIp: '192.0.2.10',
  scannedAt: '2026-12-06T04:00:00Z',
  raw: {
    tlsVersion: 'TLSv1.3',
    keyExchangeGroup: 'X25519MLKEM768',
    keyExchangeGroupSource: 'server-hello',
    helloRetryRequest: false,
    cipherSuite: 'TLS_AES_256_GCM_SHA384',
    minTlsVersion: 'TLSv1.2',
    acceptsRsaKeyExchange: 'rejected',
    legacyProbes: {
      tls10: { outcome: 'protocol_version' }, tls11: { outcome: 'protocol_version' },
      tls12: { outcome: 'server-hello', version: 'TLSv1.2' }, staticRsa: { outcome: 'no_shared_cipher' }
    },
    probeMethod: 'hybrid',
    certificatesAvailable: true,
    authorized: true
  },
  chain: [
    {
      role: 'leaf',
      subject: sampleDomain,
      issuer: 'Board Shop Demo CA',
      validFrom: '2026-12-01T00:00:00Z',
      validTo: '2027-03-01T00:00:00Z',
      crypto: { publicKeyLabel: 'ECDSA P-256', signatureAlgorithm: 'ECDSA with SHA-384' }
    },
    {
      role: 'intermediate',
      subject: 'Board Shop Demo CA',
      issuer: 'Demo Root',
      validFrom: '2026-01-01T00:00:00Z',
      validTo: '2029-01-01T00:00:00Z',
      crypto: { publicKeyLabel: 'ECDSA P-384', signatureAlgorithm: 'ECDSA with SHA-384' }
    }
  ]
};

const string = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null);
const shortDate = (value) =>
  string(value) && Number.isFinite(Date.parse(value))
    ? new Date(value).toISOString().slice(0, 10)
    : null;
const roles = new Map([
  ['leaf', '网站证书'],
  ['intermediate', '中间证书'],
  ['root', '根或交叉签发证书']
]);
const cdnProviders = new Map([
  ['cloudflare', 'Cloudflare'],
  ['fastly', 'Fastly'],
  ['cloudfront', 'Amazon CloudFront'],
  ['aws-cloudfront', 'Amazon CloudFront'],
  ['akamai', 'Akamai'],
  ['imperva', 'Imperva'],
  ['bunny', 'Bunny CDN'],
  ['cdn77', 'CDN77'],
  ['tencent-edgeone', 'Tencent EdgeOne'], ['edgeone', 'Tencent EdgeOne'],
  ['gcore', 'Gcore']
]);
const cdnHostSuffixes = [
  ['.pages.dev', 'Cloudflare'],
  ['.workers.dev', 'Cloudflare'],
  ['.cloudfront.net', 'Amazon CloudFront']
];
const stepStates = {
  tlsClassical: ['待升级', 'warn'],
  tlsSelected: ['待复测', 'blue'],
  certTrust: ['优先修复', 'error'],
  certTraditional: ['与签发方协调', 'blue'],
  certCheck: ['待复测', 'blue']
};
let selectedEntrance;

function field(label, value, tone = 'neutral', localized = false) {
  return { label, value: string(value), tone: value ? tone : 'missing', localized };
}
function transportSummary(tls) {
  if (tls.guide === 'tlsRetry') return '服务器要求重试，最终密钥组待确认';
  if (tls.guide === 'tlsSelected')
    return tls.state[1] === 'good' ? '服务器已选择混合密钥组' : '服务器已选择 ML-KEM 密钥组';
  if (tls.guide === 'tlsClassical')
    return tls.state[0].includes('草案') ? '入口仍选择早期草案密钥组' : '服务器选择了传统密钥交换';
  if (/fallback/.test(tls.facts.method || '')) return '仅取得回退探测结果';
  if (!tls.facts.group) return '公网主握手的密钥组待核对';
  return tls.facts.stage === 'ServerHello'
    ? '已取得服务端选择，算法待核对'
    : '连接的密钥组证据不足';
}
function certificateSummary(identity) {
  if (identity.guide === 'certTrust') return '网站证书未通过探针的信任校验';
  if (!identity.facts.leaf) return '尚未取得网站证书';
  if (identity.guide === 'certTraditional') return '网站证书使用传统公钥';
  if (identity.state[0] === '后量子证书公钥') return '网站证书含后量子公钥';
  return identity.facts.key ? '已取得网站证书公钥' : '网站证书的公钥算法待确认';
}

export function buildSiteReport(report, sample = false) {
  const raw = report.raw || {};
  const collection = collectedEvidence(report);
  const hostname = string(report.domain)?.toLowerCase() || '';
  const knownProvider = cdnProviders.get(string(report.provider?.id)?.toLowerCase()) ??
    cdnHostSuffixes.find(([suffix]) => hostname.endsWith(suffix))?.[1] ?? null;
  const edgeHint = !knownProvider && /^TencentEdgeOne(?:\/[\d.]+)?$/i.test(string(raw.serverHeader) || '');
  const cdnProvider = knownProvider || (edgeHint ? 'Tencent EdgeOne' : null);
  const tls = describeTls(report),
    identity = describeSiteIdentity(report);
  const chain =
    raw.certificatesAvailable === false || !Array.isArray(report.chain)
      ? []
      : report.chain.filter((cert) => cert && cert.crypto && typeof cert.crypto === 'object');
  const leaf = chain.find((cert) => cert.role === 'leaf');
  const group = tls.facts.stage === 'ServerHello' ? tls.facts.group : null;
  const facts = tls.facts, minimum = facts.minTlsVersion;
  if (cdnProvider) {
    facts.edgeProvider = cdnProvider;
    facts.edgeEvidence = edgeHint ? 'http-server-tencentedgeone' :
      cdnProviders.has(string(report.provider?.id)?.toLowerCase()) ? 'probe-provider' : 'host-suffix';
  }
  const legacyProtocol = facts.tls10 === 'accepted' || facts.tls11 === 'accepted';
  const legacyRsa = facts.rsaStatus === 'accepted';
  const transport = [
    field('协议版本', tls.facts.protocol),
    field('握手消息', tls.facts.stage),
    field('服务端选中的密钥组', group, tls.state[1]),
    field('加密套件', tls.facts.cipher)
  ];
  if (facts.reportedGroup) transport.push(field('探针报告的组名（连接来源待核对）', facts.reportedGroup));
  if (raw.handshakeSignature) transport.push(field('本次握手签名算法', raw.handshakeSignature));
  const compatibility = [field('最低已观察到的版本', minimum, legacyProtocol ? 'warn' : 'neutral')];
  for (const [key, name] of [['tls10', 'TLS 1.0'], ['tls11', 'TLS 1.1'], ['tls12', 'TLS 1.2'], ['tls13', 'TLS 1.3'], ['rsaStatus', 'TLS 1.2 静态 RSA']]) {
    const status = facts[key], warning = ['tls10', 'tls11', 'rsaStatus'].includes(key) && status === 'accepted';
    compatibility.push(field(name, legacyLabels[status], warning ? 'warn' : 'neutral', true));
  }
  if (facts.rsaCipher) compatibility.push(field('实测静态 RSA 套件', facts.rsaCipher));
  const certificates = [
    field('网站证书公钥', identity.facts.key),
    field('证书签发签名', identity.facts.signature),
    field(
      '域名与信任链校验',
      typeof identity.facts.trusted === 'boolean'
        ? identity.facts.trusted
          ? '通过'
          : '未通过'
        : null,
      identity.facts.trusted ? 'good' : 'error', true
    ),
    field('网站证书到期日（UTC）', shortDate(leaf?.validTo))
  ];
  if (identity.facts.certificateGroup) certificates.push(field('证书连接的密钥组', identity.facts.certificateGroup));
  const certTitle = certificateSummary(identity),
    tlsTitle = transportSummary(tls);
  const trustFailed = identity.facts.trusted === false;
  const transportNote =
    tls.guide === 'tlsRetry'
      ? '服务器要求客户端重新提供' +
        (tls.facts.group ? ' ' + tls.facts.group + ' 的' : '') +
        '密钥材料，需补重试后的握手。'
      : tls.guide === 'tlsSelected'
        ? '主连接已返回组名。完整握手和业务结果见上方复测。'
        : tls.guide === 'tlsClassical'
          ? '此次选择仍依赖传统算法。优先核对入口配置及需要兼容的客户端。'
          : /fallback/.test(tls.facts.method || '')
            ? '所示结果来自后续回退请求，原请求的混合组选用情况仍待核对。'
            : facts.reportedGroup ? '接口给出了组名，所属连接待确认。需要同一次握手的选组记录。' :
              '补充同一入口的客户端记录，才能确认所用的密钥交换。';
  const certificateNote = trustFailed
    ? '探针校验失败。先核对域名、有效期与中间证书。'
    : !leaf
      ? '探针未取到网站证书，可用目标客户端补取公开证书链。'
      : identity.guide === 'certTraditional'
        ? '迁移网站身份认证，需要签发机构和目标客户端支持新证书。'
        : '证书签发签名属于证书本身，实际握手签名还需对应客户端记录。';
  const describeStep = (guide, finding) => ({
    ...migrationTasks[guide], guide, finding, state: stepStates[guide] || ['待补证据', 'neutral']
  });
  const tlsFinding = tlsTitle === '服务器选择了传统密钥交换' && group
    ? message('本次握手选中传统密钥组 {0}', verbatim(group))
    : tls.guide === 'tlsSelected' && group
      ? message('本次握手选中 {0}', verbatim(group))
      : tlsTitle;
  const identityFinding = identity.guide === 'certTraditional'
    ? message('网站证书使用传统公钥 {0}', verbatim(identity.facts.key))
    : certTitle;
  const tlsStep = describeStep(tls.guide, tlsFinding);
  const certStep = describeStep(identity.guide, identityFinding);
  const legacySteps = [];
  if (legacyProtocol) {
    legacySteps.push({
      guide: 'tlsLegacy',
      legacyProtocol,
      finding: message('入口仍接受 {0}', minimum === 'TLSv1.1' ? 'TLS 1.1' : 'TLS 1.0'),
      state: ['优先处理', 'error'],
      owner: migrationTasks.tlsClassical.owner,
      goal: '逐项复核 TLS 1.0 和 1.1 的拒绝依据，并验证受支持的版本。'
    });
  }
  if (legacyRsa) {
    legacySteps.push({
      guide: 'tlsLegacy',
      legacyRsa,
      finding: 'TLS 1.2 探测接受了静态 RSA 套件',
      state: ['优先处理', 'warn'],
      owner: migrationTasks.tlsClassical.owner,
      goal: '保留静态 RSA 套件的明确拒绝依据，并验证受支持的套件。'
    });
  }
  const steps = trustFailed ? [certStep, ...legacySteps, tlsStep] : [...legacySteps, tlsStep, certStep];
  return {
    domain: report.domain,
    live: report.live, supplementError: report.supplementError,
    collection, publicSummary: raw.probeContract === 'ismywebsitepostquantum-v1',
    publication: report.publication, stale: report.stale === true, imported: report.imported === true,
    ip: string(report.resolvedIp),
    measured: formatTime(report.scannedAt),
    observedAt: report.scannedAt,
    sample,
    cdnProvider, edgeHint,
    headlineParts: trustFailed ? [certTitle, tlsTitle] : [tlsTitle, certTitle],
    headline: (trustFailed ? [certTitle, tlsTitle] : [tlsTitle, certTitle]).join('，'),
    tls,
    identity,
    transport,
    compatibility,
    certificates,
    transportNote,
    certificateNote,
    error: trustFailed ? string(raw.authorizationError) : null,
    chain: chain.map((cert) => ({
      role: roles.get(cert.role) || '证书',
      subject: string(cert.subject),
      issuer: string(cert.issuer),
      key: string(cert.crypto.publicKeyLabel),
      signature: string(cert.crypto.signatureAlgorithm),
      signatureOid: string(cert.crypto.signatureAlgorithmOid),
      from: shortDate(cert.validFrom),
      to: shortDate(cert.validTo)
    })),
    steps: knownProvider ? [] : steps
  };
}

function evidenceSection(title, note, rows, showCount = true) {
  const box = el('section', null, 'metric');
  const count = rows.filter((row) => row.value !== null).length;
  const heading = el('div', null, 'metric-head');
  heading.append(el('h3', title));
  if (showCount) heading.append(el('span', message('已采集字段 {0} / {1}', count, rows.length), 'metric-count'));
  const dl = el('dl');
  for (const row of rows) {
    const pair = el('div'),
      value = el(
        'dd',
        row.value && !row.localized
          ? verbatim(row.value)
          : row.value || '未取得'
      );
    value.dataset.tone = row.tone;
    pair.append(el('dt', row.label), value);
    dl.append(pair);
  }
  box.append(heading, el('p', note), dl);
  return box;
}

function commandBlock(item, snippet = false) {
  const box = el('div', null, 'upgrade-command'), head = el('div', null, 'command-head');
  const copy = copyControl(snippet ? '复制配置' : '复制命令', () => item.command);
  writeAttribute(copy.querySelector('button'), 'aria-label', message('复制 {0}', item.label));
  head.append(el('strong', item.label), copy);
  const pre = el('pre');
  pre.tabIndex = 0;
  writeAttribute(pre, 'aria-label', item.label);
  pre.append(el('code', verbatim(item.command)));
  box.append(head);
  if (item.version) box.append(el('p', item.version, 'command-version'));
  box.append(pre);
  if (item.note) box.append(el('p', item.note, 'command-note'));
  return box;
}

function retestActions(retry, clientLabel = '导入复测记录', retryLabel = '重新检查本域名') {
  const actions = el('div', null, 'task-actions');
  const client = el('button', clientLabel, 'quiet-action');
  client.type = 'button';
  client.dataset.panel = 'client-dialog';
  client.setAttribute('aria-haspopup', 'dialog');
  actions.append(client);
  if (retry) {
    const retest = el('button', retryLabel, 'quiet-action');
    retest.type = 'button';
    retest.onclick = retry;
    actions.append(retest);
  }
  return actions;
}

function renderOriginCheck(model, saveHost, checkOrigin, retry, confirmManaged) {
  const section = el('section', null, 'next-steps origin-check');
  const actions = retestActions(retry, '导入源站复测记录', '重新检查公网入口');
  const check = el('button', '检查源站测试域名', 'quiet-action');
  check.type = 'button';
  check.onclick = checkOrigin;
  actions.prepend(check);
  section.append(
    el('h3', model.cdnProvider ? '单独检查自管源站' : '确认公网入口的维护方'),
    el('p', model.edgeHint ? 'HTTP Server 标头为 TencentEdgeOne，提示此入口可能由腾讯云边缘节点终止 TLS。源站软件仍待确认。' :
      model.cdnProvider ? '上方是公网 CDN 的 TLS 和证书结果。项目有自管源站时，可单独复测。' :
      '公网观测未确定 TLS 由谁终止。确认自己维护这个入口后，可查看对应的配置步骤。'),
    actionLine('公网源站', '使用能直连源站的测试域名检查。'),
    actionLine('内网源站', '在可访问源站的环境采集客户端记录，再导入工具。'),
    actionLine('验收', '核对源站的 TLS 版本、最终密钥组、证书校验和业务响应。'),
    actions,
    saveHost
  );
  if (confirmManaged) {
    const confirm = el('button', '确认此入口由我自管', 'quiet-action');
    confirm.type = 'button';
    confirm.onclick = confirmManaged;
    actions.append(confirm);
  }
  return section;
}

function renderConnectionChecks(model, records) {
  const section = el('section', null, 'metric connection-checks');
  section.append(el('h3', '混合密钥组验证'));
  const dl = el('dl'), slots = {};
  const line = (label, value) => {
    const pair = el('div'), result = el('dd', value);
    pair.append(el('dt', label), result);
    dl.append(pair);
    return result;
  };
  const facts = model.tls.facts;
  const observed = facts.stage === 'HelloRetryRequest' ? model.transportNote :
    facts.group ? message('{0} · {1}', verbatim(facts.group), /fallback/.test(facts.method || '') ? '回退探测' : '主连接 ServerHello') :
    facts.reportedGroup ? message(model.live ? '接口报告 {0}，未注明所属连接' : '待核对（接口报告 {0}，未标明连接来源）',
      verbatim(facts.reportedGroup)) : model.live ? '未返回选组记录' : '待补主连接选组证据';
  line(model.live ? '补充探针记录的选组' : '公网探针本次选组', observed);
  slots.forced = line('只提供目标混合组的完整握手', model.live ?
    '默认请求允许客户端提供多种组，当前没有单独限定混合组的完成记录。' : '待导入限定组握手记录');
  slots.default = line(model.live ? '其他客户端请求记录' : '默认客户端的实际请求', model.live ? '没有另外导入的客户端请求。' : '待导入默认客户端请求记录');
  const update = measurement => {
    if (!matchesSiteObservation(model, measurement)) return false;
    const { facts: f, options } = measurement, previous = records.get(f.method);
    if (previous && Date.parse(previous.options.observedAt) > Date.parse(options.observedAt)) return false;
    records.set(f.method, measurement);
    const verified = f.method === 'forced' ? forcedHandshakeVerified(f) : defaultRequestVerified(f);
    const result = verified ? (f.method === 'forced' ? '完整握手已核对' : measurement.collector ? 'HTTPS 请求已核对' : '业务请求已核对') :
      f.trusted === false || (f.method === 'default' && (f.success === false || f.httpStatus >= 400)) ? '复测未通过' : '复测证据不足';
    const slot = slots[f.method];
    slot.dataset.tone = verified ? 'good' : 'warn';
    const evidence = [f.protocol, f.group, f.httpStatus && 'HTTP ' + f.httpStatus].filter(Boolean).join(' / ');
    const outcome = measurement.probeOutcome && measurement.probeOutcome !== 'server-hello' ? legacyLabels[measurement.probeOutcome] : null;
    writeText(slot, message('{0} · {1} · {2} · {3}', outcome || result, verbatim(evidence || '—'), verbatim(options.context.client), formatTime(options.observedAt)));
    return true;
  };
  section.append(dl, el('p', model.live ? '本节显示补充采集或导入的记录。各条记录保留自己的节点和时间。' : model.collection ? message('默认客户端用自身的 TLS 设置发起 {0}。可另导入浏览器或业务 SDK 的实测。',
    verbatim(model.collection.clients.get('default')?.options.context.testCase || 'HTTPS')) :
    '后两项使用同域名、同节点的本机记录。每项显示自己的采集时间。', 'report-hint'));
  const importButton = el('button', '导入本机复测记录', 'quiet-action');
  importButton.type = 'button';
  importButton.dataset.panel = 'client-dialog';
  section.append(importButton);
  for (const record of records.values()) update(record);
  return { section, update };
}

function siteRetestCommands(model) {
  const domain = model.sample ? 'staging.example.org' : model.domain;
  const ip = model.sample ? null : model.ip;
  const target = Object.keys(catalog.hybridGroups).find(name => name.toLowerCase() === model.tls.checkGroup?.toLowerCase()) || 'X25519MLKEM768';
  return [localCheck({ ...model.tls, checkGroup: target }, domain, ip), localCheck(model.identity, domain, ip)]
    .map((check, index) => check && {
      ...check, label: index ? '证书链与域名校验' : '限定目标混合组的握手复测',
      note: index ? '确认输出 Verify return code: 0 (ok)，再用目标客户端复测。' :
        '核对 TLS 协议和协商组，再用默认配置的浏览器或 SDK 验证业务。'
    }).filter(Boolean);
}

function renderUpgrade(model, saveHost, retry, checks) {
  const section = el('section', null, 'next-steps'), head = el('div', null, 'section-head');
  const choice = el('select'), label = el('label', null, 'upgrade-entry'), field = el('span', null, 'select-field');
  const content = el('div');
  for (const [value, name] of websiteEntrances) choice.add(optionLabel(name, value));
  if (selectedEntrance?.domain === model.domain && selectedEntrance.ip === model.ip) choice.value = selectedEntrance.value;
  field.append(choice);
  label.append(el('strong', '自管 HTTPS 入口'), field);

  const requiresChanges = model.steps.some((step) =>
    ['tlsClassical', 'tlsLegacy', 'certTrust', 'certTraditional'].includes(step.guide));
  const planForEntrance = () => model.steps.map((step) => ({
    ...step, ...upgradeStep(step, choice.value), sources: upgradeSources(step, choice.value)
  }));
  const retestDomain = model.sample ? 'staging.example.org' : model.domain;
  const sampleNote = model.sample && message('示例命令使用 {0}。打开你的测试域名报告即可生成对应命令。', retestDomain);
  const boundaryNote = '公网报告测的是访客连接的入口。经过 CDN 时，请单独核对自管源站。';
  const terminalNote = '本机只有 LibreSSL 时，先安装 OpenSSL 3.5+。Mac 可用 Homebrew 安装 openssl@3。';
  head.append(el('h3', '怎么升级'), copyControl('复制升级清单', () => {
    const { prepare, apply, versionCheck, syntaxCheck } = upgradeSetup(choice.value);
    const commandText = (item) => item && [translate(item.label), item.version && translate(item.version),
      item.command, item.note && translate(item.note)].filter(Boolean).join('\n');
    return [
      [model.domain, model.sample && translate('演示样例'), choice.selectedOptions[0].textContent, 'v' + catalog.version].filter(Boolean).join(' · '),
      translate(boundaryNote),
      requiresChanges && translate(prepare),
      commandText(versionCheck),
      ...planForEntrance().map((step, index) => [
        (index + 1) + '. ' + translate(step.title),
        translate('发现') + '  ' + translate(step.finding),
        translate('操作位置') + '  ' + translate(step.location),
        step.requirement && translate('版本与条件') + '  ' + translate(step.requirement),
        ...step.actions.map((action, i) => '   ' + (i + 1) + '. ' + translate(action)),
        commandText(step.snippet),
        translate('验收') + '  ' + translate(step.goal),
        step.verify && translate(step.verify),
        ...step.sources.map(([title, url]) => translate(title) + ' ' + url)
      ].filter(Boolean).join('\n')),
      requiresChanges && translate(apply),
      requiresChanges && commandText(syntaxCheck),
      sampleNote && translate(sampleNote),
      checks.length > 0 && translate(terminalNote),
      ...checks.map(commandText)
    ].filter(Boolean).join('\n\n');
  }));

  const draw = () => {
    const { prepare, apply, versionCheck, syntaxCheck } = upgradeSetup(choice.value);
    const list = el('ol', null, 'migration-steps');
    for (const step of planForEntrance()) {
      const li = el('li'), title = el('div', null, 'migration-step-title'), state = el('span', step.state[0], 'state');
      const body = el('div', null, 'upgrade-step-body'), directions = el('div');
      state.dataset.tone = step.state[1];
      title.append(el('h4', step.title), state);
      directions.append(actionLine('发现', step.finding), actionLine('操作位置', step.location));
      if (step.requirement) directions.append(actionLine('版本与条件', step.requirement));
      if (step.actions.length === 1) directions.append(actionLine('具体操作', step.actions[0]));
      else {
        const actions = el('ol', null, 'upgrade-actions');
        for (const action of step.actions) actions.append(el('li', action));
        directions.append(actions);
      }
      directions.append(actionLine('验收', step.goal));
      body.append(directions);
      if (step.snippet) body.append(commandBlock(step.snippet, true));
      li.append(title, body);
      if (step.sources.length) {
        const sources = el('div', null, 'stack-links');
        for (const [text, url] of step.sources) {
          const link = el('a', text);
          link.href = url;
          link.target = '_blank';
          link.rel = 'noreferrer';
          sources.append(link);
        }
        li.append(sources);
      }
      list.append(li);
    }
    const before = el('div', null, 'upgrade-prep');
    const setup = el('div');
    if (requiresChanges) setup.append(actionLine('改之前', prepare));
    if (versionCheck) {
      setup.append(el('p', '入口软件版本需在测试服务器确认。', 'report-hint'));
    }
    if (setup.childElementCount) before.append(setup);
    if (versionCheck) before.append(commandBlock(versionCheck));
    const after = el('div', null, 'upgrade-verify');
    after.append(el('h4', requiresChanges ? '应用到测试入口并复测' : '复测与验收'));
    if (requiresChanges) after.append(el('p', apply));
    if (requiresChanges && syntaxCheck) after.append(commandBlock(syntaxCheck));
    if (sampleNote) after.append(el('p', sampleNote));
    if (checks.length) after.append(el('p', terminalNote, 'report-hint'));
    const commands = el('div', null, 'upgrade-retests');
    commands.append(...checks.map(check => commandBlock(check)));
    after.append(commands, el('p', '受支持的客户端跑通业务后再上线。', 'report-hint'));
    after.append(retestActions(retry));
    content.replaceChildren(before, list, after);
  };
  choice.addEventListener('change', () => {
    selectedEntrance = { domain: model.domain, ip: model.ip, value: choice.value };
    draw();
  });
  draw();
  section.append(head, label, el('p', boundaryNote, 'upgrade-scope'), content, saveHost);
  return section;
}

function liveSection(model) {
  const live = model.live;
  const section = el('section', null, 'live-https');
  section.append(el('h3', '本次默认 HTTPS 请求'));
  const noRequest = ['not_enrolled', 'not_configured'].includes(live.error);
  const missing = noRequest ? '未实测' : '未取得';
  const fields = el('dl');
  for (const [label, value] of [['协商协议', live.protocol], ['协商密钥组', live.group],
    ['HTTP 状态', live.httpStatus && 'HTTP ' + live.httpStatus]]) {
    const cell = el('div');
    cell.append(el('dt', label), el('dd', value ? verbatim(value) : missing));
    fields.append(cell);
  }
  section.append(fields);
  if (live.observedAt) {
    const details = [live.client, 'GET /', live.ip, live.httpVersion].filter(Boolean).join(' · ');
    section.append(el('p', message('{0} · {1}', verbatim(details), formatTime(live.observedAt)), 'live-meta'));
  }
  for (const code of [live.error, live.tlsReason, live.httpReason].filter(Boolean)) {
    section.append(el('p', liveReasons[code], 'live-explanation'));
  }
  if (live.error && model.publicSummary && model.tls.facts.reportedGroup) {
    section.append(el('p', message('公开探针在 {0} 报告 {1}，未标明组名所属连接，也未提供对应 HTTP 状态。',
      model.measured, verbatim(model.tls.facts.reportedGroup)), 'live-meta'));
  }
  if (live.httpStatus >= 300 && live.httpStatus < 400) section.append(el('p', '首页返回重定向，显示首个响应。', 'live-explanation'));
  if (live.httpStatus === 404) section.append(el('p', 'TLS 握手已完成。服务器在根路径 / 没有找到网页。', 'live-explanation'));
  return section;
}

export function renderSiteReport(host, model, { shareUrl, saveRecords, checkOrigin, retry, clientRecords = new Map() }) {
  const header = el('header', null, 'report-head');
  const verdict = el('section', null, 'site-verdict');
  const meta = el('div', null, 'report-meta');
  meta.append(
    el('span', model.sample ? '演示数据' : model.imported ? '导入的实测记录' : model.live ? '网站检查' : model.collection ? '站点逐项实测' : '公网探针', 'source-badge'),
    el('strong', model.domain)
  );
  if (model.cdnProvider) meta.append(el('span', message(model.edgeHint ? '疑似 CDN 入口 · {0}' : 'CDN 入口 · {0}', model.cdnProvider), 'source-badge'));
  const detail = (locale) =>
    [
      model.ip,
      'TCP 443',
      translate(message('采集时间 {0}', model.measured), locale),
      translate(message('规则 v{0}', catalog.version), locale)
    ]
      .filter(Boolean)
      .join('  ·  ');
  header.append(meta);
  const liveBlock = model.live && liveSection(model);
  if (liveBlock) header.append(liveBlock);
  header.append(verdict);
  if (model.supplementError) header.append(el('p', message('公网补充记录不可用。{0}', model.supplementError), 'report-hint'));
  else header.append(el('p', model.live ? message('补充探针记录 · {0}', detail) : detail, 'network-meta'));
  if (model.collection) {
    const scope = el('p', message('已记录 {0} / {1} 项探测，每项均针对上述节点。', model.collection.count, model.collection.total), 'report-hint');
    if (model.publication) {
      const link = el('a', '查看逐项原始记录');
      link.href = model.publication;
      link.target = '_blank';
      link.rel = 'noreferrer';
      scope.append(' ', link);
    }
    header.append(scope);
  }
  if (model.stale) header.append(el('p', '当前探针无法返回新报告。页面显示上次保存的采集时间和结果。', 'report-hint'));
  const toolbar = el('div', null, 'report-tools');
  const share = el('button', model.sample ? '复制示例链接' : model.live ? '复制检查链接' : '复制最新报告链接', 'quiet-action'),
    print = el('button', '打印 / 存为 PDF', 'quiet-action');
  const feedback = el('span', '', 'feedback');
  feedback.setAttribute('role', 'status');
  const fallback = el('input');
  fallback.type = 'url';
  fallback.readOnly = true;
  fallback.hidden = true;
  writeAttribute(fallback, 'aria-label', '报告链接');
  share.onclick = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl());
      writeText(feedback, '链接已复制');
    } catch {
      fallback.hidden = false;
      fallback.value = shareUrl();
      fallback.focus();
      fallback.select();
      writeText(feedback, '已选中链接，可手动复制');
    }
  };
  print.onclick = () => window.print();
  toolbar.append(share, print, feedback, fallback);
  share.hidden = model.imported;
  header.append(
    toolbar,
    el(
      'p',
      model.imported ? '这份导入记录只在当前页面显示。可打印或保存到项目报告。' : model.sample
        ? '这份示例使用固定数据，可随链接反复查看。'
        : model.live ? '打开链接会重新检查该域名。可打印或保存本次结果。' : '链接显示最近一次采集。可将本次结果存为 PDF，或保存到项目报告比较前后变化。',
      'report-hint'
    )
  );
  const columns = el('div', null, 'metric-grid');
  columns.append(
    evidenceSection('连接加密', model.transportNote, model.transport),
    evidenceSection('网站身份', model.certificateNote, model.certificates)
  );
  if (model.error) columns.lastChild.append(el('p', verbatim(model.error), 'trust-error'));
  const chain = el('section', null, 'chain-block');
  chain.append(el('h3', '证书链'));
  if (model.chain.length) {
    const frame = el('div', null, 'table-frame');
    frame.tabIndex = 0;
    frame.setAttribute('role', 'region');
    writeAttribute(frame, 'aria-label', '证书链明细');
    const table = el('table'),
      thead = el('thead'),
      tr = el('tr'),
      tbody = el('tbody');
    const labels = ['角色', '证书主体', '公钥', '签发签名', '有效期（UTC）'];
    for (const label of labels) {
      const th = el('th', label);
      th.scope = 'col';
      tr.append(th);
    }
    thead.append(tr);
    for (const row of model.chain) {
      const tr = el('tr');
      const validity =
        row.from || row.to ? (row.from || '未知') + ' 至 ' + (row.to || '未知') : null;
      const cells = [
        [row.role],
        [
          row.subject && verbatim(row.subject),
          row.issuer && message('签发者 {0}', verbatim(row.issuer))
        ],
        [row.key && verbatim(row.key)],
        [row.signature && verbatim(row.signature), row.signatureOid && 'OID ' + row.signatureOid],
        [validity]
      ];
      cells.forEach(([value, detail], i) => {
        const td = el('td'),
          caption = el('span', labels[i], 'chain-label'),
          contents = el('span', value || '未取得');
        caption.setAttribute('aria-hidden', 'true');
        if (detail) contents.append(el('small', detail, 'chain-detail'));
        td.append(caption, contents);
        tr.append(td);
      });
      tbody.append(tr);
    }
    table.append(thead, tbody);
    frame.append(table);
    chain.append(frame);
  } else chain.append(el('p', '本次未取得证书链。'));
  chain.append(el('p', '证书探针向同一 IP 另建连接，信任校验使用探针的信任库。', 'report-hint'));
  const saveHost = el('div', null, 'save-observations');
  const end = el('div', null, 'report-end');
  const standards = el('a', '采用标准', 'quiet-action');
  standards.href = '#/standards/https';
  end.append(standards);
  const commands = siteRetestCommands(model);
  const checks = renderConnectionChecks(model, clientRecords);
  const compatibility = evidenceSection('协议版本与停用项', 'TLS 1.0 和 1.1 应停用。探测这两项是为了发现仍接受旧协议的入口。TLS 1.3 单独记录本次协商结果。', model.compatibility, false);
  if (model.publicSummary) {
    compatibility.append(el('p', '公网接口尝试了各版本，只公开最低版本和静态 RSA 汇总。站点维护者可以导入逐项记录。', 'report-hint'));
    const importRecord = el('button', '导入站方逐项记录', 'quiet-action');
    importRecord.type = 'button';
    importRecord.dataset.panel = 'client-dialog';
    compatibility.append(importRecord);
  }
  const verification = el('div', null, 'metric-grid');
  verification.append(checks.section);
  if (!model.sample && commands[0]) {
    const retest = el('details', null, 'connection-retest');
    retest.open = true;
    retest.append(el('summary', '本机限定组复测命令'), commandBlock(commands[0]));
    verification.append(retest);
  }
  verification.append(compatibility);
  let setup;
  const managed = () => renderUpgrade(model, saveHost, retry, commands);
  const confirm = () => {
    selectedEntrance = { domain: model.domain, ip: model.ip, value: 'nginx' };
    setup.replaceWith(managed());
  };
  const confirmed = selectedEntrance?.domain === model.domain && selectedEntrance.ip === model.ip;
  if (model.sample || (confirmed && model.steps.length)) setup = managed();
  else setup = renderOriginCheck(model, saveHost, checkOrigin, retry, model.steps.length ? confirm : null);
  const show = section => {
    section.tabIndex = -1;
    section.focus({ preventScroll: true });
    section.scrollIntoView({ block: 'start' });
  };
  const follow = {
    live: ['查看本次 HTTPS 请求', () => show(liveBlock)],
    identity: ['查看证书证据', () => show(columns.lastChild)],
    compatibility: ['查看旧协议与套件', () => show(compatibility)],
    connection: ['查看混合密钥组验证', () => show(checks.section)],
    forced: ['查看本机复测命令', () => {
      const detail = verification.querySelector('.connection-retest');
      if (detail) detail.open = true;
      show(detail || host.querySelector('.upgrade-retests .upgrade-command') || checks.section);
    }],
    default: ['导入本机复测记录', () => checks.section.querySelector('button[data-panel]').click()]
  };
  const updateVerdict = () => renderSiteVerdict(verdict, model, clientRecords, follow);
  updateVerdict();
  if (model.supplementError) {
    if (retry) {
      const again = el('button', '重新检查公网入口', 'quiet-action');
      again.onclick = retry;
      toolbar.append(again);
    }
    host.replaceChildren(header, saveHost, end);
  } else host.replaceChildren(header, verification, columns, setup, chain, end);
  saveRecords(saveHost);
  return measurement => {
    if (!checks.update(measurement)) return false;
    updateVerdict();
    return true;
  };
}
