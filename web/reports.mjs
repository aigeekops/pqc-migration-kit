import { translate } from './i18n.mjs';
import catalog from './standards.mjs';
import { migrationTasks } from './migration.mjs';
import { bitcoinMigrationGuide } from './bitcoin.mjs';
import { forcedHandshakeVerified, hasLegacyExposure, legacyLabels, staticRsaCipher } from './tls-observations.mjs';

const firstProjectRules = {
  https: {
    id: 'tls.endpoint',
    title: '网站连接',
    revision: 2,
    source: 'rfc10024',
    change: '保留公网选组，并单独核对真实客户端的结账请求。',
    impact: '旧记录只有 Hello 时，补目标客户端的完整握手和业务响应。'
  },
  identity: {
    id: 'identity.binding',
    title: '证书与公钥',
    revision: 2,
    source: 'rfc9846',
    change: '区分本地公开材料、入口出示的证书和探针信任校验。',
    impact: '已保存的公开材料可重评算法。确认线上身份还需该入口的证书和信任校验。'
  },
  storage: {
    id: 'storage.binding',
    title: '存储加密',
    revision: 2,
    source: 'kms',
    change: '把密钥、备份版本和对象的密钥引用分别编号。',
    impact: '有对象标识的历史材料可重评。缺标识时只需补该资源及其采集上下文。'
  },
  bitcoin: {
    id: 'bitcoin.receipt',
    title: '比特币收款',
    revision: 2,
    source: 'bip0341',
    change: '按交易输出编号区分历史公钥、花费状态和订单归属。',
    impact: '已有输出编号和花费状态可重评。只查过地址时，需用商家记录定位订单收款输出。'
  }
};

// Append a release with only the rules it changes. Earlier entries remain replayable.
export const releases = [
  {
    version: '0.7.0', date: '2026-12-07', title: '点击检查时的默认 HTTPS 请求',
    note: '已接入的域名在点击时访问首页，显示同一响应的协议、密钥组和 HTTP 状态。无法测量时给出原因，其他探针记录保留各自的采集时间。',
    entries: { https: { ...firstProjectRules.https, revision: 4,
      change: '单独记录首页请求的 TLS 握手和 HTTP 状态。',
      impact: '已有客户端业务验收记录沿用原判定。首页响应仅用于证明本次 HTTPS 请求。' } }
  },
  {
    version: '0.6.0', date: '2026-12-07',
    title: '逐项握手实测与风险清单',
    note: '站点可发布同一节点的协议、限定组和默认 HTTPS 请求实测。报告优先显示风险和下一步。'
  },
  {
    version: '0.5.3', date: '2026-12-07',
    title: '精简公众号页脚',
    note: '二维码旁显示公众号名称和标语。'
  },
  {
    version: '0.5.2', date: '2026-12-07',
    title: '公众号二维码与标语',
    note: '在页脚扫码关注「极客行动」，也可点开二维码原图。'
  },
  {
    version: '0.5.1', date: '2026-12-07',
    title: '验证结果与复测命令并排显示',
    note: '桌面端在验证结果右侧展开复测命令，手机端在结果下方展开。'
  },
  {
    version: '0.5.0', date: '2026-12-07',
    title: '网站握手证据与旧协议复测',
    note: '保留 EdgeOne 入口线索，分别展示公网选组、限定混合组握手和默认客户端请求。项目报告保存逐项兼容性证据。',
    entries: {
      https: { ...firstProjectRules.https, revision: 3,
        change: '按连接来源判定密钥组，逐项记录旧协议与静态 RSA 的结果。',
        impact: '旧探针记录缺少组名来源和逐项结果。可回看当时结论，当前判定需要新证据。'
      }
    }
  },
  {
    version: '0.4.11',
    date: '2026-12-07',
    title: '默认展示自管 NGINX 配置',
    note: '自部署报告首次打开时选中自管 NGINX，也可切换为通用自部署入口。'
  },
  {
    version: '0.4.10',
    date: '2026-12-07',
    title: 'CDN 入口与自管源站分别核对',
    note: '识别到 CDN 时保留公网 TLS 和证书结果，并引导维护者单独复测源站。整改路径聚焦自部署入口。'
  },
  {
    version: '0.4.9',
    date: '2026-12-07',
    title: '示例报告展示完整复测命令',
    note: '示例报告使用标明用途的测试域名展示握手与证书命令。'
  },
  {
    version: '0.4.8',
    date: '2026-12-07',
    title: '逐步整改与就地复制命令',
    note: '网站报告按顺序展示改法、版本条件和验收。配置与复测命令可直接查看和复制。'
  },
  {
    version: '0.4.7',
    date: '2026-12-07',
    title: '统一证书与公钥、存储加密和比特币收款报告',
    note: '先看测得的结果、处理和验收。复制升级清单可带走详细操作。'
  },
  {
    version: '0.4.6',
    date: '2026-12-06',
    title: '按实际发现显示处置建议',
    note: '每项问题紧跟具体改法和验收条件，复制清单可带走操作步骤。'
  },
  {
    version: '0.4.5',
    date: '2026-12-06',
    title: '按入口查看升级步骤',
    note: '网站报告提供按入口执行的升级与验收步骤。采用标准页增加标准维护指南。'
  },
  {
    version: '0.4.4',
    date: '2026-12-06',
    title: 'macOS 复测命令兼容性',
    note: '复制的握手和证书命令会查找已安装的 OpenSSL 3.5 或更新版本，并保留域名和证书校验。'
  },
  {
    version: '0.4.3',
    date: '2026-12-06',
    title: '网站报告的升级操作',
    note: '优先呈现需要处理的设置。每项显示操作位置、升级办法和验收条件。命令按钮标明复测用途。'
  },
  {
    version: '0.4.2',
    date: '2026-12-06',
    title: '域名分享与报告操作',
    note: '分享按钮区分最新报告与固定示例。采集时间精确到秒，同组操作使用等高文字按钮。'
  },
  {
    version: '0.4.1',
    date: '2026-12-06',
    title: '项目报告中的规则变更与复测',
    note: '规则变化影响这条记录时显示原因。重复保存同一次采集不会触发复测提示。'
  },
  {
    version: '0.4.0',
    date: '2026-12-06',
    title: '在输入框下查看报告',
    note: '域名分享链接打开同一个检查工具。四项工具直接显示关键证据、下一步和验收条件。项目报告支持删除单条记录或整个本机项目。'
  },
  {
    version: '0.3.1',
    date: '2026-12-06',
    title: '报告操作与页面导航',
    note: '当前页用底色标出。检查其他网站、分享报告和打印 PDF 都有独立按钮。报告在小标题旁列出已取得的字段数。'
  },
  {
    version: '0.3.0',
    date: '2026-12-06',
    title: '采用标准与工具更新',
    note: '每个工具先展示订单演示和升级办法。简体中文和英文共用判定规则。采用标准页单独列出当前依据和自动比对状态。'
  },
  {
    version: '0.2.1',
    date: '2026-12-06',
    title: '一份可以按域名分享的网站报告',
    note: '按材料选择入口。一次域名查询并排呈现连接、证书与信任链，支持复制域名报告链接和保存本次 PDF。本地证书支持文本文件。各项证据规则沿用原版本，公网探针可按站点配置。'
  },
  {
    version: '0.2.0',
    date: '2026-12-06',
    title: '项目报告与同一对象复测',
    note: '四个独立功能页加入订单演示和十二份样例。支持本机存档、JSON 交接、Markdown 任务以及命令行和 CI 离线重评。规范监测新增云厂商文档和公共证书基线。',
    entries: firstProjectRules
  },
  {
    version: '0.1.0',
    date: '2026-12-06',
    title: '首版观测工具',
    video: './media/four-crypto-checks.mp4',
    note: '发布公网握手、公开证书、S3/KMS 配置和比特币记录的解析器，以及按周检查规范变化的工作流。'
  }
];
export const rules = Object.assign(
  {},
  ...releases
    .slice()
    .reverse()
    .map((r) => r.entries || {})
);
export const conditionLabels = {
  node: '节点',
  client: '客户端版本',
  testCase: '测试用例',
  method: '测量方式',
  version: '对象版本',
  index: '索引来源'
};

export const labels = {
  kind: '材料类型',
  cipher: '加密套件',
  group: '密钥组',
  groupSource: '组名来源',
  edgeProvider: '公网边缘服务', edgeEvidence: '边缘服务线索来源',
  reportedGroup: '探针报告的组名（连接来源待核对）',
  certificateGroup: '证书连接的密钥组',
  offeredGroup: '客户端唯一提供的密钥组',
  minTlsVersion: '最低已观察到的版本',
  tls10: 'TLS 1.0 探测', tls11: 'TLS 1.1 探测', tls12: 'TLS 1.2 探测', tls13: 'TLS 1.3 探测',
  rsaStatus: 'TLS 1.2 静态 RSA', rsaCipher: '实测静态 RSA 套件',
  protocol: '协议',
  stage: '握手阶段',
  method: '测量方式',
  trusted: '域名及证书链通过',
  httpStatus: 'HTTP 状态',
  success: '预期业务结果已核对',
  leaf: '取得证书',
  key: '公钥算法',
  signature: '签发算法',
  mode: '加密模式',
  spec: '密钥类型',
  usage: '密钥用途',
  state: '密钥状态',
  reference: '对象的密钥编号',
  selected: '已指定输出编号',
  confirmed: '交易已确认',
  keys: '直接公开公钥的输出数',
  unknownScripts: '待识别脚本数',
  open: '未花费数',
  spent: '已确认花费数',
  pending: '待确认花费数',
  unknown: '花费状态未知数',
  visible: '已见公钥',
  sampleSize: '已查历史样本数',
  order: '商家自填订单编号'
};
const fields = {
  https: {
    homepage: ['group', 'protocol', 'stage', 'cipher', 'trusted', 'httpStatus'],
    endpoint: ['group', 'protocol', 'stage', 'method', 'cipher', 'groupSource', 'reportedGroup', 'minTlsVersion',
      'tls10', 'tls11', 'tls12', 'tls13', 'rsaStatus', 'rsaCipher', 'edgeProvider', 'edgeEvidence'],
    client: ['group', 'protocol', 'stage', 'method', 'trusted', 'httpStatus', 'success', 'offeredGroup']
  },
  identity: {
    endpoint: ['leaf', 'key', 'signature', 'trusted', 'certificateGroup'],
    material: ['leaf', 'key', 'signature']
  },
  storage: { bucket: ['mode'], object: ['mode', 'reference'], kms: ['spec', 'usage', 'state'] },
  bitcoin: {
    unused: [],
    transaction: [
      'order',
      'selected',
      'confirmed',
      'keys',
      'unknownScripts',
      'open',
      'spent',
      'pending',
      'unknown'
    ],
    address: ['open', 'visible', 'sampleSize']
  }
};
const flags = new Set(['trusted', 'success', 'leaf', 'selected', 'confirmed', 'visible']);
const compatibilityFields = new Set(['tls10', 'tls11', 'tls12', 'tls13', 'rsaStatus']);

export function factDisplay(key, value) {
  if (value == null) return value;
  if (compatibilityFields.has(key)) return legacyLabels[value] || '未测定';
  if (key === 'edgeEvidence') return {
    'http-server-tencentedgeone': 'HTTP Server · TencentEdgeOne', 'probe-provider': '探针服务商字段', 'host-suffix': '托管域名后缀'
  }[value] || value;
  if (key === 'groupSource') return {
    'server-hello': '主连接 ServerHello', 'hello-retry-request': '主连接 HelloRetryRequest',
    unattributed: '连接来源待核对'
  }[value] || '连接来源待核对';
  return value;
}
const counts = new Set([
  'httpStatus',
  'keys',
  'unknownScripts',
  'open',
  'spent',
  'pending',
  'unknown',
  'sampleSize'
]);
const hash = /^[a-f0-9]{64}$/;
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
export const validTime = (value) =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
  Number.isFinite(Date.parse(value));
const safeTypes =
  /^(?:[A-Za-z0-9][A-Za-z0-9 ()./_+-]{0,95}|复合签名 [A-Za-z0-9-]{1,72}|未知 OID [0-9.]{1,64})$/;
const ensure = (condition, message) => {
  if (!condition) throw new Error(message);
};

export function normalizeFacts(area, input) {
  ensure(
    typeof area === 'string' &&
      Object.hasOwn(fields, area) &&
      object(input) &&
      typeof input.kind === 'string' &&
      Object.hasOwn(fields[area], input.kind),
    '无法识别报告中的检查类型。'
  );
  const result = { kind: input.kind };
  for (const field of fields[area][input.kind]) {
    const v = input[field];
    if (v == null || v === '') continue;
    if (compatibilityFields.has(field)) {
      if (typeof v === 'string' && Object.hasOwn(legacyLabels, v)) result[field] = v;
    } else if (field === 'groupSource') {
      if (['server-hello', 'hello-retry-request', 'unattributed'].includes(v)) result[field] = v;
    } else if (flags.has(field)) {
      if (typeof v === 'boolean') result[field] = v;
    } else if (counts.has(field)) {
      if (Number.isSafeInteger(v) && v >= 0 && (field !== 'httpStatus' || (v >= 100 && v < 600)))
        result[field] = v;
    } else if (field === 'reference' || field === 'order') {
      if (typeof v === 'string' && hash.test(v)) result[field] = v;
    } else if (field === 'mode') {
      if (['aws:kms', 'aws:kms:dsse', 'SSE-C', 'AES256'].includes(v)) result[field] = v;
    } else if (typeof v === 'string' && safeTypes.test(v)) result[field] = v;
  }
  return result;
}

export async function pseudonym(project, namespace, parts) {
  if (!parts.length || parts.some((v) => typeof v !== 'string' || !v.trim())) return null;
  const bytes = new TextEncoder().encode(JSON.stringify([project, namespace, ...parts]));
  const result = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(result), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function emptyProject() {
  return { format: 'pqc-project/1', project: crypto.randomUUID(), records: [] };
}
export async function makeRecord(project, area, facts, options = {}) {
  const {
    objectParts = [],
    conditions = [],
    keyReference,
    observedAt,
    source = 'manual',
    sample = false
  } = options;
  const revision = options.revision ?? rules[area].revision;
  const subjectKind = area === 'https' ? 'endpoint' : facts.kind;
  const subject = await pseudonym(project, area + '/' + subjectKind, objectParts);
  const condition = await pseudonym(project, 'conditions', conditions);
  const order = options.orderReference
    ? await pseudonym(project, 'bitcoin/order', [options.orderReference])
    : undefined;
  const context = {};
  for (const name of Object.keys(conditionLabels)) {
    const value = options.context?.[name];
    if (typeof value === 'string' && value.trim())
      context[name] = await pseudonym(project, 'condition/' + name, [value]);
  }
  const reference = keyReference
    ? await pseudonym(project, 'storage/kms', [keyReference])
    : undefined;
  return validateRecord({
    id: crypto.randomUUID(),
    area,
    revision,
    subject,
    condition,
    source,
    sample,
    context,
    observedAt: validTime(observedAt) ? new Date(observedAt).toISOString() : null,
    savedAt: new Date().toISOString(),
    component: options.component || '',
    owner: options.owner || '',
    facts: normalizeFacts(area, { ...facts, reference, order })
  });
}

export function validateRecord(item) {
  ensure(
    object(item) &&
      typeof item.id === 'string' &&
      uuid.test(item.id) &&
      typeof item.area === 'string' &&
      Object.hasOwn(rules, item.area),
    '报告条目或功能标识无效。'
  );
  ensure(item.rule === undefined || item.rule === rules[item.area].id, '规则标识和功能不匹配。');
  ensure(Number.isInteger(item.revision) && item.revision >= 1 && item.revision <= rules[item.area].revision,
    '这份报告使用了尚不支持的规则版本。');
  ensure(
    (item.subject === null || (typeof item.subject === 'string' && hash.test(item.subject))) &&
      (item.condition === null ||
        (typeof item.condition === 'string' && hash.test(item.condition))),
    '报告的对象或测量条件编号无效。'
  );
  ensure(
    ['probe', 'client', 'manual', 'blockstream', 'mempool', 'fixture'].includes(item.source) &&
      typeof item.sample === 'boolean' &&
      (item.source !== 'fixture' || item.sample),
    '报告的材料来源无效。'
  );
  ensure(
    validTime(item.savedAt) && (item.observedAt === null || validTime(item.observedAt)),
    '报告的时间无效。'
  );
  for (const field of ['component', 'owner'])
    ensure(
      typeof item[field] === 'string' &&
        item[field].length <= 80 &&
        !/[\u0000-\u001f\u007f]/.test(item[field]),
      '请使用不超过 80 字的组件和维护人名称。'
    );
  const facts = normalizeFacts(item.area, item.facts);
  ensure(
    Object.keys(facts).length === Object.keys(item.facts).length &&
      Object.entries(facts).every(([key, val]) => val === item.facts[key]),
    '报告包含未支持的证据字段或值。'
  );
  if (item.area === 'https' && facts.kind === 'homepage') {
    ensure(item.revision >= 4, '首页请求记录需要规则第 4 版。');
  }
  if (item.area === 'https' && facts.kind === 'endpoint' && item.revision >= 3) {
    ensure(facts.rsaStatus === 'accepted' ? staticRsaCipher(facts.rsaCipher) : !facts.rsaCipher,
      '静态 RSA 的接受记录须保存实际返回的 RSA 套件。');
    if (facts.group) ensure(facts.protocol === 'TLSv1.3' &&
      ((facts.stage === 'ServerHello' && facts.groupSource === 'server-hello') ||
       (facts.stage === 'HelloRetryRequest' && facts.groupSource === 'hello-retry-request')),
      '主连接组名须与握手消息和来源一致。');
  }
  const context = {};
  if (item.context !== undefined) {
    ensure(object(item.context), '测量条件字段无效。');
    for (const [name, value] of Object.entries(item.context).sort(([a], [b]) =>
      a.localeCompare(b)
    )) {
      ensure(
        Object.hasOwn(conditionLabels, name) && typeof value === 'string' && hash.test(value),
        '测量条件字段无效。'
      );
      context[name] = value;
    }
  }
  const sources = {
    https: facts.kind === 'client' ? ['client'] : ['probe'],
    identity: facts.kind === 'material' ? ['manual'] : ['probe'],
    storage: ['manual'],
    bitcoin: facts.kind === 'unused' ? ['manual'] : ['blockstream', 'mempool']
  };
  ensure(
    item.source === 'fixture' || sources[item.area].includes(item.source),
    '材料类型与来源不匹配。'
  );
  return {
    id: item.id,
    area: item.area,
    rule: rules[item.area].id,
    revision: item.revision,
    subject: item.subject,
    condition: item.condition,
    source: item.source,
    sample: item.sample,
    context,
    savedAt: new Date(item.savedAt).toISOString(),
    observedAt: item.observedAt ? new Date(item.observedAt).toISOString() : null,
    component: item.component,
    owner: item.owner,
    facts
  };
}
export function readProject(input) {
  ensure(typeof input === 'string' && input.length <= 4_000_000, '报告文件上限为 4 MB。');
  let data;
  try {
    data = JSON.parse(input);
  } catch {
    throw new Error('请打开工作台导出的 JSON 报告。');
  }
  ensure(
    object(data) &&
      data.format === 'pqc-project/1' &&
      typeof data.project === 'string' &&
      uuid.test(data.project) &&
      Array.isArray(data.records) &&
      data.records.length <= 2000,
    '无法识别报告格式或记录数量超出范围。'
  );
  const records = data.records.map(validateRecord);
  ensure(
    new Set(records.map((r) => r.id)).size === records.length,
    '同一份报告内出现重复记录编号。'
  );
  return { format: data.format, project: data.project, records };
}

const decision = (code, summary, next) => ({ code, summary, next });
// These are the group names covered by r1 and r2 at release. Preserve them when drafting a newer rule.
const initialHybridGroups = new Set(['secp256r1mlkem768', 'x25519mlkem768', 'secp384r1mlkem1024']);
const hybrid = (group) => typeof group === 'string' && initialHybridGroups.has(group.toLowerCase());

export function evaluate(record, revision = rules[record.area].revision) {
  ensure(Number.isInteger(revision) && revision >= 1 && revision <= rules[record.area].revision, '规则版本不受支持。');
  const f = record.facts;
  switch (record.area) {
    case 'https': {
      if (f.kind === 'homepage') {
        if (f.stage !== 'Finished' || f.trusted !== true || !f.group || !f.httpStatus)
          return decision('missing', '首页请求记录不完整', '重新检查该域名，查看缺失字段的原因。');
        if (hybrid(f.group) && f.protocol === 'TLSv1.3')
          return decision('observed', '首页 HTTPS 请求已使用标准混合组', '另用业务客户端核对预期业务响应。');
        return decision('observed', '已取得首页请求的协议、密钥组和 HTTP 状态', '核对该组的登记信息和项目采用的标准。');
      }
      if (revision >= 3 && f.kind === 'endpoint' && hasLegacyExposure(f))
        return decision('action', '观察到旧协议或静态 RSA 被接受', '在相同入口复测，逐项比较版本、拒绝原因和实际选中的 RSA 套件。');
      if (f.kind === 'client' && f.trusted === false)
        return decision(
          'action',
          '本机客户端的证书校验失败',
          '核对域名和证书链，在开启完整校验的条件下重试。'
        );
      if (f.stage === 'HelloRetryRequest')
        return decision(
          'missing',
          '服务端请求重试',
          '让同一客户端完成握手，记录最终选中的组和业务响应。'
        );
      if (
        f.stage === 'ServerHello' &&
        /^TLS_RSA_WITH_/.test(f.cipher || '') &&
        /^TLSv1(?:\.[012])?$/.test(f.protocol) &&
        !/fallback/.test(f.method || '')
      )
        return decision(
          'action',
          '入口选用了传统 RSA 密钥传输',
          '盘点旧客户端，再在测试入口验证 TLS 1.3 与目标组。'
        );
      if (revision >= 3 && f.kind === 'endpoint' && f.groupSource !== 'server-hello')
        return decision('missing', '主连接选组的来源待核对', '获取同一连接的握手选组记录，并保留探针报告的原值。');
      if (revision >= 3 && f.kind === 'client' && f.method === 'forced') {
        if (forcedHandshakeVerified(f) && record.subject && record.context?.node && record.context?.client && record.observedAt)
          return decision('observed', '限定混合组的握手已完成', '用默认配置的目标客户端验证实际请求。');
        return decision('missing', '限定混合组的握手待核对', '记录唯一提供的混合组、最终组、节点和证书校验。');
      }
      if (!['ServerHello', 'Finished'].includes(f.stage) || !f.group)
        return decision('missing', '最终选择待核对', '补握手阶段、协议和最终组名。');
      if (f.method === 'classical-fallback' || f.method === 'legacy-only-fallback')
        return decision(
          'missing',
          '结果来自传统参数回退',
          '用同时支持目标混合组的客户端重新核对。'
        );
      if (f.protocol !== 'TLSv1.3')
        return decision('missing', '协议或组的适用范围待核对', '补同一入口的 TLS 版本与目标组。');
      if (!hybrid(f.group)) {
        if (/^(?:X25519|X448|P-(?:256|384|521)|secp\d+r1|X25519Kyber768Draft00)$/i.test(f.group))
          return decision(
            'action',
            '本次选择传统组或早期草案',
            '在测试入口核对 CDN 或网关的混合组配置，再用受支持客户端复测。'
          );
        return decision(
          'observed',
          '已取得组名，需核对该组适用的规范',
          '核对注册项、协议支持与项目目标。'
        );
      }
      if (
        f.kind === 'client' &&
        f.stage === 'Finished' &&
        (f.success === false || f.httpStatus >= 400)
      )
        return decision(
          'action',
          '客户端完成握手，业务验收失败',
          '定位这次测试的业务响应，并以相同客户端与用例复测。'
        );
      if (revision === 1)
        return decision('observed', '服务端选中标准混合组', '保留这次入口选组记录。');
      if (
        f.kind === 'client' &&
        ['client', 'fixture'].includes(record.source) &&
        f.method === 'default' &&
        f.stage === 'Finished' &&
        f.trusted === true &&
        f.success === true &&
        f.httpStatus >= 200 &&
        f.httpStatus < 400 &&
        record.subject &&
        record.condition &&
        record.observedAt
      ) {
        return decision(
          'verified',
          '该客户端的混合连接与业务请求已核对',
          '归档这次客户端自报记录，继续核对其他受支持客户端。'
        );
      }
      return decision(
        'missing',
        '已见混合组，业务验收仍需证据',
        '补默认配置下真实客户端的最终组、证书校验与预期业务响应。'
      );
    }
    case 'identity':
      if (f.trusted === false)
        return decision('action', '入口证书信任校验失败', '先核对域名、证书有效期和中间证书链。');
      if (!f.key)
        return decision('missing', '证书或公钥材料待补', '从实际入口取得叶证书或导入公开材料。');
      if (revision === 1)
        return decision('observed', '已识别公钥算法', '核对公钥和签发者在项目中的用途。');
      if (f.kind === 'material')
        return decision(
          'missing',
          '已读公开材料，部署位置待确认',
          f.leaf
            ? '用目标域名取得实际证书和客户端信任校验。'
            : '从实际使用该公钥的服务或 SSH 配置核对公开材料指纹和用途。'
        );
      if (!f.leaf || !f.signature || f.trusted !== true)
        return decision(
          'missing',
          '证书链证据待补',
          '取得叶证书、签发算法及目标客户端的信任结果。'
        );
      return decision(
        'observed',
        '已取得入口证书与探针信任记录',
        '与签发方核对迁移支持，用实际客户端验证握手签名和兼容性。'
      );
    case 'storage':
      if (f.kind === 'bucket')
        return decision(
          'missing',
          '只取得桶的默认设置',
          '选一份实际备份，用桶、对象名和版本读取 HeadObject。'
        );
      if (f.kind === 'object') {
        if (!f.mode)
          return decision('missing', '对象加密字段待补', '读取指定对象版本的服务端加密元数据。');
        if (
          revision === 2 &&
          (!record.subject ||
            !record.condition ||
            (['aws:kms', 'aws:kms:dsse'].includes(f.mode) && !f.reference))
        )
          return decision(
            'missing',
            '已读对象设置，关联材料待补',
            '补桶、对象名、版本上下文，以及该对象实际返回的密钥引用。'
          );
        return decision(
          'observed',
          '已读取指定材料的服务端加密模式',
          '核对该对象的密钥来源，并另查上传应用的加密路径。'
        );
      }
      if (!f.spec || !f.usage || (revision === 2 && !record.subject))
        return decision(
          'missing',
          '密钥对象或用途待确认',
          '补这把密钥的 DescribeKey，保留 KeyId 或 ARN、KeySpec 和 KeyUsage。'
        );
      if (revision >= 2 && ['Disabled', 'PendingDeletion', 'Unavailable'].includes(f.state))
        return decision(
          'action',
          '这把密钥处于不可用或待删除状态',
          '核对实际使用它的备份与恢复依赖，验证授权的读取路径。'
        );
      return decision(
        'observed',
        '已识别密钥能力及允许用途',
        '用对应对象元数据或应用使用记录核实实际用途。'
      );
    case 'bitcoin':
      if (f.kind === 'unused')
        return decision(
          'notApplicable',
          '项目声明当前不使用比特币收款',
          '启用链上收款时，选一张测试订单核对相应输出。'
        );
      if (f.kind === 'address')
        return decision(
          'missing',
          '已取得单一地址的观察',
          '用商家订单记录找出收款交易和输出编号。'
        );
      if (
        !f.confirmed ||
        f.unknown ||
        f.pending ||
        ![f.open, f.spent, f.unknown, f.pending].every(Number.isSafeInteger)
      )
        return decision('missing', '交易或花费状态待核对', '补同一主网输出的确认与花费记录。');
      if (revision === 2 && (!f.selected || !record.subject))
        return decision(
          'missing',
          '已查交易，订单的输出待定位',
          '从收款系统取得 TXID 和对应输出编号。'
        );
      if (f.spent > 0 && f.open === 0)
        return decision(
          'observed',
          '所查输出已花费',
          '作为历史样例归档，单独核对仍未花费的订单输出。'
        );
      if (f.unknownScripts || !Number.isSafeInteger(f.keys))
        return decision(
          'missing',
          '已读花费状态，脚本类型待核对',
          '用钱包记录核对该输出的锁定条件与公钥可见性。'
        );
      if (f.selected && f.open === 1 && f.keys > 0)
        return decision(
          'action',
          '未花费的指定输出直接公开公钥',
          '先用商家账本确认归属，向钱包维护者核对可用的迁移路径。'
        );
      if (f.open === 0 && f.spent === 0)
        return decision('observed', '所查输出没有可花费的金额', '核对钱包记录中的实际收款输出。');
      return decision(
        'observed',
        '已读取收款输出状态',
        '核对订单映射、公钥可见情况与钱包支持的签名规则。'
      );
  }
}

export function shortSubject(record) {
  return record.subject ? record.subject.slice(0, 12) : '对象标识待补';
}
export function earlierObservations(record, records) {
  const time = Date.parse(record.observedAt);
  if (!record.subject || !Number.isFinite(time)) return [];
  const sameConditions = p => Boolean(record.condition && p.condition === record.condition && p.source === record.source);
  return records.filter(p =>
    p.area === record.area && p.subject === record.subject && p.sample === record.sample &&
    Date.parse(p.observedAt) < time
  ).sort((a, b) =>
    Number(sameConditions(b)) - Number(sameConditions(a)) || Date.parse(b.observedAt) - Date.parse(a.observedAt)
  );
}
export function compareRecords(a, b) {
  if (
    a.area !== b.area ||
    !a.subject ||
    !b.subject ||
    a.subject !== b.subject ||
    a.sample !== b.sample
  ) {
    return {
      label: '对象不可比',
      changes: [],
      detail: '请核对功能、对象编号和材料来源，演示记录单独比较。'
    };
  }
  if (!a.observedAt || !b.observedAt)
    return { label: '需补采集时间', changes: [], detail: '文件打开时间只代表读取材料的时间。' };
  if (a.condition !== b.condition || !a.condition || a.source !== b.source) {
    const changed = Object.keys(conditionLabels)
      .filter((name) => a.context?.[name] !== b.context?.[name])
      .map((name) => conditionLabels[name]);
    return {
      label: '测量条件不同或待补',
      changes: [],
      detail: changed.length
        ? '需要对齐的条件为' + changed.join('、') + '。'
        : '对齐节点、提供方、客户端、测量方式或对象版本后再比。'
    };
  }
  const changes = Object.keys(labels).filter((k) => a.facts[k] !== b.facts[k]);
  if (Date.parse(b.observedAt) <= Date.parse(a.observedAt))
    return {
      label: '没有更新的采集记录',
      changes: [],
      detail: '两份材料的采集时间相同，或本次材料采集得更早。'
    };
  return {
    label: changes.length ? '观测字段发生变化' : '本次观察相同',
    changes,
    detail: '两份材料已按同一版规则判断。配置变化的原因仍需对应变更记录。'
  };
}

export function taskForRecord(record) {
  const f = record.facts;
  if (record.area === 'https') {
    if (f.kind === 'endpoint' && hasLegacyExposure(f)) return migrationTasks.tlsLegacy;
    const code = evaluate(record).code;
    if (f.kind === 'endpoint' && code === 'missing' && f.stage !== 'HelloRetryRequest' && f.groupSource !== 'server-hello')
      return migrationTasks.tlsEvidence;
    return migrationTasks[
      f.stage === 'HelloRetryRequest'
        ? 'tlsRetry'
        : code === 'action' && !hybrid(f.group)
          ? 'tlsClassical'
          : hybrid(f.group)
            ? 'tlsSelected'
            : 'tlsEvidence'
    ];
  }
  if (record.area === 'identity')
    return migrationTasks[
      f.kind === 'material'
        ? f.leaf ? 'certMaterial' : 'localKey'
        : f.trusted === false
          ? 'certTrust'
          : f.leaf
            ? 'certCheck'
            : 'certMissing'
    ];
  if (record.area === 'storage') {
    if (f.kind === 'bucket') return migrationTasks[f.mode ? 'bucket' : 'bucketUnknown'];
    if (f.kind === 'object')
      return migrationTasks[!f.mode ? 'objectMissing' : f.mode.startsWith('aws:kms') ? 'objectKms' : 'objectOther'];
    if (['Disabled', 'PendingDeletion', 'Unavailable'].includes(f.state)) return migrationTasks.keyUnavailable;
    return migrationTasks[
      f.spec?.startsWith('RSA_') && f.usage === 'ENCRYPT_DECRYPT' ? 'rsaWrap' : 'keyUse'
    ];
  }
  if (f.kind === 'unused')
    return {
      owner: '收款系统维护者',
      verify: '启用链上收款后，保存一笔测试订单的交易与输出记录。'
    };
  return migrationTasks[bitcoinMigrationGuide(f)];
}

export function assignmentText(record, key, locale) {
  const value = record[key];
  if (
    key === 'component' &&
    record.sample &&
    record.source === 'fixture' &&
    value === '开发板网店演示'
  )
    return translate(value, locale);
  if (
    key === 'owner' &&
    record.sample &&
    record.id.startsWith('deb0b04d-') &&
    value === '结账网关维护者'
  )
    return translate(value, locale);
  return value;
}

export function markdown(project, locale = 'zh') {
  const t = (value) => translate(value, locale);
  const clean = (s) => String(s).replace(/[\\\x60*_#<>\[\]|!()]/g, (c) => '\\' + c);
  const field = (name, value) => '- ' + t(name) + (locale === 'en' ? ': ' : ' ') + value;
  const finding = (name, revision, text) =>
    '- ' +
    t(name) +
    (locale === 'en' ? ' (r' + revision + '): ' : '（r' + revision + '） ') +
    t(text);
  const lines = [t('# 密码学升级任务'), ''];
  for (const r of project.records) {
    const rule = rules[r.area],
      old = evaluate(r, r.revision),
      now = evaluate(r),
      task = taskForRecord(r);
    const facts = Object.entries(r.facts).map(([name, value]) => {
      const display = factDisplay(name, value);
      return t(labels[name] || name) + ' ' + clean(display === value ? value : t(display));
    });
    lines.push(
      '## ' +
        t(rule.title) +
        ' · ' +
        (r.sample ? t('演示') + ' · ' : '') +
        clean(assignmentText(r, 'component', locale) || t(shortSubject(r))),
      '',
      field('对象编号', r.subject || t('待补')),
      field('维护人', clean(assignmentText(r, 'owner', locale) || t('待认领'))),
      field('采集时间', r.observedAt || t('待补')),
      field('来源', r.source),
      finding('当时结论', r.revision, old.summary),
      finding('当前结论', rule.revision, now.summary),
      field('修改位置', t(task.owner)),
      field('下一步', t(now.next)),
      ...(task.steps ? [field('操作步骤', ''), ...task.steps.map((step, index) => `  ${index + 1}. ${t(step)}`)] : []),
      field('验收方法', t(task.verify)),
      field('观测字段', facts.join(' / ')),
      field('规则', rule.id),
      field('依据', catalog.sources[rule.source].url),
      ''
    );
  }
  return lines.join('\n');
}
