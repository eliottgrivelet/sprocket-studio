// Materials a part can be made of. density is solid kg/m³; 3D-printed parts are weighed at
// PRINT_FILL of that (typical infill and walls). colour is the part colour the choice sets.
export const PRINT_FILL = 0.36;

export const MATERIALS = {
  // 3D printing
  pla: { label: 'PLA', density: 1240, color: '#38bdf8', printable: true },
  petg: { label: 'PETG', density: 1270, color: '#2dd4bf', printable: true },
  abs: { label: 'ABS', density: 1040, color: '#e5e7eb', printable: true },
  asa: { label: 'ASA', density: 1070, color: '#f1f5f9', printable: true },
  nylon: { label: 'Nylon', density: 1140, color: '#f5f5f4', printable: true },
  cf_nylon: { label: 'Carbon-fibre nylon', density: 1200, color: '#27272a', printable: true },
  tpu: { label: 'Flexible TPU', density: 1210, color: '#f97316', printable: true },
  resin: { label: 'Rigid resin', density: 1180, color: '#94a3b8', printable: true },
  tough_resin: { label: 'Tough resin', density: 1170, color: '#64748b', printable: true },
  // sheet, plate and stock
  aluminium: { label: 'Aluminium', density: 2700, color: '#cbd5e1', metal: true },
  aluminium_tooling: { label: 'Aluminium tooling plate', density: 2700, color: '#d4d4d8', metal: true },
  steel: { label: 'Mild steel', density: 7850, color: '#71717a', metal: true },
  stainless: { label: 'Stainless steel', density: 8000, color: '#a1a1aa', metal: true },
  brass: { label: 'Brass', density: 8500, color: '#d4a72c', metal: true },
  polycarbonate: { label: 'Polycarbonate', density: 1200, color: '#bae6fd' },
  acrylic: { label: 'Acrylic', density: 1180, color: '#e0f2fe' },
  hdpe: { label: 'HDPE', density: 960, color: '#f8fafc' },
  uhmw: { label: 'UHMW polyethylene', density: 940, color: '#fafafa' },
  plywood: { label: 'Plywood', density: 600, color: '#d6a86c' },
  mdf: { label: 'MDF', density: 750, color: '#a47551' },
  fibreglass: { label: 'Fibreglass (FR4)', density: 1850, color: '#bef264' },
  carbon: { label: 'Carbon fibre', density: 1550, color: '#18181b' },
  // soft
  rubber: { label: 'Rubber', density: 1150, color: '#1f2937' },
  silicone: { label: 'Silicone', density: 1100, color: '#ef4444' },
  foam: { label: 'Foam', density: 60, color: '#475569' },
  neoprene: { label: 'Neoprene', density: 1230, color: '#111827' },
};

// Choice rows for a part's Material option
export const SHEET_MATERIALS = ['aluminium', 'aluminium_tooling', 'steel', 'stainless', 'polycarbonate', 'acrylic', 'abs', 'hdpe', 'uhmw', 'plywood', 'mdf', 'fibreglass', 'carbon'];
export const PRINT_MATERIALS = Object.keys(MATERIALS).filter((k) => MATERIALS[k].printable);
export const STOCK_MATERIALS = ['aluminium', 'steel', 'stainless', 'brass'];
export const materialChoices = (list) => list.map((id) => [id, MATERIALS[id].label]);

// Effective density of a part made of `id` (3D-printed parts are mostly air inside)
export function densityOf(id, printed = false) {
  const m = MATERIALS[id];
  if (!m) return null;
  return printed ? m.density * PRINT_FILL : m.density;
}
