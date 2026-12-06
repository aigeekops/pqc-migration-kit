import { validTime } from './reports.mjs';
import { nodeAddress } from './tls-observations.mjs';

const text = (value) => (typeof value === 'string' ? value.trim() : '');

export function websiteScope(domain, report, area) {
  const condition = area === 'identity' ? 'probe-certificate-trust' : text(report.raw?.probeMethod);
  return {
    source: 'probe',
    observedAt: report.scannedAt,
    objectParts: [domain],
    context: { node: text(report.resolvedIp), method: condition },
    conditions: ['tcp443', text(report.resolvedIp), condition]
  };
}

export function storageScope(input, controls = {}) {
  const { bucket = '', name = '', time = '', unversioned = false, sample = false } = controls;
  if (time && !validTime(time))
    throw new Error('采集时间需要日期、时分秒和时区，例如 2026-12-06T04:00:00Z。');
  const doc = JSON.parse(input),
    key = doc.KeyMetadata ?? doc;
  const options = { source: sample ? 'fixture' : 'manual', sample, observedAt: time || null };
  if (key.KeySpec || key.CustomerMasterKeySpec || doc.KeyMetadata) {
    const id = text(key.Arn) || (/^mrk-/.test(text(key.KeyId)) ? '' : text(key.KeyId));
    return { ...options, objectParts: [id], conditions: ['DescribeKey'] };
  }
  if (doc.ServerSideEncryptionConfiguration || doc.Rules) {
    return { ...options, objectParts: [bucket.trim()], conditions: ['GetBucketEncryption'] };
  }
  return {
    ...options,
    objectParts: [bucket.trim(), name],
    conditions: ['HeadObject', text(doc.VersionId) || (unversioned ? 'explicit-unversioned' : '')],
    context: { version: text(doc.VersionId) || (unversioned ? 'explicit-unversioned' : '') },
    keyReference: text(doc.SSEKMSKeyId)
  };
}

export function publicMaterialScope(input, sample) {
  const pem = /-----BEGIN (PUBLIC KEY|CERTIFICATE)-----\s*([A-Za-z0-9+/=\s]+?)-----END \1-----/.exec(
    input
  );
  const key = pem ? [pem[1], pem[2].replace(/\s/g, '')] : input.trim().split(/\s+/).slice(0, 2);
  return {
    source: sample ? 'fixture' : 'manual',
    sample,
    objectParts: key,
    conditions: ['public-material']
  };
}

export function bitcoinScope(target, filter, source, observedAt, order) {
  const tx = target.kind === 'tx',
    selected = tx && target.output !== null;
  const scope = selected
    ? ['vout', String(target.output)]
    : filter
      ? ['address-filter', filter]
      : ['all'];
  return {
    source,
    observedAt,
    objectParts: tx ? [target.id, ...scope] : [target.address],
    conditions: ['bitcoin-mainnet', source, tx ? 'tx-outspends' : 'address-history'],
    context: { index: source },
    orderReference: selected ? text(order) : ''
  };
}

export function parseClient(input) {
  if (input.length > 24000) throw new Error('本机记录上限为 24,000 字符。');
  let data;
  try {
    data = JSON.parse(input);
  } catch {
    throw new Error('请粘贴一次客户端测量的 JSON。');
  }
  const host = text(data?.host).toLowerCase().replace(/\.$/, '');
  if (
    !host ||
    host.length > 253 ||
    !host.split('.').every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
  )
    throw new Error('填写本次请求的主机名 host。');
  if (!validTime(data.observedAt)) throw new Error('observedAt 需要包含采集时间和时区。');
  if (!['default', 'forced'].includes(data.method))
    throw new Error('method 填写 default（客户端默认配置）或 forced（限定密钥组）。');
  if ((data.transport !== undefined && data.transport !== 'tcp') || (data.port !== undefined && data.port !== 443))
    throw new Error('本页复测记录使用 TCP 443，请核对 transport 和 port。');
  const fields = {
    kind: 'client',
    stage: data.handshakeCompleted === true ? 'Finished' : data.stage,
    protocol: text(data.protocol),
    group: text(data.group),
    method: data.method,
    trusted: data.hostnameAndChainVerified,
    httpStatus: data.httpStatus,
    success: data.expectedResponse
  };
  if (data.method === 'forced' && Array.isArray(data.offeredGroups) && data.offeredGroups.length === 1) {
    fields.offeredGroup = text(data.offeredGroups[0]);
  }
  const node = nodeAddress(text(data.serverIp)) || '';
  const options = {
    objectParts: [host],
    conditions: ['tcp443', node, text(data.client), data.method, text(data.testCase)],
    context: {
      node,
      client: text(data.client),
      testCase: text(data.testCase),
      method: data.method
    },
    observedAt: data.observedAt,
    source: data.example === true ? 'fixture' : 'client',
    sample: data.example === true
  };
  if (data.method === 'forced') options.conditions = ['tcp443', node, text(data.client), 'forced', fields.offeredGroup || '', text(data.testCase) || 'handshake'];
  // A Finished label alone does not establish that the handshake completed.
  if (data.handshakeCompleted !== true && fields.stage === 'Finished') delete fields.stage;
  return { facts: fields, options };
}

export function matchesSiteObservation(model, { options, facts }) {
  return Boolean(options.context.node && options.context.client &&
    (facts.method === 'forced' || options.context.testCase) &&
    model.domain === options.objectParts[0] && nodeAddress(model.ip) === options.context.node &&
    model.sample === options.sample && Date.parse(options.observedAt) >= Date.parse(model.observedAt));
}

export const clientExample = {
  example: true,
  host: 'board-shop.example',
  serverIp: '192.0.2.10',
  client: 'Store SDK / 2.4',
  testCase: 'checkout-smoke',
  observedAt: '2026-12-06T04:00:00Z',
  method: 'default',
  protocol: 'TLSv1.3',
  group: 'X25519MLKEM768',
  handshakeCompleted: true,
  hostnameAndChainVerified: true,
  httpStatus: 200,
  expectedResponse: true
};
