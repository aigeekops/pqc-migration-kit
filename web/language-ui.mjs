import {
  browserLanguage,
  language,
  languageUrl,
  localeKey,
  translate,
  useLanguage
} from './i18n.mjs';

const texts = new WeakMap(),
  attributes = new WeakMap();
const boundAttrs = ['aria-label', 'placeholder', 'title', 'content'];
function staticValue(value) {
  const parts = /^(\s*)([\s\S]*?)(\s*)$/.exec(value);
  return (locale) => parts[1] + translate(parts[2].replace(/\s+/g, ' '), locale) + parts[3];
}
function bindText(text, value) {
  texts.set(text, value);
  text.data = translate(value);
}
export function writeText(element, value) {
  const text = document.createTextNode('');
  bindText(text, value);
  element.replaceChildren(text);
}
export function writeAttribute(element, name, value) {
  let values = attributes.get(element);
  if (!values) {
    values = new Map();
    attributes.set(element, values);
  }
  values.set(name, value);
  element.setAttribute(name, translate(value));
}
export function optionLabel(value, id) {
  const option = new Option('', id);
  writeText(option, value);
  return option;
}
function visitText(callback) {
  const tree = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
  while (tree.nextNode()) callback(tree.currentNode);
}
function controls() {
  document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en';
  for (const button of document.querySelectorAll('[data-language]'))
    button.setAttribute('aria-pressed', String(button.dataset.language === language));
}
export function refreshLanguage(next) {
  if (next === language) return;
  useLanguage(next);
  visitText((text) => {
    if (texts.has(text)) text.data = translate(texts.get(text));
  });
  for (const el of document.querySelectorAll(
    '[aria-label],[placeholder],[title],meta[name="description"]'
  ))
    for (const [name, value] of attributes.get(el) || []) el.setAttribute(name, translate(value));
  controls();
  window.dispatchEvent(new Event('pqc:language'));
}

if (typeof document !== 'undefined') {
  visitText((text) => {
    if (
      !text.parentElement?.closest('script,style,textarea,[translate="no"]') &&
      /\p{Script=Han}/u.test(text.data)
    )
      bindText(text, staticValue(text.data));
  });
  for (const el of document.querySelectorAll(
    '[aria-label],[placeholder],[title],meta[name="description"]'
  )) {
    if (el.closest('[translate="no"]')) continue;
    for (const attr of boundAttrs) {
      const value = el.getAttribute(attr);
      if (value && /\p{Script=Han}/u.test(value)) writeAttribute(el, attr, staticValue(value));
    }
  }
  controls();
  for (const button of document.querySelectorAll('[data-language]'))
    button.addEventListener('click', () => {
      const next = button.dataset.language;
      try {
        localStorage.setItem(localeKey, next);
      } catch {
        /* Continue in this tab. */
      }
      history.replaceState(history.state, '', languageUrl(location.href, next));
      refreshLanguage(next);
    });
  window.addEventListener('popstate', () => refreshLanguage(browserLanguage()));
}
