import { collectedEvidence } from './site-collection.mjs';
import { readLiveHttps } from './live-https.mjs';

export function publicProbeUrl(value) {
  if (value == null || value === '') return null;
  let url;
  try {
    if (typeof value !== 'string') throw new Error();
    url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
      throw new Error();
    }
  } catch {
    throw new Error('探针地址需要完整的 HTTPS 接口地址，须省略凭据、查询参数和片段。');
  }
  return url;
}

async function settings(signal) {
  const config = new URL('./probe-config.json', import.meta.url);
  const options = { signal, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-cache' };
  let response;
  try {
    response = await fetch(config, options);
  } catch {
    throw new Error('暂时无法读取网站的探针配置，请稍后重试。');
  }
  if (response.ok) {
    try { return await response.json(); }
    catch { throw new Error('网站的探针配置格式有误，请联系站点维护者。'); }
  } else if (response.status !== 404) {
    throw new Error('无法读取网站的探针配置，请联系站点维护者。');
  }
  return {};
}

function publicRequest(domain, config) {
  const url = publicProbeUrl(config.tlsProbeUrl);
  if (!url) throw new Error('本站尚未配置公网 TLS 探针。可先试用本页样例，或导入自己的材料。');
  url.searchParams.set('domain', domain);
  return url;
}

export async function websiteProbeRequest(domain, signal) {
  return publicRequest(domain, await settings(signal));
}

export async function websiteReport(domain, signal, read, time = Date.now()) {
  const config = await settings(signal);
  return readSupplement(domain, signal, read, config, time);
}

async function readSupplement(domain, signal, read, config, time) {
  let archived;
  if (config.measuredDomain === domain) {
    try {
      const url = new URL('./measurements/site.json', import.meta.url);
      const report = await read(url, signal, 'no-cache');
      const age = time - Date.parse(report.scannedAt);
      if (report.domain === domain && collectedEvidence(report) && age >= -60000) {
        report.publication = url.href;
        if (age <= 36 * 3600000) return report;
        archived = report;
      }
    } catch (error) { if (signal.aborted) throw error; }
  }
  try {
    const url = publicRequest(domain, config);
    const report = await read(url, signal, 'no-cache');
    if (report?.domain?.toLowerCase() !== domain || !report.raw ||
        typeof report.raw !== 'object' || Array.isArray(report.raw)) throw new Error('探针未取得对应域名的报告。');
    delete report.imported;
    delete report.publication;
    delete report.stale;
    if (url.origin === 'https://ismywebsitepostquantum.vercel.app' && url.pathname === '/api/v1/check') {
      report.raw.probeContract = 'ismywebsitepostquantum-v1';
    }
    return report;
  } catch (error) {
    if (!archived || signal.aborted) throw error;
    archived.stale = true;
    return archived;
  }
}

export async function checkWebsite(domain, signal, read) {
  const config = await settings(signal);
  const enrolled = domain === config.measuredDomain;
  let measured = { error: enrolled ? 'not_configured' : 'not_enrolled' };
  if (enrolled) {
    try {
      const endpoint = publicProbeUrl(config.liveProbeUrl);
      if (endpoint) measured = readLiveHttps(domain, endpoint, signal);
    } catch { /* Keep the supplemental result when the live endpoint is misconfigured. */ }
  }
  const deadline = AbortSignal.timeout(16000);
  const supplement = readSupplement(domain, AbortSignal.any([signal, deadline]), read, config, Date.now())
    .catch(error => ({ domain, raw: {}, chain: [], supplementError: deadline.aborted ? '查询超时，请重试。' : error.message }));
  const [report, live] = await Promise.all([supplement, measured]);
  signal.throwIfAborted();
  return { ...report, live };
}
