// The seven key numbers: always the same order, the same units and the same words,
// so the eye can compare down a column (site/DESIGN.md rule 4).

import { MASS_LIMIT_G } from './config.js';

const MINUS = '−';

export function fixed(v, digits) {
  const t = Math.abs(v).toFixed(digits);
  return v < 0 && Number(t) !== 0 ? MINUS + t : t;
}

/*
 * better:  'lower' | 'higher' | 'zero' (closest to zero wins)
 * matters: how much worse than the current best counts as a regression worth flagging in red
 */
export const METRICS = [
  {
    key: 'mass_g', label: 'Total mass', short: 'Mass', unit: 'g', digits: 1, better: 'lower',
    delta: { mode: 'abs', up: 'heavier', down: 'lighter', matters: 0.5 },
    explain: `The printed part, both boards, the battery, screws and skates together. The limit is ${MASS_LIMIT_G.toFixed(1)} g.`,
  },
  {
    key: 'palm_stiffness_n_mm', label: 'Palm stiffness', short: 'Palm', unit: 'N/mm', digits: 1, better: 'higher',
    delta: { mode: 'pct', up: 'stiffer', down: 'softer', matters: 5 },
    explain: 'How hard you have to press on the hump to push it in by one millimetre. Higher is stiffer.',
  },
  {
    key: 'side_stiffness_n_mm', label: 'Side-squeeze stiffness', short: 'Side squeeze', unit: 'N/mm', digits: 1, better: 'higher',
    delta: { mode: 'pct', up: 'stiffer', down: 'softer', matters: 5 },
    explain: 'How hard you have to pinch the two sides to bring them one millimetre closer. Higher is stiffer.',
  },
  {
    key: 'min_safety_factor', label: 'Strength margin', short: 'Margin', unit: '×', digits: 1, better: 'higher',
    delta: { mode: 'pct', up: 'stronger', down: 'weaker', matters: 5 },
    explain: 'How many times the worst expected load the weakest spot can take before it gives. 1.0× would be right at the edge. Engineers call this the lowest safety factor.',
  },
  {
    key: 'balance_offset_mm', label: 'Balance point', short: 'Balance', unit: 'mm', digits: 1, better: 'zero',
    delta: { mode: 'abs', up: 'farther', down: 'closer', matters: 1.0 },
    explain: 'How far the balance point sits from the sensor along the length of the mouse. Closer to the sensor is better.',
  },
  {
    key: 'print_confidence', label: 'Print confidence', short: 'Print', unit: '%', digits: 0, scale: 100, better: 'higher',
    delta: { mode: 'points', up: 'higher', down: 'lower', matters: 5 },
    explain: 'How sure we are that it prints cleanly first time: overhangs, bridges, warp, and how the supports come off.',
  },
  {
    key: 'support_mass_g', label: 'Support material', short: 'Support', unit: 'g', digits: 1, better: 'lower',
    delta: { mode: 'abs', up: 'more', down: 'less', matters: 0.5 },
    explain: 'Support fins that are printed and then thrown away.',
  },
];

export const METRIC_BY_KEY = Object.fromEntries(METRICS.map((m) => [m.key, m]));
export const CARD_KEYS = ['mass_g', 'palm_stiffness_n_mm', 'side_stiffness_n_mm', 'min_safety_factor'];

export function valueOf(cand, key) {
  const m = cand && cand.metrics[key];
  return m ? m.value : null;
}

/** The number a metric is judged on (distance from zero for the balance point). */
function judged(def, v) {
  return def.better === 'zero' ? Math.abs(v) : v;
}

/**
 * How to print one value.
 * -> { known, text, unit, tail, flag }   tail: words that belong with the number; flag: a hard problem
 */
export function show(def, cand, opts) {
  const short = Boolean(opts && opts.short);
  const v = valueOf(cand, def.key);
  if (v === null) return { known: false, text: 'unknown', unit: '', tail: '', flag: '' };
  const scaled = v * (def.scale || 1);
  const out = { known: true, text: fixed(scaled, def.digits), unit: def.unit, tail: '', flag: '' };
  if (def.key === 'balance_offset_mm') {
    out.text = fixed(Math.abs(v), def.digits);
    if (Math.abs(v) < 0.05) out.tail = short ? 'on sensor' : 'right on the sensor';
    else if (v < 0) out.tail = short ? 'behind' : 'behind the sensor';
    else out.tail = short ? 'ahead' : 'ahead of the sensor';
  }
  if (def.key === 'min_safety_factor') {
    if (cand.metrics.where && !short) {
      const load = cand.stress.find((c) => c.id === cand.metrics.worstCase);
      out.tail = `weakest spot: ${cand.metrics.where}${load ? `, under ${load.label.toLowerCase()}` : ''}`;
    }
    if (v < 1) out.flag = 'would give way';
  }
  if (def.key === 'mass_g' && v > MASS_LIMIT_G + 1e-9) out.flag = `over the ${MASS_LIMIT_G.toFixed(1)} g limit`;
  return out;
}

/**
 * The difference against the current best, in plain words.
 * -> null (nothing to compare) | { text, bad }   bad: a regression big enough to matter
 */
export function delta(def, cand, base) {
  const v = valueOf(cand, def.key);
  const b = valueOf(base, def.key);
  if (v === null || b === null || cand === base) return null;
  const jv = judged(def, v);
  const jb = judged(def, b);
  const d = jv - jb;
  const worse = def.better === 'higher' ? d < 0 : d > 0;
  const word = d > 0 ? def.delta.up : def.delta.down;
  let size;
  let text;
  if (def.delta.mode === 'pct') {
    if (jb === 0) return null;
    size = Math.abs(d / jb) * 100;
    if (size < 0.5) return { text: 'same', bad: false };
    text = `${size.toFixed(0)} % ${word}`;
  } else if (def.delta.mode === 'points') {
    size = Math.abs(d) * 100;
    if (size < 0.5) return { text: 'same', bad: false };
    text = `${size.toFixed(0)} ${size.toFixed(0) === '1' ? 'point' : 'points'} ${word}`;
  } else {
    size = Math.abs(d);
    if (size < 0.05) return { text: 'same', bad: false };
    text = `${size.toFixed(def.digits)} ${def.unit} ${word}`;
  }
  return { text, bad: worse && size > def.delta.matters };
}

/** For sorting: negative when a is better than b. Unknown values always sink to the end. */
export function compare(def, a, b) {
  const va = valueOf(a, def.key);
  const vb = valueOf(b, def.key);
  if (va === null && vb === null) return 0;
  if (va === null) return 1;
  if (vb === null) return -1;
  const ja = judged(def, va);
  const jb = judged(def, vb);
  return def.better === 'higher' ? jb - ja : ja - jb;
}

/** Which of two candidates wins on a metric: -1 (a), 1 (b), 0 (tie or unknown). */
export function winner(def, a, b) {
  const va = valueOf(a, def.key);
  const vb = valueOf(b, def.key);
  if (va === null || vb === null) return 0;
  const c = compare(def, a, b);
  if (Math.abs(c) < 1e-9) return 0;
  return c < 0 ? -1 : 1;
}

/** The best known value in a list, for emphasis in tables. */
export function bestOf(def, cands) {
  let best = null;
  for (const c of cands) {
    if (valueOf(c, def.key) === null) continue;
    if (best === null || compare(def, c, best) < 0) best = c;
  }
  return best;
}
