// The shared pieces: a candidate card, the metric blocks, the verdict line. The site is read-only:
// calls on candidates and answers to questions are made on B's questions page.

import { h, day, route } from './dom.js';
import { theme } from './state.js';
import { METRICS, METRIC_BY_KEY, CARD_KEYS, show, delta } from './metrics.js';
import { isBaseline, lineageText } from './data.js';
import { observeThumb } from './thumbs.js';
import { showPicture, keyIn, hasSealed } from './seal.js';

export const CALL_WORDS = { pick: 'Picked', more: 'More like this', reject: 'Rejected' };

export function tag(text, kind) {
  return h('span', { class: `tag${kind ? ` tag--${kind}` : ''}` }, text);
}

/** A small coloured dot that carries meaning; the words next to it always say the same thing. */
export function dot(kind) {
  return h('span', { class: `dot dot--${kind}`, 'aria-hidden': 'true' });
}

// ------------------------------------------------------------------ numbers

function noteFor(def, cand, base, shown) {
  if (shown.flag) return h('span', { class: 'flagged' }, dot('red'), shown.flag);
  const d = base ? delta(def, cand, base) : null;
  if (d) return d.bad ? h('span', { class: 'flagged' }, dot('red'), d.text) : d.text;
  return shown.tail || '';
}

/** One number for a card: label, big value, small unit, and how it compares. */
export function metricBlock(def, cand, base) {
  const shown = show(def, cand, { short: true });
  return h('div', { class: 'metric' },
    h('dt', { class: 'label' }, def.short),
    h('dd', { class: 'metric__value' },
      h('span', { class: `num ${shown.known ? 'metric__num' : 'metric__unknown'}` }, shown.text),
      shown.unit ? h('span', { class: 'metric__unit' }, shown.unit) : null),
    h('dd', { class: 'metric__note' }, noteFor(def, cand, base, shown)));
}

/** All seven numbers as rows, for the candidate page: the name and what to make of it on the left, the number on the right. */
export function metricRows(cand, base) {
  return h('dl', { class: 'rows' }, METRICS.map((def) => {
    const shown = show(def, cand);
    const d = base ? delta(def, cand, base) : null;
    const sub = [];
    if (shown.flag) sub.push(h('span', { class: 'flagged' }, dot('red'), shown.flag));
    const change = d ? (d.bad ? h('span', { class: 'flagged' }, dot('red'), d.text) : h('span', null, d.text)) : null;
    const tail = shown.tail ? h('span', null, shown.tail) : null;
    // "behind the sensor" belongs right under the number it describes; "weakest spot" reads better last
    if (def.key === 'balance_offset_mm') sub.push(tail, change);
    else sub.push(change, tail);
    const lines = sub.filter(Boolean);
    return h('div', { class: 'row' },
      h('dt', { class: 'row__label' }, def.label),
      h('dd', { class: 'row__value' },
        h('span', { class: `num ${shown.known ? 'row__num' : 'row__unknown'}` }, shown.text),
        shown.unit ? h('span', { class: 'row__unit' }, shown.unit) : null),
      lines.length ? h('dd', { class: 'row__sub' }, lines) : null);
  }));
}

// ------------------------------------------------------------------ a candidate card

function thumb(cand, view) {
  const src = cand.preview || cand.model;
  if (src) {
    const canvas = h('canvas', { class: 'thumb', role: 'img', 'aria-label': `${cand.name}, seen from ${view === 'under' ? 'below' : view === 'top' ? 'above' : `the ${view}`}` });
    observeThumb(canvas, src, view);
    return [canvas, h('span', { class: 'thumb__none' }, 'The 3D picture could not be drawn')];
  }
  if (cand.images.length) return figureImage(cand.images[0], cand.name, 'thumb thumb--img');
  return h('span', { class: 'thumb__none thumb__none--show' }, 'No model yet');
}

/** An <img> that follows the theme when a dark version was supplied. */
export function figureImage(img, fallbackAlt, cls) {
  if (img.sealed && !hasSealed(img.url)) {
    return h('span', { class: `sealed-ph ${cls || ''}` }, 'Sealed: this picture shows another maker’s mouse. Your private link opens it.');
  }
  const pick = () => (theme.showing() === 'dark' && img.urlDark ? img.urlDark : img.url);
  const el = h('img', { class: cls || '', alt: img.caption || fallbackAlt || '', loading: 'lazy', decoding: 'async' });
  el.dataset.themed = img.urlDark ? '1' : '';
  el.retheme = () => { const want = pick(); if (el.dataset.file !== want) showPicture(el, want); };
  el.retheme();
  return el;
}

/**
 * opts.round    the round being looked at (the current best may come from an earlier one)
 * opts.sortKey  a metric to make sure is on the card
 * opts.compare  { button(cand) -> element } adds a compare control
 */
export function candidateCard(ctx, cand, opts) {
  const o = opts || {};
  const round = o.round || cand.round;
  const base = round.baseline && round.baseline !== cand ? round.baseline : null;
  const asBaseline = isBaseline(round, cand);
  const href = route('candidate', cand.round.id, cand.id);

  const tags = h('p', { class: 'card__tags' });
  if (asBaseline) tags.append(tag('Current best', 'ink'));
  if (cand.status === 'withdrawn') tags.append(tag('Withdrawn', 'ink'));
  if (cand.decision) tags.append(tag(CALL_WORDS[cand.decision.choice] || cand.decision.choice, 'ink'));
  if (!asBaseline) tags.append(h('span', { class: 'card__from' }, lineageText(ctx.data, cand)));

  // Four numbers are set large; the other three follow as one quiet line, so all seven are on the card.
  // Sorting by one of the quiet three swaps it into the last large slot.
  const numbers = h('dl', { class: 'metrics' });
  const rest = h('p', { class: 'card__rest' });
  const against = asBaseline ? null : base;
  let shownKey = null;
  const setSortKey = (sortKey) => {
    const key = sortKey || '';
    if (key === shownKey) return;
    shownKey = key;
    const keys = CARD_KEYS.slice();
    if (METRIC_BY_KEY[key] && !keys.includes(key)) keys[keys.length - 1] = key;
    numbers.replaceChildren(...keys.map((k) => metricBlock(METRIC_BY_KEY[k], cand, against)));
    rest.replaceChildren(...METRICS.filter((def) => !keys.includes(def.key)).map((def) => {
      const shown = show(def, cand, { short: true });
      const d = against ? delta(def, cand, against) : null;
      const bad = Boolean(shown.flag) || Boolean(d && d.bad);
      return h('span', { class: 'card__rest-item' }, bad ? dot('red') : null, `${def.short} `,
        h('span', { class: shown.known ? 'num' : '' }, shown.text), shown.unit ? ` ${shown.unit}` : '',
        shown.tail ? ` ${shown.tail}` : '', bad && d ? `, ${d.text}` : '');
    }));
  };
  setSortKey(o.sortKey);

  let foot;
  if (cand.status === 'withdrawn') {
    foot = h('p', { class: 'card__plain' }, cand.notes[0] || 'Pulled after it was posted.');
  } else if (asBaseline) {
    foot = h('p', { class: 'card__plain' }, 'What the others are measured against.');
  } else if (cand.decision && cand.decision.reply) {
    foot = h('p', { class: 'card__plain' }, cand.decision.reply);
  } else {
    foot = null;
  }

  const node = h('article', { class: 'card', 'data-ref': cand.ref },
    h('a', { class: 'card__media', href, tabindex: '-1', 'aria-hidden': 'true' }, thumb(cand, round.view)),
    h('div', { class: 'card__head' },
      h('h3', { class: 'card__name' }, h('a', { href }, cand.name)),
      h('span', { class: 'card__id num' }, cand.round === round ? cand.id : cand.ref)),
    tags,
    h('p', { class: 'card__idea' }, cand.idea),       // always present, so the rows of neighbouring cards line up
    numbers,
    rest,
    foot,
    o.compare ? o.compare.button(cand) : null);
  node.setSortKey = setSortKey;
  return node;
}

/** A small picture and a name: one tile of a contact sheet. The whole tile is the link. */
export function miniCard(cand, view) {
  return h('a', { class: 'mini', href: route('candidate', cand.round.id, cand.id) },
    h('span', { class: 'mini__media' }, thumb(cand, view)),
    h('span', { class: 'mini__name' }, cand.name));
}

/** The line about the independent review, with the link to the verdict file in the private repo. */
export function verdictBlock(cand) {
  const v = cand.verdict;
  if (!v || (!v.url && !v.summary)) {
    return h('p', { class: 'plain' }, 'No review is on file for this one.');
  }
  const by = v.by ? v.by.charAt(0).toUpperCase() + v.by.slice(1) : 'The reviewer';
  const passed = !v.result || v.result === 'publish';
  let head = '';
  if (v.url) {
    head = passed
      ? `${by} tried to knock this down${v.date ? ` on ${day(v.date)}` : ''} and let it through.`
      : `${by} reviewed this${v.date ? ` on ${day(v.date)}` : ''}. Verdict: ${v.result}.`;
  }
  return h('div', { class: 'verdict' },
    head ? h('p', null, head) : null,
    v.summary ? h('p', { class: 'plain' }, v.summary) : null,
    v.url ? h('p', null, h('a', { href: v.url, target: '_blank', rel: 'noopener noreferrer' }, 'Read the full verdict'),
      h('span', { class: 'aside' }, ' Opens GitHub. The file is in your private repo.')) : null);
}

/** Paste the private link (or the key) to open the sealed pictures on this device. */
export function keyForm(ctx) {
  const id = `key-${Math.random().toString(36).slice(2, 8)}`;
  const field = h('input', { id, class: 'field field--key', type: 'text', autocomplete: 'off', spellcheck: 'false', placeholder: 'private link or key' });
  const say = h('p', { class: 'aside', role: 'status' });
  const go = h('button', { type: 'submit', class: 'btn' }, 'Open the sealed pictures');
  const form = h('form', { class: 'keyform' },
    h('label', { class: 'label', for: id }, 'Your private link'), field, go, say);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const k = keyIn(field.value);
    if (!k) { say.textContent = 'That is not a private link or a key.'; return; }
    go.disabled = true;
    say.textContent = 'Opening.';
    const ok = await ctx.unlock(k);
    if (!ok && form.isConnected) { go.disabled = false; say.textContent = 'That key does not open the sealed pictures.'; }
  });
  return form;
}
