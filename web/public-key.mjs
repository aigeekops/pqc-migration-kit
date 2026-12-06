import catalog from './standards.mjs';
import { formatTime } from './evidence.mjs';

const curves = new Map([
  ['1.2.840.10045.3.1.7', 'P-256'], ['1.3.132.0.34', 'P-384'],
  ['1.3.132.0.35', 'P-521'], ['1.3.132.0.10', 'secp256k1']
]);
const algorithms = new Map([
  ['1.2.840.113549.1.1.1', 'RSA'], ['1.2.840.113549.1.1.5', 'RSA / SHA-1'],
  ['1.2.840.113549.1.1.10', 'RSA-PSS'], ['1.2.840.113549.1.1.11', 'RSA / SHA-256'],
  ['1.2.840.113549.1.1.12', 'RSA / SHA-384'], ['1.2.840.113549.1.1.13', 'RSA / SHA-512'],
  ['1.2.840.10045.2.1', 'EC'], ['1.2.840.10045.4.1', 'ECDSA / SHA-1'],
  ['1.2.840.10045.4.3.2', 'ECDSA / SHA-256'], ['1.2.840.10045.4.3.3', 'ECDSA / SHA-384'],
  ['1.2.840.10045.4.3.4', 'ECDSA / SHA-512'], ['1.3.101.110', 'X25519'],
  ['1.3.101.111', 'X448'], ['1.3.101.112', 'Ed25519'], ['1.3.101.113', 'Ed448']
]);
const nistSignaturePrefix = '2.16.840.1.101.3.4.3.';
const mlDsa = ['ML-DSA-44', 'ML-DSA-65', 'ML-DSA-87'];
const slhVariants = ['128s', '128f', '192s', '192f', '256s', '256f'];

export function algorithmFromOid(oid) {
  if (Object.hasOwn(catalog.compositeSignatures, oid)) {
    return { name: '复合签名 ' + catalog.compositeSignatures[oid], pq: true };
  }
  if (oid.startsWith(nistSignaturePrefix) && /^\d+$/.test(oid.slice(nistSignaturePrefix.length))) {
    const id = Number(oid.slice(nistSignaturePrefix.length));
    if (id >= 17 && id <= 19) return { name: mlDsa[id - 17], pq: true };
    if ((id >= 20 && id <= 31) || (id >= 35 && id <= 46)) {
      const prehash = id >= 35;
      const variant = id - (prehash ? 35 : 20);
      const hash = variant < 6 ? 'SHA2' : 'SHAKE';
      return { name: `${prehash ? 'Hash' : ''}SLH-DSA-${hash}-${slhVariants[variant % 6]}`, pq: true };
    }
  }
  const kem = /^2\.16\.840\.1\.101\.3\.4\.4\.([123])$/.exec(oid);
  if (kem) return { name: `ML-KEM-${[512, 768, 1024][Number(kem[1]) - 1]}（密钥封装）`, pq: false };
  return { name: algorithms.get(oid) ?? `未知 OID ${oid}`, pq: false };
}

function requireFormat(condition) {
  if (!condition) throw new Error('无法读取该公开证书或公钥。请检查 PEM 或 OpenSSH 格式是否完整。');
}

function fromBase64(value) {
  const compact = value.replace(/\s/g, '');
  requireFormat(/^[a-zA-Z0-9+/]+={0,2}$/.test(compact));
  try { return Uint8Array.from(atob(compact), character => character.charCodeAt(0)); }
  catch { requireFormat(false); }
}

function readNode(bytes, offset, limit = bytes.length) {
  requireFormat(offset + 2 <= limit);
  const tag = bytes[offset++];
  let length = bytes[offset++];
  requireFormat((tag & 31) !== 31);
  if (length > 127) {
    const size = length & 127;
    requireFormat(size >= 1 && size <= 3 && offset + size <= limit && bytes[offset] !== 0);
    length = 0;
    for (let index = 0; index < size; index++) length = length * 256 + bytes[offset++];
    requireFormat(length >= 128);
  }
  requireFormat(offset + length <= limit);
  return { tag, start: offset, end: offset + length };
}

function children(bytes, parent, maximum) {
  requireFormat(parent?.tag === 0x30);
  const items = [];
  let offset = parent.start;
  while (offset < parent.end && items.length < maximum) {
    const child = readNode(bytes, offset, parent.end);
    items.push(child);
    offset = child.end;
  }
  return items;
}

function oidFrom(bytes, node) {
  requireFormat(node?.tag === 0x06 && node.end > node.start);
  const arcs = [];
  let current = 0;
  for (let i = node.start; i < node.end; i++) {
    current = current * 128 + (bytes[i] & 127);
    requireFormat(Number.isSafeInteger(current));
    if (bytes[i] < 128) {
      arcs.push(current);
      current = 0;
    }
  }
  requireFormat(bytes[node.end - 1] < 128);
  const first = Math.min(2, Math.floor(arcs[0] / 40));
  return [first, arcs[0] - first * 40, ...arcs.slice(1)].join('.');
}

function keyBits(bytes) {
  const first = bytes.findIndex(byte => byte !== 0);
  requireFormat(first >= 0);
  return (bytes.length - first - 1) * 8 + 32 - Math.clz32(bytes[first]);
}

function readSpki(bytes, node) {
  const [identifier, data, extra] = children(bytes, node, 3);
  requireFormat(!extra && data?.tag === 0x03 && data.end - data.start > 1 && bytes[data.start] === 0);
  const [oid, parameters, third] = children(bytes, identifier, 3);
  requireFormat(!third);
  const type = oidFrom(bytes, oid);
  const info = algorithmFromOid(type);
  if (info.name === 'EC' && parameters?.tag === 0x06) {
    const curve = oidFrom(bytes, parameters);
    info.name = `EC ${curves.get(curve) || curve}`;
  }
  if (info.name === 'RSA' || info.name === 'RSA-PSS') {
    const key = readNode(bytes, data.start + 1, data.end);
    const [modulus, exponent, extraPart] = children(bytes, key, 3);
    requireFormat(key.end === data.end && !extraPart && modulus?.tag === 2 && exponent?.tag === 2);
    info.name += `-${keyBits(bytes.subarray(modulus.start, modulus.end))}`;
  }
  return { ...info, oid: type };
}

function certificateTime(bytes, node) {
  requireFormat(node?.tag === 0x17 || node?.tag === 0x18);
  let value = new TextDecoder().decode(bytes.subarray(node.start, node.end));
  if (node.tag === 0x17) value = `${Number(value.slice(0, 2)) >= 50 ? '19' : '20'}${value}`;
  const match = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/.exec(value);
  requireFormat(match);
  const [, year, month, day, hour, minute, second] = match;
  const iso = `${year}-${month}-${day}T${hour}:${minute}:${second}Z`;
  const date = new Date(iso);
  requireFormat(!Number.isNaN(date.getTime()) && date.toISOString().slice(0, -5) === iso.slice(0, -1));
  return iso;
}

function readPem(kind, body) {
  const bytes = fromBase64(body);
  const root = readNode(bytes, 0);
  requireFormat(root.end === bytes.length);
  if (kind === 'PUBLIC KEY') return { key: readSpki(bytes, root) };
  const [tbs, signature, signatureValue, extra] = children(bytes, root, 4);
  requireFormat(!extra && signatureValue?.tag === 0x03 && signatureValue.end - signatureValue.start > 1);
  const tbsFields = children(bytes, tbs, 7);
  const offset = tbsFields[0]?.tag === 0xa0 ? 1 : 0;
  const [serial, tbsSignature, issuer, validity, subject, spki] = tbsFields.slice(offset);
  requireFormat(serial?.tag === 2 && issuer?.tag === 0x30 && subject?.tag === 0x30);
  const oid = oidFrom(bytes, children(bytes, signature, 2)[0]);
  requireFormat(oid === oidFrom(bytes, children(bytes, tbsSignature, 2)[0]));
  const [start, end, extraTime] = children(bytes, validity, 3);
  requireFormat(!extraTime);
  const validFrom = certificateTime(bytes, start);
  const validTo = certificateTime(bytes, end);
  requireFormat(validFrom <= validTo);
  return { key: readSpki(bytes, spki), signature: { ...algorithmFromOid(oid), oid }, validFrom, validTo };
}

function readSsh(value) {
  const [type, body] = value.split(/\s+/, 2);
  const ec = /^ecdsa-sha2-nistp(256|384|521)$/.exec(type);
  if (type !== 'ssh-ed25519' && type !== 'ssh-rsa' && !ec) {
    throw new Error('支持 PEM CERTIFICATE、PUBLIC KEY，以及 RSA、Ed25519 和 ECDSA OpenSSH 公钥。');
  }
  requireFormat(body);
  const bytes = fromBase64(body);
  const cursor = new DataView(bytes.buffer);
  let offset = 0;
  function part() {
    requireFormat(offset + 4 <= bytes.length);
    const length = cursor.getUint32(offset);
    offset += 4;
    requireFormat(length > 0 && offset + length <= bytes.length);
    const data = bytes.subarray(offset, offset + length);
    offset += length;
    return data;
  }
  const decoder = new TextDecoder();
  requireFormat(decoder.decode(part()) === type);
  let name;
  if (type === 'ssh-ed25519') {
    requireFormat(part().length === 32);
    name = 'Ed25519';
  } else if (type === 'ssh-rsa') {
    keyBits(part());
    name = `RSA-${keyBits(part())}`;
  } else {
    requireFormat(decoder.decode(part()) === `nistp${ec[1]}`);
    const point = part();
    requireFormat(point.length === 2 * Math.ceil(Number(ec[1]) / 8) + 1 && point[0] === 4);
    name = `ECDSA P-${ec[1]}`;
  }
  requireFormat(offset === bytes.length);
  return { key: { name, pq: false }, type };
}

export function inspectPublicKey(input) {
  const value = input.trim();
  if (value.length > 200000) throw new Error('公开材料超出 200,000 字符，请逐张粘贴证书。');
  if (/-----BEGIN [^\r\n-]*PRIVATE KEY-----/.test(value)) {
    throw new Error('检测到私钥。请换成公开证书或公钥。');
  }
  if (!value) throw new Error('请粘贴公开证书或公钥。');
  const block = /-----BEGIN (CERTIFICATE|PUBLIC KEY)-----\s*([a-zA-Z0-9+/=\s]+?)-----END \1-----/g;
  const matches = [...value.matchAll(block)];
  if (matches.length) {
    requireFormat(matches.length <= 8 && !value.replace(block, '').trim());
    requireFormat(matches.length === 1 || matches.every(match => match[1] === 'CERTIFICATE'));
  }
  const entries = matches.length ? matches.map(([, type, body]) => readPem(type, body)) : [readSsh(value)];
  const [first] = entries;
  const name = first.key.name;
  let family = '算法待识别';
  if (first.key.pq) family = '后量子签名公钥';
  else if (/^ML-KEM-/.test(name)) family = '后量子封装公钥';
  else if (first.type || /^(Ed25519|Ed448|RSA-PSS)/.test(name)) family = '传统签名公钥';
  else if (name === 'X25519' || name === 'X448') family = '传统密钥协商公钥';
  else if (/^(RSA-|EC )/.test(name)) family = '传统公钥';
  const detail = first.signature
    ? family + '。证书信任需用目标客户端验证。'
    : family === '传统签名公钥'
      ? '若未来的量子计算机能从公钥恢复私钥，攻击者就能伪造签名。'
      : '实际使用这把公钥的服务待核对。';
  const postQuantum = entries.some(entry => entry.key.pq || entry.signature?.pq);
  const rows = [['公钥算法', first.key.name]];
  if (first.key.oid) rows.push(['公钥 OID', first.key.oid]);
  if (first.type) rows.push(['OpenSSH 类型', first.type]);
  if (first.signature) {
    rows.push(['签发算法', first.signature.name], ['签发算法 OID', first.signature.oid],
      ['有效期开始', formatTime(first.validFrom)], ['有效期截至', formatTime(first.validTo)]);
  }
  return {
    facts: { kind: 'material', leaf: Boolean(first.signature), key: first.key.name, signature: first.signature?.name },
    guide: first.signature ? 'certMaterial' : 'localKey', taskScope: '本地公开材料 · ' + first.key.name,
    state: postQuantum ? ['发现后量子签名算法', 'good'] : ['本地读取', 'blue'],
    title: first.signature ? (entries.length > 1 ? '首张证书公钥 · ' : '证书公钥 · ') + name : name + ' · ' + family,
    detail, rows,
    groups: entries.length > 1 ? [{ title: `输入的证书 · ${entries.length} 张`, records: entries.map((entry, index) => [
      `证书 ${index + 1}`, `公钥 ${entry.key.name} · 签发算法 ${entry.signature.name}`, `截至 ${formatTime(entry.validTo)}`
    ]) }] : [],
    note: first.signature ? '这里读取证书字段。核验信任还需要域名、信任库和实际签名。' : '公钥类型只描述这份材料。'
  };
}
