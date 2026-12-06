import { translate } from './i18n.mjs';
import catalog from './standards.mjs';
import { handshakeGroups, legacyEvidence, legacyLabels } from './tls-observations.mjs';

const NOT_OBSERVED = '未取得';
const HYBRID_GROUPS = new Set(Object.keys(catalog.hybridGroups).map(name => name.toLowerCase()));
const PURE_GROUPS = new Set(['mlkem512', 'mlkem768', 'mlkem1024']);
const CLASSICAL_GROUP = /^(?:x25519|x448|secp\d+r1|p-\d+|ffdhe\d+|brainpoolp\d+r1(?:tls13)?)$/i;
const timeFormat = new Intl.DateTimeFormat('zh-CN', {
  dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Shanghai'
});

export function normalizeDomain(input) {
  const value = input.trim();
  const error = () => new Error('请输入公开域名或网站网址，例如 example.com。');
  if (!value || value.length > 2048 || /[\s\\]/u.test(value)) throw error();
  let url;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`);
  } catch {
    throw error();
  }
  const domain = url.hostname.replace(/\.$/, '');
  const validName = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?)$/;
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port ||
      domain.length > 253 || !validName.test(domain) || /\.(localhost|local|internal|test|invalid|example)$/.test(domain)) {
    throw error();
  }
  return domain;
}

export function formatTime(value) {
  if (typeof value !== 'string') return NOT_OBSERVED;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? NOT_OBSERVED : `${timeFormat.format(date)}（北京时间）`;
}

function oldTls(version) {
  if (version === 'TLSv1' || version === 'TLSv1.0' || version === 'TLSv1.1') return '探针观察到入口接受 ' + version;
  if (version === 'TLSv1.2' || version === 'TLSv1.3') return '旧版协议状态见逐项探测记录。';
  return '旧版协议探测无结论';
}

export function describeTls(report) {
  const raw = report.raw ?? {};
  const { group, reportedGroup, groupSource, stage: observedStage } = handshakeGroups(raw);
  const legacy = legacyEvidence(raw);
  const normalized = group.toLowerCase().replaceAll('-', '');
  const protocol = raw.tlsVersion || NOT_OBSERVED;
  const retry = raw.helloRetryRequest === true;
  const selected = raw.helloRetryRequest === false && group;
  let state = ['证据不足', 'neutral'];
  let title = '密钥组尚待确认';
  let stage = observedStage || NOT_OBSERVED;
  let guide = 'tlsEvidence';
  if (retry) {
    guide = 'tlsRetry';
    state = ['要求重试', 'warn'];
    title = group ? '服务器要求用 ' + group + ' 重试' : '服务器要求重试握手';
    stage = 'HelloRetryRequest';
  } else if (selected) {
    state = ['已读取服务端选择', 'blue'];
    title = '服务器选中 ' + group;
    stage = 'ServerHello';
    if (protocol === 'TLSv1.3' && (HYBRID_GROUPS.has(normalized) || PURE_GROUPS.has(normalized))) {
      state = HYBRID_GROUPS.has(normalized) ? ['选中标准混合组', 'good'] : ['选中 ML-KEM', 'blue'];
      guide = 'tlsSelected';
    } else if (normalized === 'x25519kyber768draft00' || CLASSICAL_GROUP.test(group)) {
      state = normalized === 'x25519kyber768draft00' ? ['选中早期 Kyber 草案', 'warn'] : ['选中传统密钥组', 'warn'];
      guide = 'tlsClassical';
    }
  } else if (raw.helloRetryRequest === false && /^TLSv1(?:\.[012])?$/.test(protocol) && /^TLS_RSA_WITH_/.test(raw.cipherSuite)) {
    guide = 'tlsClassical';
    state = ['选中传统静态 RSA', 'warn'];
    title = '服务器选中 RSA 密钥传输';
    stage = 'ServerHello';
  }
  const rows = [
    ['观察到的消息', stage], [retry ? '请求的密钥组' : '探针返回的密钥组', group || NOT_OBSERVED],
    ['协议版本', protocol], ['加密套件', raw.cipherSuite || NOT_OBSERVED],
    ['最低已观察到的版本', legacy.minTlsVersion || '未测定'],
    ['TLS 1.2 静态 RSA 探测', legacyLabels[legacy.rsaStatus]], ['完整握手', raw.probeMethod === 'openssl-default-https' && raw.helloRetryRequest === false
      ? '默认 HTTPS 客户端完成握手' : stage === NOT_OBSERVED ? '未取得完成记录' : '此密钥组探针采集到 Hello 阶段']
  ];
  if (reportedGroup) rows.push(['探针报告的组名（连接来源待核对）', reportedGroup]);
  if (raw.probeMethod === 'classical-fallback' || raw.probeMethod === 'legacy-only-fallback') {
    if (guide === 'tlsClassical') guide = 'tlsEvidence';
    rows.push(['测量方式', '回退探测，所示选择来自后续的传统参数请求']);
  }
  return {
    facts: { kind: 'endpoint', group, groupSource, reportedGroup, cipher:raw.cipherSuite, protocol: raw.tlsVersion, stage: observedStage, method: raw.probeMethod || null, ...legacy },
    checkGroup: group, guide, state, title, detail: oldTls(legacy.minTlsVersion), rows,
    note: '结果对应探针所连的公网 TCP 443 入口。混合组的判定依据是服务端消息中的组标识。',
    link: ['TLS 混合密钥协商规范', 'https://www.rfc-editor.org/rfc/rfc10024.html']
  };
}

export function describeSiteIdentity(report) {
  const raw = report.raw ?? {};
  const { certificateGroup } = handshakeGroups(raw);
  const chain = raw.certificatesAvailable === false || !Array.isArray(report.chain) ? [] :
    report.chain.filter(cert => cert && typeof cert.crypto === 'object' && cert.crypto !== null);
  const leaf = chain.find(cert => cert.role === 'leaf');
  if (!leaf) return {
    facts: { kind: 'endpoint', leaf: false, certificateGroup,
      ...(raw.probeMethod === 'openssl-default-https' && raw.authorized === false ? {trusted: false} : {}) },
    guide: 'certMissing', state: ['证据不足', 'neutral'], title: '探针未取得网站叶证书',
    detail: '需要取得网站出示的证书才能判断信任状态。', rows: []
  };
  const trust = raw.authorized === true ? '通过' : raw.authorized === false ? '未通过' : '未测定';
  const key = leaf.crypto.publicKeyLabel || NOT_OBSERVED;
  const sig = leaf.crypto.signatureAlgorithm || NOT_OBSERVED;
  const rows = [
    ['证书主体', leaf.subject || NOT_OBSERVED], ['叶证书公钥', key], ['叶证书的签发签名', sig],
    ['签发者', leaf.issuer || NOT_OBSERVED], ['生效时间', formatTime(leaf.validFrom)], ['到期时间', formatTime(leaf.validTo)],
    ['域名与信任链校验', trust], ['本次握手签名算法', raw.handshakeSignature || '接口未提供 CertificateVerify 算法']
  ];
  if (raw.authorized === false && raw.authorizationError) rows.push(['信任校验错误', raw.authorizationError]);
  const keyFamily = /^(?:RSA|ECDSA|EC[- (]|Ed25519|Ed448|DSA)/i.test(key) ? '传统证书公钥' :
    /^(?:ML-DSA|SLH-DSA)/i.test(key) ? '后量子证书公钥' : '证书公钥';
  const roleNames = new Map([['leaf', '叶证书'], ['intermediate', '中间证书'], ['root', '根或交叉签发证书']]);
  return {
    facts: { kind: 'endpoint', leaf: true, key: leaf.crypto.publicKeyLabel, signature: leaf.crypto.signatureAlgorithm, trusted: raw.authorized, certificateGroup },
    guide: raw.authorized === false ? 'certTrust' : keyFamily === '传统证书公钥' ? 'certTraditional' : 'certCheck',
    state: raw.authorized === false ? ['探针信任校验未通过', 'error'] : [keyFamily, key === NOT_OBSERVED ? 'neutral' : 'blue'],
    title: '叶证书公钥 ' + key, detail: '签发算法为 ' + sig + '。探针信任校验' + trust + '。', rows,
    groups: [{
      title: '探针取得的证书链 · ' + chain.length + ' 张',
      records: chain.map(({ role, subject, crypto }) => [
        (roleNames.get(role) || '证书') + ' · ' + (subject || '未知名称'),
        '公钥 ' + (crypto.publicKeyLabel || NOT_OBSERVED) + ' · 签发签名 ' + (crypto.signatureAlgorithm || NOT_OBSERVED),
        crypto.signatureAlgorithmOid ? '签发算法 OID ' + crypto.signatureAlgorithmOid : ''
      ])
    }],
    note: '证书探针向同一 IP 另建连接。信任校验采用探针的信任库。',
    link: ['TLS 证书与握手签名', 'https://datatracker.ietf.org/doc/html/rfc9846#section-4.4.3']
  };
}

const s3Modes = new Map([
  ['AES256', ['SSE-S3', 'AES-256，S3 管理密钥']],
  ['aws:kms', ['SSE-KMS', 'S3 使用对称 KMS 密钥保护数据密钥']],
  ['aws:kms:dsse', ['DSSE-KMS', '两层服务端加密，使用对称 KMS 密钥']]
]);
const kmsUsageLabels = new Map([
  ['ENCRYPT_DECRYPT', '可用于加解密'],
  ['SIGN_VERIFY', '可用于签名与验签'],
  ['ENCAPSULATE_DECAPSULATE', '可用于封装与解封装'],
  ['GENERATE_VERIFY_MAC', '可用于生成与验证 MAC']
]);
const unavailableKmsStates = new Map([
  ['Disabled', '已禁用'],
  ['PendingDeletion', '待删除'],
  ['Unavailable', '当前不可用']
]);

function objectEncryption(doc) {
  const mode = doc.ServerSideEncryption;
  const customer = doc.SSECustomerAlgorithm;
  const info = s3Modes.get(mode);
  const recognized = customer ? customer === 'AES256' && mode == null : Boolean(info);
  const label = customer && mode == null ? 'SSE-C · ' + String(customer) : info?.[0];
  const rows = [['ServerSideEncryption', typeof mode === 'string' ? mode : NOT_OBSERVED]];
  if (typeof customer === 'string') rows.push(['SSECustomerAlgorithm', customer]);
  if (typeof doc.SSEKMSKeyId === 'string') rows.push(['对象记录的 KMS 密钥', doc.SSEKMSKeyId]);
  if (typeof doc.VersionId === 'string') rows.push(['对象版本', doc.VersionId]);
  return {
    facts: { kind: 'object', mode: recognized ? (customer ? 'SSE-C' : mode) : null },
    guide: !recognized ? 'objectMissing' : (mode === 'aws:kms' || mode === 'aws:kms:dsse') ? 'objectKms' : 'objectOther',
    includesIdentifier: typeof doc.VersionId === 'string' && Boolean(doc.VersionId),
    displayScope: locale => 'HeadObject' + (typeof doc.VersionId === 'string' ? ' · ' + translate('版本', locale) + ' ' + doc.VersionId : ''),
    taskScope: 'HeadObject' + (typeof doc.VersionId === 'string' ? ' · 版本 ' + doc.VersionId : ''),
    state: [recognized ? '对象元数据' : '对象算法待核对', recognized ? 'blue' : 'neutral'],
    title: recognized ? '对象记录了 ' + label : '对象加密字段待确认',
    detail: recognized ? (customer ? '提供的对象记录显示客户提供了加密密钥。' : info[1] + '。') :
      '提供的字段不足以确定该对象的加密方式。',
    rows, note: '证据来自粘贴的 HeadObject 记录，范围限于对应对象和版本。应用在上传前使用的加密与历史备份需另取证据。',
    link: ['AWS HeadObject 字段说明', 'https://docs.aws.amazon.com/AmazonS3/latest/API/API_HeadObject.html']
  };
}

export function inspectStorage(text) {
  if (text.length > 40000) throw new Error('请把配置精简到 40,000 字符以内。');
  let doc;
  try { doc = JSON.parse(text); }
  catch { throw new Error('请输入有效的 AWS CLI JSON，可先试用示例。'); }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw new Error('请一次粘贴一份 AWS CLI JSON 对象。');
  const rules = doc.ServerSideEncryptionConfiguration?.Rules ?? doc.Rules;
  const key = doc.KeyMetadata ?? doc;
  const spec = key?.KeySpec ?? key?.CustomerMasterKeySpec;
  const hasKey = typeof spec === 'string' || Object.hasOwn(doc, 'KeyMetadata');
  const hasObject = ['ServerSideEncryption', 'SSECustomerAlgorithm', 'SSEKMSKeyId', 'ETag', 'ContentLength'].some(field => Object.hasOwn(doc, field));
  if (Number(hasObject) + Number(rules !== undefined) + Number(hasKey) > 1) {
    throw new Error('这份 JSON 混合了多种证据。请分别粘贴桶、对象或密钥的原始记录。');
  }
  if (hasObject) return objectEncryption(doc);
  if (Array.isArray(rules) && rules.length) {
    const modes = rules.map(rule => rule?.ApplyServerSideEncryptionByDefault?.SSEAlgorithm);
    const defaultMode = modes.length === 1 ? s3Modes.get(modes[0]) : null;
    return {
      facts: { kind: 'bucket', mode: defaultMode ? modes[0] : null },
      guide: defaultMode ? 'bucket' : 'bucketUnknown', taskScope: 'GetBucketEncryption · 所提供的桶默认配置',
      state: ['桶默认配置', 'blue'],
      title: defaultMode ? `新对象默认使用 ${defaultMode[0]}` : '新对象的默认加密方式待确认',
      detail: '提供的 GetBucketEncryption 配置记录了默认规则。已有对象的实际设置需查看 HeadObject。',
      rows: modes.map((mode, index) => {
        const info = s3Modes.get(mode);
        return [modes.length === 1 ? '默认模式' : '规则 ' + (index + 1),
          info ? info[0] + ' · ' + info[1] : '待确认 · ' + (typeof mode === 'string' ? mode : '缺少 SSEAlgorithm')];
      }),
      link: ['AWS S3 默认加密说明', 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/default-bucket-encryption.html']
    };
  }
  const usage = key?.KeyUsage;
  if (typeof spec !== 'string' || typeof usage !== 'string' || !spec || !usage) {
    throw new Error('请粘贴 GetBucketEncryption、HeadObject 或 DescribeKey 的 JSON，保留加密相关字段。');
  }
  let detail = '这份配置记录了密钥的类型和允许用途。';
  const rsaEncryption = usage === 'ENCRYPT_DECRYPT' && /^RSA_(?:2048|3072|4096)$/.test(spec);
  if (rsaEncryption) {
    detail = '这把 RSA 密钥可用于加解密。确认应用是否用它包装数据密钥，需要对应的使用记录。S3 的 SSE-KMS 使用对称密钥。';
  } else if (usage === 'ENCRYPT_DECRYPT' && spec === 'SYMMETRIC_DEFAULT') {
    detail = '这把对称 KMS 密钥可用于加解密。关联具体对象时，请核对对象元数据中的密钥标识。';
  } else if (usage === 'ENCAPSULATE_DECAPSULATE' && /^ML_KEM_(?:512|768|1024)$/.test(spec)) {
    detail = '该密钥支持 ML-KEM 封装。确认哪份数据使用了它，需要核对应用的封装记录。';
  } else if (usage === 'SIGN_VERIFY' || usage === 'GENERATE_VERIFY_MAC') {
    detail = '这把密钥用于签名或 MAC，数据加密还需核对对应的加密密钥。';
  }
  const identifier = [key.Arn, key.KeyId].find(value => typeof value === 'string' && value.trim());
  const rows = [['KeySpec', spec], ['KeyUsage', usage]];
  if (identifier) rows.push(['密钥标识', identifier]);
  if (typeof key.KeyState === 'string') rows.push(['密钥状态', key.KeyState]);
  if (Array.isArray(key.EncryptionAlgorithms)) rows.push(['支持的加密算法', key.EncryptionAlgorithms.filter(v => typeof v === 'string').join('、') || NOT_OBSERVED]);
  const unavailable = unavailableKmsStates.get(key.KeyState);
  return {
    facts: { kind: 'kms', spec, usage, state: key.KeyState },
    displayScope: locale => 'DescribeKey · ' + (identifier || translate('标识待补', locale)) + ' · ' + spec + ' / ' + usage,
    guide: unavailable ? 'keyUnavailable' : rsaEncryption ? 'rsaWrap' : 'keyUse',
    includesIdentifier: Boolean(identifier),
    taskScope: 'DescribeKey · ' + (identifier || '标识待补') + ' · ' + spec + ' / ' + usage,
    state: unavailable ? ['需要处理', 'warn'] : ['密钥能力', 'blue'],
    title: 'KMS 密钥 ' + spec + ' · ' + (unavailable || kmsUsageLabels.get(usage) || usage), detail, rows,
    note: '证据来自粘贴的 DescribeKey 记录。密钥使用记录与对象元数据可以补足实际部署证据。',
    link: ['AWS DescribeKey 字段说明', 'https://docs.aws.amazon.com/kms/latest/APIReference/API_DescribeKey.html']
  };
}
