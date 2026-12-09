// Compare: two candidates side by side. The two 3D views turn together, the controls drive both,
// and every number sits next to its counterpart with the better one in bold.

import { h, route } from '../dom.js';
import { METRICS, show, delta, winner } from '../metrics.js';
import { roundLineup, isBaseline } from '../data.js';
import { tag } from '../components.js';
import { makeStage, stageControls } from './stage.js';

export default function compareView(ctx, args) {
  const { data } = ctx;
  const round = data.roundById(args[0]);
  if (!round) return null;
  const lineup = roundLineup(round);
  const find = (tok) => (tok === 'best' ? round.baseline : round.candidates.find((c) => c.id === tok)) || null;
  const tokenOf = (c) => (c.round === round ? c.id : 'best');
  const a = find(args[1]);
  const b = find(args[2]);
  if (!a || !b || a === b) return null;
  const pair = [a, b];

  const chooser = (current, other, slot) => {
    const sel = h('select', { class: 'select', 'aria-label': slot === 0 ? 'Left side' : 'Right side' },
      lineup.filter((c) => c !== other).map((c) => h('option', { value: tokenOf(c), selected: c === current },
        isBaseline(round, c) ? `${c.name} (current best)` : c.name)));
    sel.addEventListener('change', () => {
      const tokens = [tokenOf(a), tokenOf(b)];
      tokens[slot] = sel.value;
      window.location.hash = route('compare', round.id, tokens[0], tokens[1]);
    });
    return sel;
  };

  const stages = pair.map((c) => makeStage(ctx, c, round.view));
  Promise.all(stages.map((st) => st.ready)).then(([va, vb]) => {
    if (!va || !vb) return;
    va.onPose = (pose) => vb.setPose(pose);
    vb.onPose = (pose) => va.setPose(pose);
    vb.setPose(va.getPose());
  });

  const columns = pair.map((c, i) => h('div', { class: 'duo__col' },
    chooser(c, pair[1 - i], i),
    stages[i].node,
    h('p', { class: 'duo__name' }, h('a', { href: route('candidate', c.round.id, c.id) }, c.name)),
    isBaseline(round, c) ? h('p', { class: 'duo__tag' }, tag('Current best', 'ink')) : null,
    c.idea ? h('p', { class: 'aside duo__idea' }, c.idea) : null));

  const rows = METRICS.map((def) => {
    const w = winner(def, a, b);
    const cell = (c, wins, other) => {
      const shown = show(def, c, { short: true });
      const d = wins ? delta(def, c, other) : null;
      return h('td', { class: `num${wins ? ' is-best' : ''}${shown.known ? '' : ' is-unknown'}` },
        shown.text,
        def.key === 'balance_offset_mm' && shown.tail ? h('span', { class: 'td-tail' }, shown.tail) : null,
        d && d.text !== 'same' ? h('span', { class: 'td-win' }, d.text) : null);
    };
    return h('tr', null,
      h('th', { scope: 'row' }, def.label, h('span', { class: 'th-unit' }, def.unit)),
      cell(a, w < 0, b), cell(b, w > 0, a));
  });


  const node = h('div', { class: 'page' },
    h('header', { class: 'head' },
      h('p', { class: 'crumb' }, h('a', { href: route('round', round.id) }, 'Back to the round')),
      h('p', { class: 'label' }, `${round.id} · compare${round.sample ? ' · sample data' : ''}`),
      h('h1', { class: 'h1', tabindex: '-1' }, 'Side by side')),
    h('div', { class: 'duo' }, columns),
    stageControls(ctx, stages, { synced: true }),
    h('section', { class: 'section' },
      h('h2', { class: 'label section__label' }, 'Numbers'),
      h('div', { class: 'section__body' },
        h('table', { class: 'table table--duo' },
          h('caption', { class: 'offscreen' }, `${a.name} against ${b.name}`),
          h('thead', null, h('tr', null, h('th', { scope: 'col' }, ''), h('th', { scope: 'col' }, a.name), h('th', { scope: 'col' }, b.name))),
          h('tbody', null, rows)),
        h('p', { class: 'aside' }, 'The better of the two is in bold, with how far ahead it is.'))),
    null);

  return { title: `${a.name} and ${b.name}`, node };
}
