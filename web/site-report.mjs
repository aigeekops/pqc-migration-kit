import { writeText, writeAttribute, optionLabel } from './language-ui.mjs';
import { translate, verbatim, message } from './i18n.mjs';
import { actionLine, copyControl, element as el } from './result-view.mjs';
import { describeTls, describeSiteIdentity, formatTime } from './evidence.mjs';
import { migrationTasks, localCheck } from './migration.mjs';
import { sampleDomain } from './site-route.mjs';
import { websiteEntrances, upgradeSetup, upgradeSources, upgradeStep } from './website-upgrade.mjs';
import catalog from './standards.mjs';

export const sampleReport = {
  domain: sampleDomain,
  resolvedIp: '192.0.2.10',
  scannedAt: '2026-12-06T04:00:00Z',
  raw: {
    tlsVersion: 'TLSv1.3',
    keyExchangeGroup: 'X25519MLKEM768',
    helloRetryRequest: false,
    cipherSuite: 'TLS_AES_256_GCM_SHA384',
    minTlsVersion: 'TLSv1.2',
    acceptsRsaKeyExchange: 'rejected',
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

function field(label, value, tone = 'neutral') {
  return { label, value: string(value), tone: value ? tone : 'missing' };
}
function transportSummary(tls) {
  if (tls.guide === 'tlsRetry') return '服务器要求重试，最终密钥组待确认';
  if (tls.guide === 'tlsSelected')
    return tls.state[1] === 'good' ? '服务器已选择混合密钥组' : '服务器已选择 ML-KEM 密钥组';
  if (tls.guide === 'tlsClassical')
    return tls.state[0].includes('草案') ? '入口仍选择早期草案密钥组' : '服务器选择了传统密钥交换';
  if (/fallback/.test(tls.facts.method || '')) return '仅取得回退探测结果';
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
  const hostname = string(report.domain)?.toLowerCase() || '';
  const cdnProvider = cdnProviders.get(string(report.provider?.id)?.toLowerCase()) ??
    cdnHostSuffixes.find(([suffix]) => hostname.endsWith(suffix))?.[1] ?? null;
  const tls = describeTls(report),
    identity = describeSiteIdentity(report);
  const chain =
    raw.certificatesAvailable === false || !Array.isArray(report.chain)
      ? []
      : report.chain.filter((cert) => cert && cert.crypto && typeof cert.crypto === 'object');
  const leaf = chain.find((cert) => cert.role === 'leaf');
  const group = tls.facts.stage === 'ServerHello' ? tls.facts.group : null;
  const minimum = /^TLSv1(?:\.[0-3])?$/.test(raw.minTlsVersion) ? raw.minTlsVersion : null;
  const legacyProtocol = /^TLSv1(?:\.[01])?$/.test(minimum);
  const legacyRsa = raw.acceptsRsaKeyExchange === 'accepted';
  const rsa = { accepted: '探测套件被接受', rejected: '探测套件被拒绝' };
  const transport = [
    field('协议版本', tls.facts.protocol),
    field('握手消息', tls.facts.stage),
    field('服务端选中的密钥组', group, tls.state[1]),
    field('加密套件', tls.facts.cipher),
    field('探测到的最低版本', minimum, legacyProtocol ? 'warn' : 'neutral'),
    field(
      'TLS 1.2 静态 RSA',
      Object.hasOwn(rsa, raw.acceptsRsaKeyExchange) ? rsa[raw.acceptsRsaKeyExchange] : null,
      legacyRsa ? 'warn' : 'neutral'
    )
  ];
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
      identity.facts.trusted ? 'good' : 'error'
    ),
    field('网站证书到期日（UTC）', shortDate(leaf?.validTo))
  ];
  const certTitle = certificateSummary(identity),
    tlsTitle = transportSummary(tls);
  const trustFailed = identity.facts.trusted === false;
  const transportNote =
    tls.guide === 'tlsRetry'
      ? '服务器要求客户端重新提供' +
        (tls.facts.group ? ' ' + tls.facts.group + ' 的' : '') +
        '密钥材料，需补重试后的握手。'
      : tls.guide === 'tlsSelected'
        ? '支持该组的客户端可用后量子算法保护会话密钥。'
        : tls.guide === 'tlsClassical'
          ? '此次选择仍依赖传统算法。优先核对入口配置及需要兼容的客户端。'
          : /fallback/.test(tls.facts.method || '')
            ? '所示结果来自后续回退请求，原请求的混合组选用情况仍待核对。'
            : '补充同一入口的客户端记录，才能确认所用的密钥交换。';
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
      goal: '最低实测版本为 TLS 1.2 或更高。'
    });
  }
  if (legacyRsa) {
    legacySteps.push({
      guide: 'tlsLegacy',
      legacyRsa,
      finding: 'TLS 1.2 探测接受了静态 RSA 套件',
      state: ['优先处理', 'warn'],
      owner: migrationTasks.tlsClassical.owner,
      goal: '复测显示静态 RSA 探测套件被拒绝。'
    });
  }
  const steps = trustFailed ? [certStep, ...legacySteps, tlsStep] : [...legacySteps, tlsStep, certStep];
  return {
    domain: report.domain,
    ip: string(report.resolvedIp),
    measured: formatTime(report.scannedAt),
    sample,
    cdnProvider,
    headlineParts: trustFailed ? [certTitle, tlsTitle] : [tlsTitle, certTitle],
    headline: (trustFailed ? [certTitle, tlsTitle] : [tlsTitle, certTitle]).join('，'),
    tls,
    identity,
    transport,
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
    steps: cdnProvider ? [] : steps
  };
}

function evidenceSection(title, note, rows) {
  const box = el('section', null, 'metric');
  const count = rows.filter((row) => row.value !== null).length;
  const heading = el('div', null, 'metric-head');
  heading.append(
    el('h3', title),
    el('span', message('已采集字段 {0} / {1}', count, rows.length), 'metric-count')
  );
  const dl = el('dl');
  for (const row of rows) {
    const pair = el('div'),
      value = el(
        'dd',
        row.value && !['域名与信任链校验', 'TLS 1.2 静态 RSA'].includes(row.label)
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

function renderOriginCheck(saveHost, checkOrigin, retry) {
  const section = el('section', null, 'next-steps origin-check');
  const actions = retestActions(retry, '导入源站复测记录', '重新检查公网入口');
  const check = el('button', '检查源站测试域名', 'quiet-action');
  check.type = 'button';
  check.onclick = checkOrigin;
  actions.prepend(check);
  section.append(
    el('h3', '单独检查自管源站'),
    el('p', '上方是公网 CDN 的 TLS 和证书结果。项目有自管源站时，可单独复测。'),
    actionLine('公网源站', '使用能直连源站的测试域名检查。'),
    actionLine('内网源站', '在可访问源站的环境采集客户端记录，再导入工具。'),
    actionLine('验收', '核对源站的 TLS 版本、最终密钥组、证书校验和业务响应。'),
    actions,
    saveHost
  );
  return section;
}

function renderUpgrade(model, saveHost, retry) {
  const section = el('section', null, 'next-steps'), head = el('div', null, 'section-head');
  const choice = el('select'), label = el('label', null, 'upgrade-entry'), field = el('span', null, 'select-field');
  const content = el('div');
  for (const [value, name] of websiteEntrances) choice.add(optionLabel(name, value));
  if (selectedEntrance && selectedEntrance.domain === model.domain) choice.value = selectedEntrance.value;
  field.append(choice);
  label.append(el('strong', '自管 HTTPS 入口'), field);

  const requiresChanges = model.steps.some((step) =>
    ['tlsClassical', 'tlsLegacy', 'certTrust', 'certTraditional'].includes(step.guide));
  const planForEntrance = () => model.steps.map((step) => ({
    ...step, ...upgradeStep(step, choice.value), sources: upgradeSources(step, choice.value)
  }));
  const retestDomain = model.sample ? 'staging.example.org' : model.domain;
  const checks = [model.tls, model.identity].map((observation, index) => {
    const check = localCheck(observation, retestDomain);
    return check && {
      ...check, label: index ? '证书链与域名校验' : 'TLS 握手复测',
      note: index ? '确认输出 Verify return code: 0 (ok)，再用目标客户端复测。' :
        '核对 TLS 协议和协商组，再用默认配置的浏览器或 SDK 验证业务。'
    };
  }).filter(Boolean);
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
    selectedEntrance = { domain: model.domain, value: choice.value };
    draw();
  });
  draw();
  section.append(head, label, el('p', boundaryNote, 'upgrade-scope'), content, saveHost);
  return section;
}

export function renderSiteReport(host, model, { shareUrl, saveRecords, checkOrigin, retry }) {
  const header = el('header', null, 'report-head');
  const meta = el('div', null, 'report-meta');
  meta.append(
    el('span', model.sample ? '演示数据' : '公网探针', 'source-badge'),
    el('strong', model.domain)
  );
  if (model.cdnProvider) meta.append(el('span', message('CDN 入口 · {0}', model.cdnProvider), 'source-badge'));
  const detail = (locale) =>
    [
      model.ip,
      'TCP 443',
      translate(message('采集时间 {0}', model.measured), locale),
      translate(message('规则 v{0}', catalog.version), locale)
    ]
      .filter(Boolean)
      .join('  ·  ');
  header.append(
    meta,
    el('h2', (locale) =>
      model.headlineParts.map((x) => translate(x, locale)).join(locale === 'en' ? '. ' : '，')
    ),
    el('p', detail, 'network-meta')
  );
  const toolbar = el('div', null, 'report-tools');
  const share = el('button', model.sample ? '复制示例链接' : '复制最新报告链接', 'quiet-action'),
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
  header.append(
    toolbar,
    el(
      'p',
      model.sample
        ? '这份示例使用固定数据，可随链接反复查看。'
        : '链接显示最近一次采集。可将本次结果存为 PDF，或保存到项目报告比较前后变化。',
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
  if (model.cdnProvider) {
    host.replaceChildren(header, columns, renderOriginCheck(saveHost, checkOrigin, retry), chain, end);
  } else {
    host.replaceChildren(header, renderUpgrade(model, saveHost, retry), columns, chain, end);
  }
  saveRecords(saveHost);
}
