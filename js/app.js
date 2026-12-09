// The shell: loads the data, routes between the views, keeps the header and the footer in step.
// Routes live in the URL hash so the site works from any folder on any static host.
// The site is read-only (decision S-a): it shows the pictures and the rounds; questions and calls are
// answered on B's questions page, which the header button opens.

import { loadData } from './data.js';
import { store, theme } from './state.js';
import { h, dayTime } from './dom.js';
import { tokenColor } from './ramp.js';
import { forgetThumbs, redrawThumbs } from './thumbs.js';
import { takeKeyFromAddress, saveKey } from './seal.js';
import { QUESTIONS_PAGE } from './config.js';
import now from './views/now.js';
import round from './views/round.js';
import candidate from './views/candidate.js';
import compare from './views/compare.js';
import questions from './views/questions.js';
import history from './views/history.js';
import about from './views/about.js';
import pictures from './views/pictures.js';
import { loadFeed } from './pictures.js';

const VIEWS = { now, pictures, round, candidate, compare, questions, history, about };
const NAV_FOR = { now: 'now', pictures: 'pictures', round: 'round', candidate: 'round', compare: 'round', history: 'history', about: 'about' };

const main = document.getElementById('main');
const $ = (id) => document.getElementById(id);

let data = null;
let leaving = [];
let firstPaint = true;
let navigatedByLink = false;
const scrolls = new Map();

function parseHash() {
  const raw = window.location.hash.replace(/^#\/?/, '');
  const parts = raw.split('/').filter(Boolean).map((p) => {
    try { return decodeURIComponent(p); } catch (e) { return p; }
  });
  const name = parts.shift() || 'now';
  return { name, args: parts };
}

function missing() {
  return {
    title: 'Not found',
    node: h('div', { class: 'page' },
      h('header', { class: 'head' },
        h('p', { class: 'label' }, 'Not found'),
        h('h1', { class: 'h1', tabindex: '-1' }, 'There is nothing at this address'),
        h('p', { class: 'lede' }, 'The link may be from an older version of this site. ', h('a', { href: '#/' }, 'Go to the latest pictures'), '.'))),
  };
}

function crashed(err) {
  return {
    title: 'Something broke',
    node: h('div', { class: 'page' },
      h('header', { class: 'head' },
        h('p', { class: 'label' }, 'Something broke'),
        h('h1', { class: 'h1', tabindex: '-1' }, 'This page could not be drawn'),
        h('p', { class: 'lede' }, 'Reloading usually fixes it.'),
        h('p', { class: 'aside num' }, String(err && err.message ? err.message : err)))),
  };
}

function leave() {
  for (const fn of leaving.splice(0)) {
    try { fn(); } catch (e) { console.error(e); }
  }
  forgetThumbs();
}

function show() {
  const { name, args } = parseHash();
  leave();
  const ctx = {
    data,
    /** Re-run fn whenever a setting changes (fn gets 'theme'). */
    live(fn) { leaving.push(store.subscribe(fn)); },
    /** Run fn when this page is left. */
    onLeave(fn) { leaving.push(fn); },
    redraw: show,
    /** Try a key on the sealed pictures. Resolves true, and draws the page again, when it opens them. */
    async unlock(key) {
      saveKey(key);
      await load();
      const feed = await loadFeed(data, true);
      const ok = feed.sealed.state === 'ok' || data.sealedState === 'ok';
      if (ok) show();
      return ok;
    },
  };
  let view;
  try {
    view = VIEWS[name] ? VIEWS[name](ctx, args) : missing();
    if (!view) view = missing();
  } catch (err) {
    console.error(err);
    leave();
    view = crashed(err);
  }
  document.body.dataset.view = name;
  main.replaceChildren(...[problemStrip(), view.node].filter(Boolean));
  document.title = view.title ? `${view.title} · Mouse review` : 'Mouse review';
  for (const a of document.querySelectorAll('[data-nav]')) {
    if (a.dataset.nav === NAV_FOR[name]) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }

  const key = window.location.hash;
  if (navigatedByLink || firstPaint) window.scrollTo(0, 0);
  else window.scrollTo(0, scrolls.get(key) || 0);
  if (!firstPaint) {
    const heading = main.querySelector('h1[tabindex]');
    if (heading) heading.focus({ preventScroll: true });
  }
  if (view.after) {
    try { view.after(); } catch (e) { console.error(e); }
  }
  navigatedByLink = false;
  firstPaint = false;
  $('sample-flag').hidden = !data.sample;
}

function problemStrip() {
  if (!data || !data.problems.length) return null;
  return h('div', { class: 'notice', role: 'alert' },
    h('p', null, data.problems.join(' ')),
    h('button', { type: 'button', class: 'btn', onClick: () => window.location.reload() }, 'Try again'));
}

function wireShell() {
  // One place says where questions are answered: config.js.
  for (const a of document.querySelectorAll('[data-answer]')) a.href = QUESTIONS_PAGE;

  // In-app links scroll to the top; back and forward return to where you were.
  document.addEventListener('click', (e) => {
    const a = e.target instanceof Element ? e.target.closest('a[href^="#/"]') : null;
    if (a) navigatedByLink = true;
  }, true);
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { scrolls.set(window.location.hash, window.scrollY); ticking = false; });
  }, { passive: true });
  if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';

  $('skip').addEventListener('click', (e) => {
    e.preventDefault();
    const target = main.querySelector('h1[tabindex]') || main;
    target.focus();
    target.scrollIntoView();
  });

  const themeButtons = Array.from(document.querySelectorAll('[data-theme-set]'));
  const paintTheme = () => {
    const cur = theme.get();
    for (const b of themeButtons) b.setAttribute('aria-pressed', String(b.dataset.themeSet === cur));
    const forced = cur !== 'auto';
    for (const m of document.querySelectorAll('meta[name="theme-color"]')) {
      m.setAttribute('content', forced ? tokenColor('--paper') : m.dataset.auto);
    }
  };
  for (const b of themeButtons) b.addEventListener('click', () => theme.set(b.dataset.themeSet));
  paintTheme();

  store.subscribe((why) => {
    if (why !== 'theme') return;
    paintTheme();
    redrawThumbs();
    for (const img of document.querySelectorAll('img[data-themed="1"]')) if (img.retheme) img.retheme();
  });
}

async function load() {
  try {
    data = await loadData();
  } catch (err) {
    console.error(err);
    data = { rounds: [], latest: null, byRef: new Map(), roundById: () => null, sample: false, generated: '', links: [], feed: null, feedSealed: null, sealedState: 'none', problems: ['The site data could not be loaded.'] };
  }
  const stamp = data.generated ? dayTime(data.generated) : '';
  $('foot-updated').textContent = stamp ? `Data written ${stamp}.` : '';
  // Pages that sit next to this one on the same site (the progress pictures on their own page).
  // The pictures are also inside the site (Pictures), so these only get a quiet place in the footer.
  $('foot-links').replaceChildren(...data.links.map((l) => h('a', { href: l.href }, `${l.label}, on their own page`)),
    h('a', { class: 'foot__about', href: '#/about' }, 'How this works'));
  $('foot-links').hidden = false;
  // A copy of the site with no progress feed next to it (a local preview) has no Pictures to show.
  const picturesNav = document.querySelector('.nav [data-nav="pictures"]');
  if (picturesNav) picturesNav.hidden = !data.feed;
  loadFeed(data);          // start fetching the pictures now, so Now and Pictures have them at once
}

async function boot() {
  takeKeyFromAddress();          // a private link carries the key to the sealed pictures after the '#'
  wireShell();
  await load();
  window.addEventListener('hashchange', async () => {
    if (takeKeyFromAddress()) await load();
    show();
  });
  show();
}

boot();
