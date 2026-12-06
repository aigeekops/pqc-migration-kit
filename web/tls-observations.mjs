import catalog from './standards.mjs';

const groupName = value => typeof value === 'string' && /^[\w -]{1,64}$/.test(value) ? value.trim() : '';
const versions = { tls10: 'TLSv1.0', tls11: 'TLSv1.1', tls12: 'TLSv1.2', tls13: 'TLSv1.3' };
const wireVersion = value => value === 'TLSv1' ? 'TLSv1.0' : value;
export const staticRsaCipher = value => typeof value === 'string' && /^TLS_RSA_WITH_[A-Z0-9_]{1,70}$/.test(value);
export const isHybridGroup = value => typeof value === 'string' && Object.keys(catalog.hybridGroups).some(name => name.toLowerCase() === value.toLowerCase());

export function nodeAddress(value) {
  if (typeof value !== 'string' || !value) return null;
  const ip = value.startsWith('[') && value.endsWith(']') ? value.slice(1, -1) : value;
  if (!ip.includes(':')) return /^\d+\.\d+\.\d+\.\d+$/.test(ip) &&
    ip.split('.').every(part => String(Number(part)) === part && Number(part) <= 255) ? ip : null;
  if (!/^[\da-f:.]+$/i.test(ip)) return null;
  try { return new URL('https://[' + ip + ']').hostname.slice(1, -1); }
  catch { return null; }
}

export function handshakeGroups(raw) {
  const reported = groupName(raw.keyExchangeGroup);
  const retry = raw.helloRetryRequest === true;
  const stage = retry ? 'HelloRetryRequest' : raw.helloRetryRequest === false ? 'ServerHello' : null;
  const source = raw.keyExchangeGroupSource;
  const direct = raw.tlsVersion === 'TLSv1.3' && stage &&
    source === (retry ? 'hello-retry-request' : 'server-hello');
  // The v1 public API may fill both its group name and numeric ID from a second connection.
  return {
    stage,
    group: direct ? reported : '',
    reportedGroup: !direct && source !== 'certificate-connection' ? reported : '',
    certificateGroup: raw.certificatesAvailable === false ? '' :
      groupName(raw.certificateConnectionGroup) || (source === 'certificate-connection' ? reported : ''),
    groupSource: direct && reported ? source : reported && source !== 'certificate-connection' ? 'unattributed' : null
  };
}

export const legacyLabels = {
  accepted: '本次请求被接受',
  protocol_version: '收到协议版本拒绝',
  no_shared_cipher: '服务端确认没有共同套件',
  handshake_failure: '未测定（握手失败，原因未明）',
  certificate_error: '收到证书校验错误',
  client_unavailable: '采集端无法发起该版本的握手',
  attempted: '已尝试，接口未返回单项结果',
  not_negotiated: '本轮未协商成功，接口未返回原因',
  reset: '未测定（连接重置）',
  closed: '未测定（连接提前关闭）',
  timeout: '未测定（超时）',
  unconfirmed: '未测定（接口未提供拒绝原因）',
  inconclusive: '未测定',
  unreported: '未提供逐项证据'
};

function attemptResult(attempt, version, rsa = false) {
  if (!attempt) return null;
  if (attempt.outcome === 'server-hello') {
    return wireVersion(attempt.version) === version && (!rsa || staticRsaCipher(attempt.cipher)) ? 'accepted' : 'inconclusive';
  }
  if (attempt.outcome === 'no_shared_cipher' && !rsa) return 'inconclusive';
  return ['protocol_version', 'no_shared_cipher', 'handshake_failure', 'reset', 'closed', 'timeout', 'certificate_error', 'client_unavailable'].includes(attempt.outcome)
    ? attempt.outcome : 'inconclusive';
}

export function legacyEvidence(raw) {
  const attempts = raw.legacyProbes || {};
  const rsaAttempt = attempts.staticRsa;
  const rsaCipher = rsaAttempt ? rsaAttempt.cipher : raw.rsaKeyExchangeCipher;
  let rsaStatus = attemptResult(rsaAttempt, versions.tls12, true);
  if (!rsaStatus) {
    if (raw.acceptsRsaKeyExchange === 'accepted' && staticRsaCipher(rsaCipher)) rsaStatus = 'accepted';
    else if (raw.acceptsRsaKeyExchange === 'rejected') rsaStatus = 'unconfirmed';
    else rsaStatus = raw.acceptsRsaKeyExchange ? 'inconclusive' : 'unreported';
  }
  const facts = { rsaStatus };
  if (rsaStatus === 'accepted') facts.rsaCipher = rsaCipher;
  const minimum = wireVersion(raw.minTlsVersion);
  for (const [key, version] of Object.entries(versions)) {
    const direct = attemptResult(attempts[key], version);
    const selected = raw.helloRetryRequest === false && wireVersion(raw.tlsVersion) === version;
    if (direct === 'accepted' || selected || (key === 'tls12' && rsaStatus === 'accepted')) facts[key] = 'accepted';
    else if (direct) facts[key] = direct;
    else if (minimum === version && !(key === 'tls13' && raw.helloRetryRequest === true)) facts[key] = 'accepted';
    else if (key !== 'tls13' && raw.probeContract === 'ismywebsitepostquantum-v1') {
      // The v1 implementation attempts all three versions. A known higher minimum rules out
      // an accepted lower offer, but resets and TLS alerts are indistinguishable in its API.
      facts[key] = Object.values(versions).includes(minimum) && version < minimum ? 'not_negotiated' : 'attempted';
    } else facts[key] = 'unreported';
  }
  facts.minTlsVersion = Object.entries(versions).find(([key]) => facts[key] === 'accepted')?.[1];
  return facts;
}

export const hasLegacyExposure = facts =>
  facts.tls10 === 'accepted' || facts.tls11 === 'accepted' || facts.rsaStatus === 'accepted';

export function compatibilityRegressions(before, after) {
  return ['tls10', 'tls11', 'rsaStatus'].filter(key => after[key] === 'accepted' &&
    (before[key] === 'protocol_version' || (key === 'rsaStatus' && before[key] === 'no_shared_cipher')));
}

export function forcedHandshakeVerified(facts) {
  const offered = typeof facts.offeredGroup === 'string' ? facts.offeredGroup.toLowerCase() : '';
  return facts.method === 'forced' && facts.protocol === 'TLSv1.3' && facts.stage === 'Finished' &&
    facts.trusted === true && typeof facts.group === 'string' && offered === facts.group.toLowerCase() &&
    isHybridGroup(offered);
}

export function defaultRequestVerified(facts) {
  const hybrid = isHybridGroup(facts.group);
  return facts.method === 'default' && facts.stage === 'Finished' && Boolean(groupName(facts.group)) &&
    Object.values(versions).includes(wireVersion(facts.protocol)) && (!hybrid || facts.protocol === 'TLSv1.3') && facts.trusted === true &&
    facts.success === true && Number.isInteger(facts.httpStatus) && facts.httpStatus >= 200 && facts.httpStatus < 400;
}
