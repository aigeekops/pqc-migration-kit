import { languageUrl } from './i18n.mjs';
import { normalizeDomain } from './evidence.mjs';

export const appBase = new URL('.', import.meta.url);
export const sampleDomain = 'board-shop.example';

export function reportDomain(value) {
  if (typeof value !== 'string' || /[\/\\:@?#\s%]/u.test(value)) return null;
  const name = value.toLowerCase().replace(/\.$/, '');
  if (name === sampleDomain) return name;
  try {
    return normalizeDomain(name);
  } catch {
    return null;
  }
}

export function reportUrl(
  domain,
  base = appBase,
  locale = typeof location === 'undefined' ? null : new URL(location.href).searchParams.get('lang')
) {
  const name = reportDomain(domain);
  if (!name) throw new Error('报告链接需要有效的公开域名。');
  return languageUrl(new URL(name, base), locale);
}

export function domainInUrl(url, base = appBase) {
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return null;
  if (url.hash === '#/https/example') return sampleDomain;
  if (url.hash) return null;
  const path = url.pathname.slice(base.pathname.length).replace(/\/$/, '');
  if (path === '404.html') return null;
  if (!path || path === 'index.html') return reportDomain(url.searchParams.get('site'));
  if (path.includes('/')) return null;
  try {
    return reportDomain(decodeURIComponent(path));
  } catch {
    return null;
  }
}
