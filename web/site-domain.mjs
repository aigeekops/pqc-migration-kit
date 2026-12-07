export function normalizeDomain(input) {
  const value = input.trim();
  const error = () => new Error('请输入公开域名或网站网址，例如 example.com。');
  if (!value || value.length > 2048 || /[\s\\]/u.test(value)) throw error();
  let url;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : 'https://' + value);
  } catch {
    throw error();
  }
  const domain = url.hostname.replace(/\.$/, '');
  const validName = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?)$/;
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port ||
      domain.length > 253 || !validName.test(domain) || /\.(localhost|local|internal|test|invalid|example|onion|arpa|home|lan|alt)$/.test(domain)) {
    throw error();
  }
  return domain;
}
