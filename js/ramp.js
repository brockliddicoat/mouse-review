// Colours read from the design tokens, and the stress ramp built from them.
// The ramp is the one place the three primaries meet: quiet grey -> blue -> yellow -> red.
// It is drawn in eight flat bands. The four cool bands cover the lower half of the scale
// ("more than twice as strong as it needs to be"), the four warm bands the upper half.
// Blue and yellow never blend into each other, so there is no muddy green-grey in the middle.

export const BAND_COUNT = 8;

let probe = null;

function toRgb(value) {
  const v = String(value).trim();
  let m = /^#([0-9a-f]{3})$/i.exec(v);
  if (m) return m[1].split('').map((c) => parseInt(c + c, 16));
  m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(v);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  // Anything else (rgb(), named colours): let the browser work it out.
  probe = probe || document.createElement('canvas').getContext('2d');
  probe.fillStyle = '#000000';
  probe.fillStyle = v;
  m = /^#([0-9a-f]{6})$/i.exec(probe.fillStyle);
  return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : [128, 128, 128];
}

const toHex = (rgb) => '#' + rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => a.map((c, i) => c + (b[i] - c) * t);

/** A design token as '#rrggbb' (the value showing right now, light or dark). */
export function tokenColor(name) {
  return toHex(toRgb(getComputedStyle(document.documentElement).getPropertyValue(name)));
}

/** The eight band colours, low to high, as '#rrggbb'. */
export function bandColors() {
  const css = getComputedStyle(document.documentElement);
  // --stress-low is this site's name for the low end as drawn on a shaded model (see review.css).
  const low = css.getPropertyValue('--stress-low').trim() || css.getPropertyValue('--stress-0');
  const s = [low, ...[1, 2, 3].map((i) => css.getPropertyValue(`--stress-${i}`))].map(toRgb);
  return [
    s[0], mix(s[0], s[1], 1 / 3), mix(s[0], s[1], 2 / 3), s[1],
    s[2], mix(s[2], s[3], 1 / 3), mix(s[2], s[3], 2 / 3), s[3],
  ].map(toHex);
}
