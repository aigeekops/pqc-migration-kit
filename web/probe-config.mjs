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

export async function websiteProbeRequest(domain, signal) {
  const config = new URL('./probe-config.json', import.meta.url);
  const options = { signal, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-cache' };
  let response;
  try {
    response = await fetch(config, options);
  } catch {
    throw new Error('暂时无法读取网站的探针配置，请稍后重试。');
  }
  let value = null;
  if (response.ok) {
    try { value = (await response.json()).tlsProbeUrl; }
    catch { throw new Error('网站的探针配置格式有误，请联系站点维护者。'); }
  } else if (response.status !== 404) {
    throw new Error('无法读取网站的探针配置，请联系站点维护者。');
  }
  const url = publicProbeUrl(value);
  if (!url) throw new Error('本站尚未配置公网 TLS 探针。可先试用本页样例，或导入自己的材料。');
  url.searchParams.set('domain', domain);
  return url;
}
