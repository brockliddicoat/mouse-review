// Pictures: the progress feed, newest first, inside the site. Every step of the work posts a picture
// with an honest label (sketch, not reviewed yet, smoke test, reviewed). Pictures of our own work and of
// the user's own design are open to anyone; pictures that show other makers' mice are sealed and open
// only with the private link (decision S-a). Read-only: comments go to the questions page.

import { h, plural } from '../dom.js';
import { loadFeed, lazyPictures, showFeedPicture, pictureWhen } from '../pictures.js';
import { keyForm } from '../components.js';

let chosenArea = '';       // the area picked in the chips, kept while you move around the site

const SAY = {
  failed: 'The pictures could not be loaded just now.',
  none: 'No pictures have been posted next to this copy of the site yet.',
};

const SEALED_SAY = {
  nokey: 'They open on a device that has opened your private link once.',
  badkey: 'The key saved on this device does not open them. Open your private link again.',
  nocrypto: 'Browsers only open sealed pictures over a secure connection. Open the site from its https address.',
  failed: 'They could not be loaded just now.',
};

/** Full screen, fitted to the screen; a tap shows it at full size. Esc or Close goes back. */
function zoom(src, label, back) {
  const img = h('img', { class: 'zoom__img', src, alt: label });
  const close = h('button', { type: 'button', class: 'btn zoom__close' }, 'Close');
  const hint = h('span', { class: 'zoom__hint' }, 'Tap the picture for full size');
  const box = h('div', { class: 'zoom', role: 'dialog', 'aria-modal': 'true', 'aria-label': label },
    h('div', { class: 'zoom__bar' }, h('span', { class: 'zoom__title' }, label), hint, close),
    h('div', { class: 'zoom__scroll' }, img));
  const done = () => {
    if (!box.isConnected) return;
    box.remove();
    document.removeEventListener('keydown', onKey, true);
    document.body.classList.remove('has-zoom');
    if (back && back.isConnected) back.focus({ preventScroll: true });
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); done(); }
    else if (e.key === 'Tab') { e.preventDefault(); close.focus(); }      // the one control in the dialog
  };
  img.addEventListener('click', () => {
    const full = box.classList.toggle('zoom--full');
    hint.textContent = full ? 'Tap the picture to fit it' : 'Tap the picture for full size';
  });
  close.addEventListener('click', done);
  document.addEventListener('keydown', onKey, true);
  document.body.append(box);
  document.body.classList.add('has-zoom');
  close.focus({ preventScroll: true });
  return done;
}

function entryNode(entry, lazy, base, onZoom) {
  const n = entry.images.length;
  const imgs = entry.images.map((im, i) => {
    const label = n > 1 ? `${entry.title}, picture ${i + 1} of ${n}` : entry.title;
    const img = h('img', { alt: label, width: String(im.w), height: String(im.h) });
    img.want = im;
    img.style.aspectRatio = `${im.w} / ${im.h}`;           // the room it needs, before it is opened
    const btn = h('button', { type: 'button', class: 'pic__img', 'aria-label': `${label}: open it full screen` },
      img, h('span', { class: 'pic__fail' }, 'This picture could not be opened.'));
    btn.addEventListener('click', async () => {
      const src = (img.dataset.state === 'ready' && img.src) || await showFeedPicture(img, im, base);
      if (src) onZoom(zoom(src, label, btn));
    });
    lazy.watch(img);
    return btn;
  });
  const by = entry.by ? `account ${entry.by}` : '';
  return h('article', { class: 'pic', id: `picture-${entry.id}`, dataset: { area: entry.area } },
    h('p', { class: 'pic__meta' },
      h('span', { class: 'label' }, [entry.area, pictureWhen(entry.time), by].filter(Boolean).join(' · ')),
      entry.sealed ? h('span', { class: 'tag tag--sealed', title: 'Shows another maker’s mouse: only your private link opens it' }, 'Sealed') : null,
      entry.statusWords ? h('span', { class: 'tag tag--ink' }, entry.statusWords) : null),
    h('h2', { class: 'pic__title' }, entry.title),
    entry.caption ? h('p', { class: 'pic__caption' }, entry.caption) : null,
    n ? h('div', { class: `pic__imgs pic__imgs--${Math.min(n, 3)}` }, imgs) : null);
}

/** One line about the sealed posts, with a way in when this device has no key yet. */
export function sealedNote(ctx, sealed) {
  if (!sealed || !sealed.count || sealed.state === 'ok' || sealed.state === 'none') return null;
  const words = `${plural(sealed.count, 'more post')} ${sealed.count === 1 ? 'is' : 'are'} sealed: ${sealed.count === 1 ? 'it shows' : 'they show'} other makers’ mice. `;
  return h('details', { class: 'sealed-note' },
    h('summary', null, words.trim()),
    h('p', { class: 'plain' }, SEALED_SAY[sealed.state] || ''),
    sealed.state === 'nokey' || sealed.state === 'badkey' ? keyForm(ctx) : null);
}

export default function picturesView(ctx, args) {
  const { data } = ctx;
  const title = h('h1', { class: 'h1', tabindex: '-1' }, 'Pictures');
  const lede = h('p', { class: 'lede' }, 'Opening the pictures.');
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Which pictures' });
  const list = h('div', { class: 'pics' });
  const note = h('div');
  const again = h('button', { type: 'button', class: 'btn' }, 'Check for new pictures');
  const tools = h('div', { class: 'pics__tools', hidden: true }, chips);
  const againRow = h('p', { class: 'pics__again', hidden: true }, again);
  let lazy = { watch() {}, stop() {} };
  let closeZoom = null;
  let left = false;
  ctx.onLeave(() => { left = true; lazy.stop(); if (closeZoom) closeZoom(); });

  function filter(entries) {
    for (const el of list.children) el.hidden = Boolean(chosenArea) && el.dataset.area !== chosenArea;
    for (const b of chips.children) b.setAttribute('aria-pressed', String((b.dataset.area || '') === chosenArea));
    const shown = chosenArea ? entries.filter((e) => e.area === chosenArea).length : entries.length;
    lede.textContent = `${chosenArea ? `${plural(shown, 'post')} in ${chosenArea}, of ${entries.length}` : plural(entries.length, 'picture post')}, newest first. `
      + 'A sketch is a plan drawn before any CAD; “not reviewed yet” means made but not yet checked by a reviewer. Tap a picture to see it full screen.';
  }

  function paint(feed) {
    if (left) return;              // the page was left while the pictures were still on their way
    lazy.stop();
    note.replaceChildren(...[sealedNote(ctx, feed.sealed)].filter(Boolean));
    if (feed.state !== 'ok') {
      title.textContent = 'Pictures';
      lede.textContent = SAY[feed.state] || SAY.failed;
      tools.hidden = true;
      againRow.hidden = feed.state !== 'failed';
      chips.replaceChildren();
      list.replaceChildren();
      return;
    }
    lazy = lazyPictures(feed.base);
    const areas = [...new Set(feed.entries.map((e) => e.area))];
    const target = args[0] ? feed.entries.find((e) => e.id === args[0]) : null;
    if ((target && chosenArea && target.area !== chosenArea) || !areas.includes(chosenArea)) chosenArea = '';
    title.textContent = 'Progress, in pictures';
    chips.replaceChildren(...['', ...areas].map((a) => {
      const b = h('button', { type: 'button', class: 'chip', dataset: { area: a } }, a || 'Everything');
      b.addEventListener('click', () => { chosenArea = a; filter(feed.entries); });
      return b;
    }));
    tools.hidden = areas.length < 2;          // one area only: nothing to choose between
    againRow.hidden = false;
    list.replaceChildren(...feed.entries.map((e) => entryNode(e, lazy, feed.base, (fn) => { closeZoom = fn; })));
    filter(feed.entries);
    if (target) {
      const el = document.getElementById(`picture-${target.id}`);
      if (el) requestAnimationFrame(() => el.scrollIntoView({ block: 'start' }));
    }
  }

  again.addEventListener('click', async () => {
    again.disabled = true;
    again.textContent = 'Checking';
    const feed = await loadFeed(data, true);
    args = [];
    paint(feed);
    again.disabled = false;
    again.textContent = 'Check for new pictures';
  });

  const node = h('div', { class: 'page' },
    h('header', { class: 'head' }, h('p', { class: 'label' }, 'Pictures'), title, lede, note),
    h('section', { class: 'section section--flat' }, tools, list, againRow));

  loadFeed(data).then(paint);
  return { title: 'Pictures', node };
}
