// Round: every candidate of one round as a grid of cards. Sort by any number, pick two to compare.

import { h, day, plural, route } from '../dom.js';
import { METRICS, METRIC_BY_KEY, compare as byMetric, show, bestOf } from '../metrics.js';
import { roundLineup, isBaseline } from '../data.js';
import { candidateCard, CALL_WORDS } from '../components.js';
import { QUESTIONS_PAGE, QUESTIONS_WORDS } from '../config.js';

const SORT_WORDS = {
  mass_g: 'lightest first',
  palm_stiffness_n_mm: 'stiffest first',
  side_stiffness_n_mm: 'stiffest first',
  min_safety_factor: 'strongest first',
  balance_offset_mm: 'closest to the sensor first',
  print_confidence: 'surest first',
  support_mass_g: 'least first',
};

const memory = new Map();   // round id -> { sort }, kept while the tab is open

function noRounds() {
  return {
    title: 'Round',
    node: h('div', { class: 'page' },
      h('header', { class: 'head' },
        h('p', { class: 'label' }, 'Round'),
        h('h1', { class: 'h1', tabindex: '-1' }, 'No round yet'),
        h('p', { class: 'lede' }, 'Designs only appear here after they have been simulated and an independent review has failed to knock them down. '
          + 'Until then, the work shows up in the pictures.'),
        h('p', { class: 'head__links' }, h('a', { class: 'btn', href: '#/pictures' }, 'See the pictures'),
          h('a', { class: 'btn btn--quiet btn--answer', href: QUESTIONS_PAGE, target: '_blank', rel: 'noopener noreferrer' }, QUESTIONS_WORDS)))),
  };
}

export default function roundView(ctx, args) {
  const { data } = ctx;
  if (!data.rounds.length) return noRounds();
  const round = args[0] ? data.roundById(args[0]) : data.latest;
  if (!round) return null;

  const mem = memory.get(round.id) || { sort: '' };
  memory.set(round.id, mem);
  const lineup = roundLineup(round);
  const base = round.baseline;
  const tokenOf = (c) => (c.round === round ? c.id : 'best');

  // ---- compare: tap one card, then another
  let chosen = null;
  const compareButtons = new Map();
  const paintCompare = () => {
    for (const [cand, b] of compareButtons) {
      if (!chosen) b.textContent = 'Compare with another';
      else if (chosen === cand) b.textContent = 'Comparing. Now choose the other one, or tap here to cancel';
      else b.textContent = `Compare with ${chosen.name}`;
      b.setAttribute('aria-pressed', String(chosen === cand));
    }
  };
  const pickCompare = (cand) => {
    if (chosen === cand) { chosen = null; paintCompare(); return; }
    if (!chosen) { chosen = cand; paintCompare(); return; }
    window.location.hash = route('compare', round.id, tokenOf(chosen), tokenOf(cand));
  };
  const compare = lineup.length > 1 ? {
    button(cand) {
      const b = h('button', { type: 'button', class: 'link card__compare', onClick: () => pickCompare(cand) });
      compareButtons.set(cand, b);
      return b;
    },
  } : null;

  // ---- cards
  const cards = new Map(lineup.map((c) => [c, candidateCard(ctx, c, { round, sortKey: mem.sort, compare })]));
  const grid = h('div', { class: 'cards' });
  paintCompare();

  // ---- sort
  const select = h('select', { class: 'select', id: 'round-sort' },
    h('option', { value: '' }, 'As posted'),
    METRICS.map((def) => h('option', { value: def.key }, `${def.label}, ${SORT_WORDS[def.key]}`)));
  select.value = mem.sort;
  select.addEventListener('change', () => { mem.sort = select.value; arrange(); });

  const sorted = () => {
    const list = lineup.slice();
    const def = METRIC_BY_KEY[mem.sort];
    if (def) list.sort((a, b) => byMetric(def, a, b) || lineup.indexOf(a) - lineup.indexOf(b));
    return list;
  };

  // ---- the table of all numbers (wide screens)
  const headCells = METRICS.map((def) => {
    const b = h('button', { type: 'button', class: 'th-sort', onClick: () => { mem.sort = mem.sort === def.key ? '' : def.key; select.value = mem.sort; arrange(); } },
      def.short, h('span', { class: 'th-unit' }, def.unit));
    return { def, th: h('th', { scope: 'col' }, b) };
  });
  const tbody = h('tbody');
  const table = h('table', { class: 'table' },
    h('caption', { class: 'offscreen' }, `All numbers for ${round.title}`),
    h('thead', null, h('tr', null,
      h('th', { scope: 'col', class: 'table__name th-plain' }, 'Candidate'),
      headCells.map((x) => x.th),
      h('th', { scope: 'col', class: 'th-plain' }, 'Decided'))),
    tbody);

  const callWords = (c) => {
    if (isBaseline(round, c)) return 'Current best';
    if (c.status === 'withdrawn') return 'Withdrawn';
    return c.decision ? CALL_WORDS[c.decision.choice] || '' : '';
  };

  const paintTable = (list) => {
    for (const x of headCells) {
      if (x.def.key === mem.sort) x.th.setAttribute('aria-sort', x.def.better === 'higher' ? 'descending' : 'ascending');
      else x.th.removeAttribute('aria-sort');
    }
    tbody.replaceChildren(...list.map((c) => h('tr', null,
      h('th', { scope: 'row', class: 'table__name' }, h('a', { href: route('candidate', c.round.id, c.id) }, c.name)),
      METRICS.map((def) => {
        const shown = show(def, c, { short: true });
        const cls = ['num'];
        if (!shown.known) cls.push('is-unknown');
        else if (lineup.length > 1 && bestOf(def, lineup) === c) cls.push('is-best');
        return h('td', { class: cls.join(' ') }, shown.text,
          def.key === 'balance_offset_mm' && shown.tail ? h('span', { class: 'td-tail' }, shown.tail) : null);
      }),
      h('td', { class: 'table__call' }, callWords(c)))));
  };

  function arrange() {
    const list = sorted();
    for (const c of list) {
      const card = cards.get(c);
      card.setSortKey(mem.sort);
      grid.append(card);
    }
    paintTable(list);
  }
  arrange();

  // ---- status line
  const status = h('p', { class: 'plain', 'aria-live': 'polite' });
  const paintStatus = () => {
    const waiting = round.candidates.filter((c) => c.status === 'new').length;
    if (round !== data.latest || round.status === 'closed') status.textContent = '';
    else if (round.sample) status.textContent = 'A made-up round, to show how one will look. Nothing here needs a decision.';
    else if (waiting) status.textContent = `${plural(waiting, 'candidate')} waiting for your call, which you make on your questions page.`;
    else status.textContent = 'Every candidate in this round has a decision on record.';
    status.hidden = !status.textContent;
  };
  ctx.live(() => { paintStatus(); paintTable(sorted()); });
  paintStatus();

  const others = data.rounds.length > 1
    ? h('nav', { class: 'rounds', 'aria-label': 'Rounds' },
      h('span', { class: 'label' }, 'Rounds'),
      data.rounds.slice().reverse().map((r) => {
        const a = h('a', { class: 'chip', href: route('round', r.id) }, r.id);
        if (r === round) a.setAttribute('aria-current', 'true');
        return a;
      }))
    : null;

  const node = h('div', { class: 'page' },
    h('header', { class: 'head' },
      h('p', { class: 'label' }, `${round.id} · ${day(round.date, true)} · ${round.status === 'closed' ? 'closed' : 'open'}${round.sample ? ' · sample data' : ''}`),
      h('h1', { class: 'h1', tabindex: '-1' }, round.title),
      round.summary ? h('p', { class: 'lede' }, round.summary) : null,
      round.status === 'closed' && round.outcome ? h('p', { class: 'lede' }, h('span', { class: 'label lede__label' }, 'What was decided'), round.outcome) : null,
      status,
      others),
    h('section', { class: 'section section--flat' },
      h('div', { class: 'tools' },
        h('label', { class: 'tools__sort', for: 'round-sort' }, h('span', { class: 'label' }, 'Sort by'), select),
        base ? h('p', { class: 'aside' }, 'Differences are against ', h('a', { href: route('candidate', base.round.id, base.id) }, base.name), ', the current best.') : null),
      grid),
    h('section', { class: 'section section--wide' },
      h('h2', { class: 'label section__label' }, 'All numbers'),
      h('div', { class: 'section__body' }, table,
        h('p', { class: 'aside' }, 'The best in each column is in bold. Click a column to sort by it.'))));

  return { title: round.title, node };
}
