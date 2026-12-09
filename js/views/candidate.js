// Candidate: one design in full. The 3D model, your call, every number against the current best,
// what is worth knowing, what nobody has checked, and the reviewer's verdict.

import { h, route } from '../dom.js';
import { METRICS } from '../metrics.js';
import { lineageText, roundLineup } from '../data.js';
import { metricRows, verdictBlock, figureImage, tag, CALL_WORDS } from '../components.js';
import { QUESTIONS_PAGE, QUESTIONS_WORDS } from '../config.js';
import { makeStage, stageControls } from './stage.js';

function block(label, ...body) {
  return h('section', { class: 'block' }, h('h2', { class: 'label block__label' }, label), body);
}

function list(items) {
  return h('ul', { class: 'bullets' }, items.map((t) => h('li', null, t)));
}

const SURE_WORDS = {
  measured: 'measured', simulated: 'from simulation', estimated: 'an estimate', guess: 'a guess',
};

export default function candidateView(ctx, args) {
  const { data } = ctx;
  const round = data.roundById(args[0]);
  const cand = round ? round.candidates.find((c) => c.id === args[1]) : null;
  if (!cand) return null;

  const base = round.baseline && round.baseline !== cand ? round.baseline : null;
  const isCurrentBest = Boolean(data.latest && data.latest.baseline === cand) || cand.status === 'baseline';
  const lineup = roundLineup(round);
  const tokenOf = (c) => (c.round === round ? c.id : 'best');

  // ---- head
  const tags = h('p', { class: 'head__tags' });
  if (isCurrentBest) tags.append(tag('Current best', 'ink'));
  if (cand.status === 'withdrawn') tags.append(tag('Withdrawn', 'ink'));
  if (cand.decision) tags.append(tag(CALL_WORDS[cand.decision.choice] || cand.decision.choice, 'ink'));
  tags.append(h('span', { class: 'label' }, `${cand.ref} · ${lineageText(data, cand)}${cand.sample ? ' · sample data' : ''}`));

  const head = h('header', { class: 'head' },
    h('p', { class: 'crumb' }, h('a', { href: route('round', round.id) }, 'Back to the round')),
    tags,
    h('h1', { class: 'h1', tabindex: '-1' }, cand.name),
    cand.idea ? h('p', { class: 'lede' }, cand.idea) : null,
    cand.lineage.note && cand.lineage.kind !== 'note' ? h('p', { class: 'aside' }, cand.lineage.note) : null);

  // ---- the model
  const stage = makeStage(ctx, cand, round.view);
  const controls = stageControls(ctx, [stage]);
  const viewCol = h('div', { class: 'cand__view' }, stage.node, controls);

  // On a wide screen the model stays in view while the facts scroll past it, and gives up height
  // to its controls when the window is short. If even a small model would not fit (say, with the
  // stress legend open on a laptop), nothing sticks; the page is then scrolled so the model stays
  // exactly where it was on screen instead of jumping away from the button that was just pressed.
  if ('ResizeObserver' in window) {
    const fit = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const tall = controls.offsetHeight;
      viewCol.style.setProperty('--controls', `${tall}px`);
      const stick = tall + 26 * rem <= window.innerHeight ? 'yes' : 'no';   // 22rem of model, 4rem of air
      if (viewCol.dataset.stick === stick) return;
      const before = viewCol.getBoundingClientRect().top;
      const had = viewCol.dataset.stick;
      viewCol.dataset.stick = stick;
      if (had) window.scrollBy(0, viewCol.getBoundingClientRect().top - before);
    };
    const watcher = new ResizeObserver(fit);
    watcher.observe(controls);
    window.addEventListener('resize', fit);
    ctx.onLeave(() => { watcher.disconnect(); window.removeEventListener('resize', fit); });
  }

  // ---- the facts
  const side = h('div', { class: 'cand__side' });

  if (cand.status === 'withdrawn') {
    side.append(block('Withdrawn', h('p', { class: 'plain' }, cand.notes[0] || 'This one was pulled after it was posted.')));
  } else if (cand.status !== 'baseline') {
    const d = cand.decision;
    side.append(block('Your call', d
      ? h('div', null, h('p', { class: 'plain' }, `${CALL_WORDS[d.choice] || d.choice}${d.date ? `, ${d.date.slice(0, 10)}` : ''}.`),
        d.comment ? h('p', { class: 'reply' }, `You said: “${d.comment}”`) : null,
        d.reply ? h('p', { class: 'plain' }, d.reply) : null)
      : h('p', { class: 'plain' }, 'Calls are made on your questions page. ',
        h('a', { href: QUESTIONS_PAGE, target: '_blank', rel: 'noopener noreferrer' }, QUESTIONS_WORDS), '.')));
  }

  const others = lineup.filter((c) => c !== cand);
  const compareSelect = others.length
    ? h('select', { class: 'select', id: 'cand-compare' },
      h('option', { value: '' }, 'Choose one'),
      others.map((c) => h('option', { value: tokenOf(c) }, c === base ? `${c.name} (current best)` : c.name)))
    : null;
  if (compareSelect) {
    compareSelect.addEventListener('change', () => {
      if (compareSelect.value) window.location.hash = route('compare', round.id, cand.id, compareSelect.value);
    });
  }

  const sources = METRICS.map((def) => {
    const m = cand.metrics[def.key];
    const bits = [def.explain];
    if (m.source) bits.push(`Source: ${m.source}`);
    if (m.sure) bits.push(`This number is ${SURE_WORDS[m.sure] || m.sure}.`);
    if (m.note) bits.push(m.note);
    return h('div', { class: 'gloss' }, h('dt', null, def.label), h('dd', null, bits.join(' ')));
  });

  side.append(block('Numbers',
    base ? h('p', { class: 'aside' }, 'Differences are against ',
      h('a', { href: route('candidate', base.round.id, base.id) }, base.name), ', the current best.') : null,
    metricRows(cand, base),
    cand.metrics.extra.length ? h('dl', { class: 'rows rows--extra' }, cand.metrics.extra.map((e) => h('div', { class: 'row' },
      h('dt', { class: 'row__label' }, e.label),
      h('dd', { class: 'row__value' },
        h('span', { class: `num ${e.value === null && !e.text ? 'row__unknown' : 'row__num'}` }, e.value !== null ? String(e.value) : (e.text || 'unknown')),
        e.unit ? h('span', { class: 'row__unit' }, e.unit) : null)))) : null,
    h('details', { class: 'more' },
      h('summary', null, 'What these numbers mean and where they come from'),
      h('dl', { class: 'glosses' }, sources)),
    compareSelect ? h('label', { class: 'tools__sort', for: 'cand-compare' }, h('span', { class: 'label' }, 'Compare side by side with'), compareSelect) : null));

  const notes = cand.status === 'withdrawn' ? cand.notes.slice(1) : cand.notes;
  if (notes.length) side.append(block('Worth knowing', list(notes)));

  side.append(block('Not verified',
    cand.notVerified.length
      ? [h('p', { class: 'aside' }, 'Nobody has checked these yet.'), list(cand.notVerified)]
      : h('p', { class: 'plain' }, 'Nothing was listed. That means nobody wrote the gaps down, not that there are none.')));

  side.append(block('Review', verdictBlock(cand)));

  if (cand.images.length) {
    side.append(block(cand.images.length === 1 ? 'Drawing' : 'Drawings',
      h('div', { class: 'figs' }, cand.images.map((img) => h('figure', { class: 'fig' },
        figureImage(img, cand.name), img.caption ? h('figcaption', { class: 'aside' }, img.caption) : null)))));
  }

  // ---- previous / next within the round
  const own = round.candidates;
  const i = own.indexOf(cand);
  const prev = i > 0 ? own[i - 1] : null;
  const next = i < own.length - 1 ? own[i + 1] : null;
  const pager = h('nav', { class: 'pager', 'aria-label': 'Other candidates in this round' },
    prev ? h('a', { href: route('candidate', round.id, prev.id) }, h('span', { class: 'label' }, 'Previous'), prev.name) : h('span'),
    next ? h('a', { class: 'pager__next', href: route('candidate', round.id, next.id) }, h('span', { class: 'label' }, 'Next'), next.name) : h('span'));

  const node = h('div', { class: 'page' }, head, h('div', { class: 'cand' }, viewCol, side), pager);
  return { title: cand.name, node };
}
