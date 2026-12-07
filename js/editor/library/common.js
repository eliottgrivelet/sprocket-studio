// Shared choice lists and spec helpers for the library data files.
import { METRIC } from './builders.js';

export const PITCH = { M2: 0.4, 'M2.5': 0.45, M3: 0.5, M4: 0.7, M5: 0.8, M6: 1, M8: 1.25 };
export const sizes = (list = ['M2', 'M2.5', 'M3', 'M4', 'M5', 'M6']) => list.map((s) => [s, s]);
export const lengths = (list) => list.map((n) => [n, `${n} mm`]);
export const STOCK_LENGTHS = lengths([100, 150, 200, 250, 300, 400, 500, 750, 1000]);
export const SCREW_LENGTHS = lengths([4, 6, 8, 10, 12, 16, 20, 25, 30, 35, 40, 50]);
export const thread = (p) => `${p.size} × ${PITCH[p.size] ?? ''} mm`;
export const mm = (v) => `${Math.round(v * 10) / 10} mm`;
export const cmOf = (m) => `${Math.round(m * 1000)} mm`;

export const hexKey = (p) => `${(METRIC[p.size] || METRIC.M3).key} mm hex key`;
export const buttonKey = (p) => `${(METRIC[p.size] || METRIC.M3).btnKey} mm hex key`;
export const spanner = (p) => `${(METRIC[p.size] || METRIC.M3).nut} mm spanner or nut driver`;

// Spec sheet rows for metric fasteners (section 20: thread size and pitch, length, head style, material, mating hardware)
export const fastenerSpecs = (head) => (p) => [
  ['Thread', thread(p)],
  p.length != null ? ['Length', `${p.length} mm`] : null,
  head ? ['Head', head] : null,
  ['Mates with', `${p.size} nuts, washers or tapped holes`],
].filter(Boolean);

// Compact entry: part(group)(id, label, kind, params, specs, extra). specs: rows or (p) => rows;
// extra.tags may be a comma-separated string. Default material steel (set extra.material otherwise).
export const part = (group) => (id, label, kind, p = {}, specs = [], extra = {}) =>
  ({ id, label, group, kind, p, specs: typeof specs === 'function' ? specs : () => specs, material: 'steel', ...extra });
// Choice list from [value, label, patch] triples written as 'value:label' strings with one patch key
export const opt = (key, rows) => rows.map(([v, l, x]) => [v, l, x == null ? {} : { [key]: x }]);
// Electronics entry: like part(), but weighed as circuit board unless a material is given
export const epart = (group) => { const P = part(group); return (id, label, kind, p, specs, extra = {}) => P(id, label, kind, p, specs, { material: 'fibreglass', ...extra }); };
