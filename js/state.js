// The few settings this read-only site keeps in the browser: the light/dark choice. (Calls on candidates
// and answers to questions are made on B's questions page; this site keeps no drafts.)

import { THEME_KEY, OLD_KEYS } from './config.js';

const subs = new Set();

function tell(why) {
  for (const fn of Array.from(subs)) {
    try { fn(why); } catch (e) { console.error(e); }
  }
}

export const store = {
  /** fn gets 'theme' when the colours change. Returns the way to stop listening. */
  subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
};

/** Drafts and a GitHub token left in this browser by the old version of the site, which could send. */
export const leftovers = {
  any() {
    try { return OLD_KEYS.some((k) => window.localStorage.getItem(k) !== null); } catch (e) { return false; }
  },
  forget() {
    try { for (const k of OLD_KEYS) window.localStorage.removeItem(k); } catch (e) { /* nothing to remove */ }
  },
};

// ---- theme ----
export const theme = {
  get() {
    try {
      const t = window.localStorage.getItem(THEME_KEY);
      return t === 'light' || t === 'dark' ? t : 'auto';
    } catch (e) { return 'auto'; }
  },
  set(value) {
    const root = document.documentElement;
    if (value === 'light' || value === 'dark') root.setAttribute('data-theme', value);
    else root.removeAttribute('data-theme');
    try {
      if (value === 'light' || value === 'dark') window.localStorage.setItem(THEME_KEY, value);
      else window.localStorage.removeItem(THEME_KEY);
    } catch (e) { /* not saved, still applied */ }
    tell('theme');
  },
  /** The theme actually showing right now. */
  showing() {
    const forced = document.documentElement.getAttribute('data-theme');
    if (forced === 'light' || forced === 'dark') return forced;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  },
};

if (window.matchMedia) {
  const mq = window.matchMedia('(prefers-color-scheme: dark)');
  const onChange = () => tell('theme');
  if (mq.addEventListener) mq.addEventListener('change', onChange);
}
