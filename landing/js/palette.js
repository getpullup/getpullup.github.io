// The film reads its accent from the CSS custom property --ember, so the page and the
// canvas always share one accent colour: change it in landing.css only.
import { parseColor } from './math.js';

const css = getComputedStyle(document.documentElement);
const read = (name, fallback) => (css.getPropertyValue(name).trim() || fallback);

function mixHex(a, b, t) {
  const ca = parseColor(a);
  const cb = parseColor(b);
  return '#' + ca.map((v, i) => Math.round(v + (cb[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

const ember = read('--ember', '#ffd400');

export const P = {
  ember,
  emberHot: mixHex(ember, '#ffffff', 0.5),
  emberCore: mixHex(ember, '#ffffff', 0.86),
  // Falloff of the light: towards warm brown, so a yellow accent never turns olive.
  emberDeep: mixHex(ember, '#5a2a00', 0.6),
  chalk: read('--chalk', '#eeebe4'),
  steel: read('--steel', '#8a98a6'),
  steelDark: '#1b2026',
  cold: '#4f6e8e',
  coldDeep: '#0d1722',
  skin: '#0b0807',
};
