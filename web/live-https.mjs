import { validTime } from './reports.mjs';
import { nodeAddress } from './tls-observations.mjs';

export const liveReasons = {
  not_enrolled: '该域名未接入站方授权的实时探针。此次未向网站发起默认 HTTPS 请求。',
  not_configured: '本站尚未配置该域名的实时 HTTPS 探针。',
  private_address: '域名解析到了非公网地址，探针已停止访问。',
  dns: '探针未能将域名解析为可访问的公网地址。',
  certificate: '客户端未通过网站证书校验，未发送 HTTP 请求。',
  tls: '客户端和网站未能完成 TLS 握手。',
  timeout: '等待网站响应超时。',
  connection: '探针未能连接到网站的 HTTPS 入口。',
  rate_limit: '实时探针请求过于频繁，请稍后重试。',
  no_response: '握手已完成，客户端未取得有效的 HTTP 状态行。',
  service_error: '实时探针服务未能处理这次检查。',
  network: '当前网络无法连接实时探针服务。',
  invalid_record: '探针返回的记录与本次请求不匹配，已忽略。',
  no_group: 'TLS 客户端未返回这条连接的协商密钥组。'
};

const safeLabel = value => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9 _./()-]{0,79}$/.test(value) ? value : null;
const failures = new Set(['private_address', 'dns', 'certificate', 'tls', 'timeout', 'connection', 'rate_limit', 'service_error']);

export function validateLiveRecord(data, domain, requestId, now = Date.now()) {
  if (data?.schema !== 1 || data.domain !== domain || data.requestId !== requestId ||
      !validTime(data.observedAt) || Math.abs(now - Date.parse(data.observedAt)) > 120000 ||
      data.client !== 'Go crypto/tls' || data.method !== 'GET' || data.path !== '/') return { error: 'invalid_record' };
  const metadata = { requestId, domain, observedAt: data.observedAt, client: data.client, ip: nodeAddress(data.ip) };
  if (failures.has(data.error)) return { ...metadata, error: data.error };
  const protocol = typeof data.protocol === 'string' && /^TLS[ v]?1(?:\.[0-3])?$/.test(data.protocol) ?
    data.protocol.replace(/^TLS[ v]?/, 'TLS ') : null;
  const httpStatus = Number.isInteger(data.httpStatus) && data.httpStatus >= 100 && data.httpStatus <= 599 ? data.httpStatus : null;
  const httpReason = ['no_response', 'timeout'].includes(data.httpReason) ? data.httpReason : null;
  const group = safeLabel(data.group);
  if (!protocol || data.error || (httpStatus ? httpReason || !['http/1.1', 'http/1.0'].includes(data.httpVersion) : !httpReason) ||
      (data.tlsReason && (data.tlsReason !== 'no_group' || group))) return { error: 'invalid_record' };
  return { ...metadata, protocol, group, cipher: safeLabel(data.cipher),
    httpVersion: httpStatus ? data.httpVersion : null, httpStatus, httpReason, tlsReason: group ? null : 'no_group' };
}

export async function readLiveHttps(domain, endpoint, parentSignal) {
  const requestId = crypto.randomUUID();
  const deadline = AbortSignal.timeout(20000);
  const signal = AbortSignal.any([parentSignal, deadline]);
  try {
    // Each enrolled endpoint has a fixed destination. No target, path or credentials are transmitted.
    const response = await fetch(endpoint, { method: 'POST', signal, credentials: 'omit', cache: 'no-store',
      redirect: 'error', referrerPolicy: 'no-referrer', headers: { 'X-PQC-Run': requestId } });
    if (response.status === 429) return { error: 'rate_limit' };
    if (!response.ok) return { error: 'service_error' };
    let data;
    try { data = await response.json(); } catch { return { error: 'invalid_record' }; }
    const serverTime = Date.parse(response.headers.get('date'));
    return validateLiveRecord(data, domain, requestId, Number.isFinite(serverTime) ? serverTime : Date.now());
  } catch (error) {
    if (parentSignal.aborted) throw error;
    return { error: deadline.aborted ? 'timeout' : 'network' };
  }
}
