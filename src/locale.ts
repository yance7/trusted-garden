export type Locale = 'en' | 'zh';
const preference = 'trusted-garden.language';

export function preferredLocale(explicit: string | null, saved: string | null, browser: string): Locale {
  if (explicit === 'zh' || explicit === 'en') return explicit;
  if (saved === 'zh' || saved === 'en') return saved;
  return /^zh(?:-|$)/i.test(browser) ? 'zh' : 'en';
}

let active: Locale = 'en';
export const getLocale = (): Locale => active;
export const localized = (en: string, zh: string) => active === 'zh' ? zh : en;

/** Bilingual leaf elements keep their original, readable HTML when scripts are unavailable. */
export function translateElements(root: ParentNode = document) {
  for (const el of root.querySelectorAll<HTMLElement>('[data-zh]')) {
    el.dataset.en ??= el.textContent ?? '';
    el.textContent = localized(el.dataset.en, el.dataset.zh!);
  }
  for (const el of root.querySelectorAll<HTMLElement>('[data-aria-zh]')) {
    el.dataset.ariaEn ??= el.getAttribute('aria-label') || '';
    el.setAttribute('aria-label', localized(el.dataset.ariaEn, el.dataset.ariaZh!));
  }
  for (const img of root.querySelectorAll<HTMLImageElement>('img[data-alt-zh]')) {
    img.dataset.altEn ??= img.alt;
    img.alt = localized(img.dataset.altEn, img.dataset.altZh!);
  }
}

function applyLanguage(next: Locale) {
  active = next;
  document.documentElement.lang = next === 'zh' ? 'zh-CN' : 'en';
  translateElements();
  const toggle = document.querySelector<HTMLButtonElement>('#gardenLanguage');
  if (toggle) {
    toggle.textContent = localized('中文', 'English');
    toggle.lang = next === 'en' ? 'zh-CN' : 'en';
    toggle.setAttribute('aria-label', localized('切换到中文', 'Switch to English'));
  }
  window.dispatchEvent(new CustomEvent('garden:language', { detail: next }));
}

export function setLocale(next: Locale) {
  try { localStorage.setItem(preference, next); } catch { /* The current page still switches. */ }
  const url = new URL(location.href);
  if (url.searchParams.has('lang')) {
    url.searchParams.set('lang', next);
    history.replaceState(history.state, '', url);
  }
  applyLanguage(next);
}

export function initLocale() {
  let saved: string | null = null;
  try { saved = localStorage.getItem(preference); } catch { /* Storage can be disabled. */ }
  const query = new URLSearchParams(location.search);
  applyLanguage(preferredLocale(query.get('lang'), saved, navigator.language));
  document.querySelector('#gardenLanguage')?.addEventListener('click', () => {
    setLocale(active === 'en' ? 'zh' : 'en');
  });
}
