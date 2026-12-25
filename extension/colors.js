// Theme colours. Each one is a single base colour; the readable shades are worked out from it.
export const COLORS = {
  blue: ['Blue', '#2463EB'], sky: ['Sky blue', '#0EA5E9'], teal: ['Teal', '#0D9488'], green: ['Green', '#16A34A'],
  gold: ['Gold', '#E0A100'], orange: ['Orange', '#EA580C'], red: ['Red', '#DC2626'], burgundy: ['Burgundy', '#8A1538'],
  rose: ['Rose', '#E11D62'], violet: ['Violet', '#7C3AED'], indigo: ['Indigo', '#3F3FC4'], graphite: ['Graphite', '#52606D'],
};
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const hex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
const mix = (a, b, p) => hex(rgb(a).map((v, i) => v * p + rgb(b)[i] * (1 - p)));
const lum = h => { const [r, g, b] = rgb(h).map(v => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// Lighter or darker while keeping some of the colour's strength, so it does not turn chalky.
function shift(h, amount, dark) {
  const [r, g, b] = rgb(h).map(v => v / 255), max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const hue = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const L = dark ? l + (1 - l) * amount : l * (1 - amount), C = (1 - Math.abs(2 * L - 1)) * s, X = C * (1 - Math.abs(hue % 2 - 1)), m = L - C / 2;
  const strong = hex([[C, X, 0], [X, C, 0], [0, C, X], [0, X, C], [X, 0, C], [C, 0, X]][Math.floor(hue) % 6].map(v => (v + m) * 255));
  return mix(strong, mix(h, dark ? '#FFFFFF' : '#000000', 1 - amount), 0.5);
}

/** Shades for one base colour: fill for bars and buttons, text for words, on for words on a fill. */
export function shades(base, dark) {
  const bg = dark ? mix(base, '#12151C', 0.08) : mix(base, '#F2F4F7', 0.07);
  const card = dark ? mix(base, '#1D222C', 0.1) : '#FFFFFF';
  const reach = (need, against) => {
    for (let p = 1; p >= 0; p -= 0.03) { const c = shift(base, 1 - p, dark); if (against.every(a => contrast(c, a) >= need)) return c; }
    return dark ? '#FFFFFF' : '#000000';
  };
  const fill = reach(3, [card]), text = reach(4.6, [card, bg]);
  const on = ['#FFFFFF', '#11141A', '#000000'].find(c => contrast(fill, c) >= 4.5);
  return { bg, card, fill, text, on };
}
