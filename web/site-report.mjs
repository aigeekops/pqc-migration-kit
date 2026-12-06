import { writeText, writeAttribute } from './language-ui.mjs';
import { translate, verbatim, message } from './i18n.mjs';
import { detailPanel } from './detail-panel.mjs';
import { describeTls, describeSiteIdentity, formatTime } from './evidence.mjs';
import { migrationTasks, localCheck } from './migration.mjs';
import { sampleDomain } from './site-route.mjs';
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
  const tls = describeTls(report),
    identity = describeSiteIdentity(report);
  const chain =
    raw.certificatesAvailable === false || !Array.isArray(report.chain)
      ? []
      : report.chain.filter((cert) => cert && cert.crypto && typeof cert.crypto === 'object');
  const leaf = chain.find((cert) => cert.role === 'leaf');
  const group = tls.facts.stage === 'ServerHello' ? tls.facts.group : null;
  const minimum = /^TLSv1(?:\.[0-3])?$/.test(raw.minTlsVersion) ? raw.minTlsVersion : null;
  const rsa = { accepted: '探测套件被接受', rejected: '探测套件被拒绝' };
  const transport = [
    field('协议版本', tls.facts.protocol),
    field('握手消息', tls.facts.stage),
    field('服务端选中的密钥组', group, tls.state[1]),
    field('加密套件', tls.facts.cipher),
    field('探测到的最低版本', minimum, minimum && !/1\.[23]$/.test(minimum) ? 'warn' : 'neutral'),
    field(
      'TLS 1.2 静态 RSA',
      Object.hasOwn(rsa, raw.acceptsRsaKeyExchange) ? rsa[raw.acceptsRsaKeyExchange] : null,
      raw.acceptsRsaKeyExchange === 'accepted' ? 'warn' : 'neutral'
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
        ? '支持该组的客户端可用后量子算法保护会话密钥。还需用项目客户端确认完整握手和业务响应。'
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
        ? '证书负责证明网站身份。升级这部分需要签发方与客户端共同支持。'
        : '证书签发签名属于证书本身，实际握手签名还需对应客户端记录。';
  const guides = trustFailed ? [identity.guide, tls.guide] : [tls.guide, identity.guide];
  const steps = guides.map((guide) => ({ ...migrationTasks[guide], guide }));
  if ((minimum && !/1\.[23]$/.test(minimum)) || raw.acceptsRsaKeyExchange === 'accepted') {
    steps.splice(trustFailed ? 1 : 0, 0, {
      title: '检查入口仍接受的旧版配置',
      owner: '公网 TLS 入口',
      first:
        '清点仍需兼容的客户端，在测试入口收紧旧协议或静态 RSA 套件，再验证各客户端能否完成请求。',
      verify: '保留旧参数复测结果及业务兼容性记录。'
    });
  }
  return {
    domain: report.domain,
    ip: string(report.resolvedIp),
    measured: formatTime(report.scannedAt),
    sample,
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
    steps
  };
}

function el(tag, value, cls) {
  const item = document.createElement(tag);
  if (value != null) writeText(item, value);
  if (cls) item.className = cls;
  return item;
}
function evidenceSection(title, note, rows) {
  const box = el('section', null, 'metric');
  const count = rows.filter((row) => row.value !== null).length;
  const heading = el('div', null, 'metric-head');
  heading.append(
    el('h3', title),
    el('span', '已取得 ' + count + ' / ' + rows.length + ' 项', 'metric-count')
  );
  const progress = el('progress');
  progress.value = count;
  progress.max = rows.length;
  writeAttribute(progress, 'aria-label', title + '已取得字段');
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
  box.append(heading, progress, el('p', note), dl);
  return box;
}

export function renderSiteReport(host, model, { shareUrl, saveRecords, retry }) {
  const header = el('header', null, 'report-head');
  const meta = el('div', null, 'report-meta');
  meta.append(
    el('span', model.sample ? '演示数据' : '公网探针', 'source-badge'),
    el('strong', model.domain)
  );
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
    el('h1', (locale) =>
      model.headlineParts.map((x) => translate(x, locale)).join(locale === 'en' ? '. ' : '，')
    ),
    el('p', detail, 'network-meta')
  );
  const toolbar = el('div', null, 'report-tools');
  const share = el('button', '复制报告链接', 'example'),
    print = el('button', '打印 / 存为 PDF', 'text-action');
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
        : '分享链接会查询该域名的最新可用结果。保存为 PDF 可保留本次观测。',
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
  const tasks = el('section', null, 'next-steps'),
    list = el('ol');
  tasks.append(el('h3', '接下来怎么做'));
  for (const step of model.steps) {
    const li = el('li');
    li.append(el('h4', step.title), el('p', step.first));
    const details = el('div', null, 'step-acceptance');
    details.append(
      el(
        'p',
        (locale) =>
          translate(step.owner, locale) +
          (locale === 'en' ? '. ' : '。') +
          translate(step.verify, locale)
      )
    );
    if (step.guide === model.tls.guide) {
      const check = localCheck(model.tls, model.domain);
      if (check)
        details.append(detailPanel(check.label, el('code', check.command), el('p', check.note)));
    }
    if (step.guide === model.tls.guide) {
      const client = el('button', '导入客户端复测记录', 'text-action');
      client.onclick = () => {
        document.getElementById('client-dialog').showModal();
        document.getElementById('client-json').focus();
      };
      details.append(client);
    }
    li.append(details);
    list.append(li);
  }
  tasks.append(list);
  const end = el('div', null, 'report-end'),
    saveHost = el('div', null, 'save-observations');
  const refs = el('section', null, 'rule-details');
  refs.append(
    el('p', '这里的项数统计探针实际取得的字段，失败的校验也算一项观测。传输与身份各自判读。')
  );
  const standards = el('a', '采用标准');
  standards.href = '#/standards/https';
  refs.append(standards);
  end.append(saveHost);
  if (model.sample) {
    const cases = el('button', '查看样例', 'quiet-action');
    cases.type = 'button';
    cases.dataset.panel = 'case-library';
    end.append(cases);
  }
  if (retry) {
    const retest = el('button', '重新检查', 'text-action');
    retest.onclick = retry;
    end.append(retest);
  }
  host.replaceChildren(header, columns, chain, tasks, refs, end);
  saveRecords(saveHost);
}
