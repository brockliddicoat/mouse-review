// The 3D stage (one model in a viewer) and the controls that drive one or two stages:
// view presets, the stress overlay with its legend, the slice slider, and the boards on/off.

import { h, s } from '../dom.js';
import { bandColors } from '../ramp.js';
import { fixed } from '../metrics.js';
import { dot, figureImage } from '../components.js';

const VIEW_WORDS = { under: 'below', top: 'above', side: 'the side', front: 'the front' };

/**
 * -> { node, cand, viewer, info, ready }
 * viewer is null until the model is in; ready resolves with the viewer, or null if there is none.
 */
export function makeStage(ctx, cand, view) {
  const msg = h('p', { class: 'viewer__msg', role: 'status' });
  const host = h('div', { class: 'viewer', 'data-state': 'loading' }, msg);
  const stage = { node: host, cand, viewer: null, info: null, ready: null };
  let left = false;
  ctx.onLeave(() => { left = true; if (stage.viewer) stage.viewer.dispose(); });

  const fail = (words) => {
    host.dataset.state = 'failed';
    msg.textContent = words;
    if (cand.images.length) host.append(figureImage(cand.images[0], cand.name, 'viewer__still'));
  };

  if (!cand.model) {
    host.dataset.state = 'none';
    msg.textContent = 'No 3D model was posted for this one.';
    if (cand.images.length) host.append(figureImage(cand.images[0], cand.name, 'viewer__still'));
    stage.ready = Promise.resolve(null);
    return stage;
  }

  msg.textContent = 'Loading the model';
  stage.ready = (async () => {
    let mod;
    try { mod = await import('../viewer.js'); }
    catch (e) { console.warn(e); fail('The 3D view could not be loaded. The numbers do not depend on it.'); return null; }
    if (left) return null;
    let viewer;
    try { viewer = new mod.Viewer(host); }
    catch (e) { console.warn(e); fail('This browser could not start a 3D view. The numbers do not depend on it.'); return null; }
    stage.viewer = viewer;
    if (left) { viewer.dispose(); return null; }
    try { stage.info = await viewer.load(cand.model, view); }
    catch (e) {
      console.warn(e);
      viewer.dispose();
      stage.viewer = null;
      if (!left) fail('The model file could not be read.');
      return null;
    }
    if (left) return null;
    viewer.setLabel(`3D model of ${cand.name}, seen from ${VIEW_WORDS[view] || 'below'}. Drag to turn it. Arrow keys turn it too, plus and minus zoom, Home puts it back.`);
    host.dataset.state = 'ready';
    msg.textContent = '';
    wireCallout(stage);
    ctx.live((why) => { if (why === 'theme' && stage.viewer) stage.viewer.applyTheme(); });
    return viewer;
  })();
  return stage;
}

/** A red dot on the weakest point, with a leader line to its label in the corner. */
function wireCallout(stage) {
  const at = stage.cand.metrics.at;
  if (!at) return;
  const host = stage.node;
  const marker = dot('red');
  const label = h('p', { class: 'callout__label' }, marker, 'Weakest point');
  const line = s('line', { class: 'callout__line' });
  const ring = s('circle', { class: 'callout__ring', r: 6 });
  const core = s('circle', { class: 'callout__core', r: 2.5 });
  const svg = s('svg', { class: 'callout', 'aria-hidden': 'true' }, line, ring, core);
  host.append(svg, label);
  stage.viewer.onRender = () => {
    const p = stage.viewer.toScreen(at);
    const visible = p.inView && !p.cut;
    svg.style.visibility = visible ? 'visible' : 'hidden';
    const wide = host.clientWidth >= 260;
    label.hidden = !wide || !visible;
    if (!visible) return;
    for (const c of [ring, core]) { c.setAttribute('cx', p.x.toFixed(1)); c.setAttribute('cy', p.y.toFixed(1)); }
    line.style.display = wide ? '' : 'none';
    if (wide) {
      const a = marker.getBoundingClientRect();
      const b = host.getBoundingClientRect();
      line.setAttribute('x1', (a.left - b.left + a.width / 2).toFixed(1));
      line.setAttribute('y1', (a.top - b.top + a.height / 2).toFixed(1));
      line.setAttribute('x2', p.x.toFixed(1));
      line.setAttribute('y2', p.y.toFixed(1));
    }
  };
  stage.viewer.requestRender();
}

// ------------------------------------------------------------------ controls

function chip(label, onClick, pressed) {
  const b = h('button', { type: 'button', class: 'chip', disabled: true, onClick }, label);
  if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed));
  return b;
}

function row(label, ...body) {
  return h('div', { class: 'vrow' }, h('span', { class: 'label vrow__label' }, label), h('div', { class: 'vrow__body' }, body));
}

function sliceWords(axis, at) {
  const mm = `${fixed(Math.abs(at), 1)} mm`;
  if (axis === 'x') return Math.abs(at) < 0.05 ? 'on the centre line' : `${mm} ${at > 0 ? 'right' : 'left'} of centre`;
  if (axis === 'y') return Math.abs(at) < 0.05 ? 'through the sensor' : `${mm} ${at > 0 ? 'ahead of' : 'behind'} the sensor`;
  return `${fixed(at, 1)} mm above the pad`;
}

/**
 * Controls for one stage (candidate page) or two (compare page).
 * opts.synced: the stages mirror each other's camera, so presets are sent to the first only.
 */
export function stageControls(ctx, stages, opts) {
  const synced = Boolean(opts && opts.synced);
  const viewers = () => stages.map((st) => st.viewer).filter(Boolean);
  const all = [];           // every control, to enable once a model is in
  const track = (el) => { all.push(el); return el; };

  // ---- view presets
  const setView = (name) => {
    const vs = viewers();
    if (!vs.length) return;
    if (synced) vs[0].setView(name);
    else for (const v of vs) v.setView(name);
  };
  const viewRow = row('View', h('div', { class: 'chips' },
    [['under', 'Under'], ['top', 'Top'], ['side', 'Side'], ['front', 'Front']].map(([k, label]) => track(chip(label, () => setView(k))))));

  // ---- stress overlay
  const cases = [];
  for (const st of stages) for (const c of st.cand.stress) if (!cases.some((x) => x.id === c.id)) cases.push(c);
  let stressOn = false;
  let caseId = '';
  if (cases.length) {
    const worst = stages[0].cand.metrics.worstCase;
    caseId = cases.some((c) => c.id === worst) ? worst : cases[0].id;
  }
  let stressSeq = 0;
  // The boards are drawn as a ghost over the part, which would tint the colours, so they step
  // aside while the stress picture is up and come back afterwards.
  let partsBefore = true;
  const stressToggle = track(chip('Show stress', () => {
    stressOn = !stressOn;
    if (stressOn) { partsBefore = partsOn; setParts(false); } else setParts(partsBefore);
    applyStress();
  }, false));
  const caseChips = cases.map((c) => track(chip(c.label, () => { caseId = c.id; applyStress(); }, false)));
  const caseBox = h('div', { class: 'chips', hidden: true }, caseChips);
  const swatches = Array.from({ length: 8 }, () => h('i'));
  const peaks = h('div', { class: 'legend__peaks' });
  const ticks = h('div', { class: 'legend__ticks num' });
  const words = h('div', { class: 'legend__words' });
  const legendText = h('div', { class: 'legend__text' });
  const legend = h('div', { class: 'legend', hidden: true },
    h('div', { class: 'legend__bar', 'aria-hidden': 'true' }, swatches), peaks, ticks, words, legendText);
  const paintSwatches = () => bandColors().forEach((hex, i) => { swatches[i].style.background = hex; });
  paintSwatches();
  ctx.live((why) => { if (why === 'theme') paintSwatches(); });

  async function applyStress() {
    const seq = ++stressSeq;
    stressToggle.setAttribute('aria-pressed', String(stressOn));
    stressToggle.textContent = stressOn ? 'Stress shown' : 'Show stress';
    caseBox.hidden = !stressOn || cases.length < 2;
    cases.forEach((c, i) => caseChips[i].setAttribute('aria-pressed', String(c.id === caseId)));
    const results = [];
    for (const st of stages) {
      if (!st.viewer) continue;
      const c = stressOn ? st.cand.stress.find((x) => x.id === caseId) || null : null;
      try {
        const r = await st.viewer.showStress(c ? { url: c.url, limit: c.limit } : null);
        results.push({ st, c, r });
      } catch (err) {
        console.warn(err);
        try { await st.viewer.showStress(null); } catch (e) { /* already off */ }
        results.push({ st, c, err });
      }
    }
    if (seq !== stressSeq) return;
    paintLegend(results);
  }

  function paintLegend(results) {
    legend.hidden = !stressOn;
    if (!stressOn) return;
    const good = results.filter((x) => x.r);
    const first = good[0];
    const lines = [];
    peaks.replaceChildren();
    if (first) {
      const unit = first.c.unit;
      const top = first.r.top;
      ticks.replaceChildren(h('span', null, '0'), h('span', null, fixed(top / 2, 1)), h('span', null, `${fixed(top, 1)} ${unit}`));
      words.replaceChildren(h('span', null, 'barely loaded'),
        h('span', null, first.r.hasLimit ? 'at its limit' : 'this part’s highest'));
      for (const g of good) {
        const frac = Math.max(0, Math.min(1, g.r.peak / g.r.top));
        const mark = h('span', { class: 'legend__peak' });
        mark.style.left = `${(frac * 100).toFixed(1)}%`;
        peaks.append(mark);
      }
      const c = first.c;
      lines.push(h('p', null, c.load ? `${c.label}: ${c.load}.` : `${c.label}.`));
      for (const g of good) {
        const who = stages.length > 1 ? `${g.st.cand.name}: highest` : 'Highest here:';
        lines.push(h('p', null, `${who} ${fixed(g.r.peak, 1)} ${g.c.unit}`,
          g.r.hasLimit ? `, against a limit of ${fixed(g.r.top, 1)}. The tick on the bar marks it.` : '.'));
      }
      if (!first.r.hasLimit) {
        lines.push(h('p', null, 'No limit was given for this load, so the colours are stretched to this part’s own highest value. Red here does not mean it breaks.'));
      }
    } else {
      ticks.replaceChildren();
      words.replaceChildren();
    }
    for (const x of results) {
      if (x.err) {
        lines.push(h('p', { class: 'flagged' }, dot('red'), x.err.code === 'mismatch'
          ? `The stress picture for ${x.st.cand.name} does not line up with its model, so it is not drawn.`
          : `The stress picture for ${x.st.cand.name} could not be loaded.`));
      } else if (!x.c) {
        lines.push(h('p', null, `${x.st.cand.name} has no picture for this load.`));
      }
    }
    legendText.replaceChildren(...lines);
  }

  const stressRow = cases.length
    ? row('Stress', h('div', { class: 'chips' }, stressToggle), caseBox, legend)
    : row('Stress', h('p', { class: 'aside' }, 'No stress picture was posted.'));

  // ---- slice
  let axis = null;
  let cut = 0.5;
  const AXES = [[null, 'Off'], ['x', 'Along'], ['y', 'Across'], ['z', 'Flat']];
  const slider = track(h('input', { type: 'range', class: 'range', min: '0', max: '200', step: '1', value: '100', 'aria-label': 'How deep the slice goes' }));
  const readout = h('p', { class: 'aside num slice__at' });
  const sliceBox = h('div', { class: 'slice', hidden: true }, slider, readout);
  const axisChips = AXES.map(([k, label]) => track(chip(label, () => {
    if (axis !== k) cut = 0.5;
    axis = k;
    slider.value = String(Math.round(cut * 200));
    applySlice();
  }, k === null)));
  slider.addEventListener('input', () => { cut = Number(slider.value) / 200; applySlice(); });

  function applySlice() {
    AXES.forEach(([k], i) => axisChips[i].setAttribute('aria-pressed', String(k === axis)));
    sliceBox.hidden = axis === null;
    let first = null;
    for (const v of viewers()) {
      const r = v.setSection(axis, cut);
      if (!first) first = r;
    }
    readout.textContent = first && axis ? `Cut ${sliceWords(axis, first.at)}` : '';
    if (first) slider.setAttribute('aria-valuetext', readout.textContent);
  }
  const sliceRow = row('Slice', h('div', { class: 'chips' }, axisChips), sliceBox);

  // ---- boards
  let partsOn = true;
  const partsChip = track(chip('Boards shown', () => setParts(!partsOn), true));
  function setParts(on) {
    partsOn = on;
    partsChip.setAttribute('aria-pressed', String(partsOn));
    partsChip.textContent = partsOn ? 'Boards shown' : 'Boards hidden';
    for (const v of viewers()) v.setPartsVisible(partsOn);
  }
  const partsRow = row('Parts', h('div', { class: 'chips' }, partsChip));
  partsRow.hidden = true;

  const touch = Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  const hint = h('p', { class: 'aside vctl__hint' }, touch
    ? 'Swipe sideways to turn it. Pinch to zoom.'
    : 'Drag to turn it. Click it, then scroll to zoom. Arrow keys work too.');
  const node = h('div', { class: 'vctl', 'data-ready': 'false' }, viewRow, stressRow, sliceRow, partsRow, hint);

  Promise.all(stages.map((st) => st.ready)).then(() => {
    if (!viewers().length) { node.hidden = true; return; }
    node.dataset.ready = 'true';
    for (const el of all) el.disabled = false;
    partsRow.hidden = !stages.some((st) => st.info && st.info.hasParts);
  });

  return node;
}
