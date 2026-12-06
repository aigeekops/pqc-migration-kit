import english from './locales/en.json' with { type: 'json' };

export const localeKey = 'pqc.ui.language';
const han = /\p{Script=Han}/u;
const code = (value) =>
  typeof value === 'string' && /^(en|zh)(?:-|$)/i.test(value)
    ? value.toLowerCase().split('-')[0]
    : null;

export function chooseLanguage(urlLanguage, saved, preferred = []) {
  return code(urlLanguage) || code(saved) || preferred.map(code).find(Boolean) || 'en';
}
export function browserLanguage(url = new URL(location.href)) {
  let saved;
  try {
    saved = localStorage.getItem(localeKey);
  } catch {
    /* Preference storage is optional. */
  }
  return chooseLanguage(
    url.searchParams.get('lang'),
    saved,
    navigator.languages || [navigator.language]
  );
}
export function languageUrl(url, language) {
  const result = new URL(url);
  const selected = code(language);
  if (selected) result.searchParams.set('lang', selected);
  return result;
}
export let language = typeof document === 'undefined' ? 'zh' : browserLanguage();
export function useLanguage(value) {
  if (value === 'zh' || value === 'en') language = value;
}

const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const templates = Object.entries(english)
  .filter(([zh]) => /\{\d+\}/.test(zh))
  .map(([zh, en]) => {
    const parts = zh.split(/\{\d+\}/);
    return {
      pattern: new RegExp('^' + parts.map(escape).join('(.+?)') + '$', 'u'),
      fixed: parts.join('').length,
      en
    };
  })
  .sort((a, b) => b.fixed - a.fixed);

function englishText(original, depth) {
  if (!han.test(original) || depth > 8 || original.length > 6000) return original;
  if (Object.hasOwn(english, original)) return english[original];
  const value = original.trim();
  const compact = value.replace(/[ \t\r\n]+/g, ' ');
  if (Object.hasOwn(english, value)) return english[value];
  if (Object.hasOwn(english, compact)) return english[compact];
  const date = /^(\d{4})(?:年|\/)(\d{1,2})(?:月|\/)(\d{1,2})日?\s+([\d:]+)（北京时间）$/.exec(
    value
  );
  if (date)
    return (
      date[1] +
      '-' +
      date[2].padStart(2, '0') +
      '-' +
      date[3].padStart(2, '0') +
      ' ' +
      date[4] +
      ' (UTC+8)'
    );
  const convert = (part) => englishText(part, depth + 1);
  for (const { pattern, en } of templates) {
    const match = pattern.exec(value);
    if (match) return en.replace(/\{(\d+)\}/g, (_, i) => convert(match[Number(i) + 1]));
  }
  for (const [separator, output] of [
    [' · ', ' · '],
    ['  /  ', ' / '],
    ['　', ': '],
    [' → ', ' → '],
    ['、', ', ']
  ]) {
    if (value.includes(separator)) return value.split(separator).map(convert).join(output);
  }
  if (value.includes('。')) {
    const clauses = value
      .split('。')
      .filter(Boolean)
      .map((part) => english[part + '。'] || convert(part));
    return clauses
      .map((part, i) =>
        i < clauses.length - 1 || value.endsWith('。') ? part.replace(/[.]?$/, '.') : part
      )
      .join(' ');
  }
  if (value.includes('，')) return value.split('，').map(convert).join(', ');
  return original;
}

// Values supplied by users or a probe can be bound verbatim, including Chinese names.
export const verbatim = (value) => () => String(value ?? '');
export function translate(value, locale = language) {
  if (typeof value === 'function') return value(locale);
  const original = String(value ?? '');
  return locale === 'en' ? englishText(original, 0) : original;
}
export const message =
  (key, ...args) =>
  (locale) =>
    (locale === 'en' ? english[key] || key : key).replace(/\{(\d+)\}/g, (_, i) =>
      translate(args[i], locale)
    );
