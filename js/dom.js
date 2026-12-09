// Tiny DOM helpers. Every piece of data reaches the page as a text node, never as HTML.

const AS_PROPERTY = new Set(['value', 'checked', 'disabled', 'hidden', 'htmlFor', 'tabIndex', 'selected', 'open', 'rows']);
const SVG_NS = 'http://www.w3.org/2000/svg';

function apply(el, props) {
  if (!props) return;
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.setAttribute('class', v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (AS_PROPERTY.has(k) && !(el instanceof SVGElement)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
}

function add(el, kids) {
  for (const k of kids) {
    if (k === null || k === undefined || k === false) continue;
    if (Array.isArray(k)) add(el, k);
    else el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}

/** h('p', {class: 'x', onClick: fn}, 'text', node, [more]) */
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  apply(el, props);
  add(el, kids);
  return el;
}

/** Same, for SVG elements. */
export function s(tag, props, ...kids) {
  const el = document.createElementNS(SVG_NS, tag);
  apply(el, props);
  add(el, kids);
  return el;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** '2026-12-07' or a timestamp -> '7 Dec 2026' (year left off when it is this year). */
export function day(value, withYear) {
  if (value === null || value === undefined || value === '') return '';
  let y, m, d;
  const iso = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (iso) { y = +iso[1]; m = +iso[2] - 1; d = +iso[3]; }
  else {
    const dt = new Date(value);
    if (Number.isNaN(dt.getTime())) return String(value);
    y = dt.getFullYear(); m = dt.getMonth(); d = dt.getDate();
  }
  const showYear = withYear === undefined ? y !== new Date().getFullYear() : withYear;
  return `${d} ${MONTHS[m]}${showYear ? ' ' + y : ''}`;
}

/** Timestamp -> '7 Dec, 14:05'. */
export function dayTime(value) {
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return '';
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return `${day(dt.getTime())}, ${hh}:${mm}`;
}

export function plural(n, one, many) {
  return `${n} ${n === 1 ? one : (many || one + 's')}`;
}

/** A link that goes to an in-app route. */
export function route(...parts) {
  return '#/' + parts.map((p) => encodeURIComponent(p)).join('/');
}

/** Textarea that grows with what is typed in it. Call area.fit() after setting its value by hand. */
export function autoGrow(area) {
  area.fit = () => {
    if (!area.isConnected || area.offsetParent === null) return;
    area.style.height = 'auto';
    area.style.height = `${area.scrollHeight + 2}px`;
  };
  area.addEventListener('input', area.fit);
  requestAnimationFrame(area.fit);
  return area;
}

export function debounce(fn, ms) {
  let t = 0;
  const run = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  run.flush = (...a) => { clearTimeout(t); fn(...a); };
  return run;
}
