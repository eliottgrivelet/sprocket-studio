// Brings saved robots up to date with the current catalog. The battle parts
// (cannon, flipper, flamethrower, spinner) and the battle arena were removed in
// December 2026: any part the catalog no longer knows becomes a plain box of about
// the same size, so the robot still opens and keeps its shape. Mutates and returns
// `content`; running it twice changes nothing.
import { CATALOG, sanitizeChoices } from './catalog.js';

const FALLBACK = 0.04;

// The removed battle parts: their old footprint (m) and fixed weight (kg), so a robot
// that carried one keeps its shape and still drives the same.
const REMOVED = {
  weapon_spinner: { size: (p) => { const d = 2 * (p.r > 0 ? p.r : 0.045); return { x: d, y: 0.025, z: d }; }, mass: 0.08 },
  weapon_cannon: { size: () => ({ x: 0.03, y: 0.03, z: 0.075 }), mass: 0.05 },
  weapon_flipper: { size: () => ({ x: 0.07, y: 0.012, z: 0.09 }), mass: 0.12 },
  weapon_flame: { size: () => ({ x: 0.03, y: 0.03, z: 0.05 }), mass: 0.07 },
};

function boxSize(p = {}) {
  const n = (v) => (typeof v === 'number' && v > 0 ? v : null);
  if (n(p.x) && n(p.y) && n(p.z)) return { x: p.x, y: p.y, z: p.z };
  const r = n(p.r);
  if (r) return { x: 2 * r, y: n(p.h) || 2 * r, z: 2 * r };
  return { x: FALLBACK, y: FALLBACK, z: FALLBACK };
}

// Removed block types are spliced out of their chain (the block after them moves up),
// because Blockly refuses to load a workspace that names an unknown block.
const GONE_BLOCK = /^weapon_/;
function pruneBlock(b) {
  while (b && GONE_BLOCK.test(b.type)) b = b.next?.block;
  if (!b) return undefined;
  for (const inp of Object.values(b.inputs || {})) {
    if (inp?.block) { const k = pruneBlock(inp.block); if (k) inp.block = k; else delete inp.block; }
  }
  if (b.next?.block) { const k = pruneBlock(b.next.block); if (k) b.next.block = k; else delete b.next; }
  return b;
}

export function migrateContent(content) {
  if (!content || typeof content !== 'object') return content;
  const removed = new Set();
  if (Array.isArray(content.objects)) {
    content.objects = content.objects.map((o) => {
      if (!o) return o;
      if (CATALOG[o.type]) return CATALOG[o.type].library ? sanitizeChoices(o) : o;
      removed.add(o.id);
      // attach is dropped: a plain box can't turn with a motor shaft, so it rides on the body
      const { attach, props, pins, ...rest } = o;
      const old = REMOVED[o.type];
      const box = { ...rest, type: 'box', params: old ? old.size(o.params || {}) : boxSize(o.params) };
      if (old && !(o.mass > 0)) box.mass = old.mass;
      return box;
    });
  }
  if (content.settings?.terrain === 'arena') content.settings.terrain = 'flat';
  const conns = content.electronics?.connections;
  if (conns) for (const id of removed) delete conns[id];
  const top = content.electronics?.blocks?.blocks;
  if (Array.isArray(top?.blocks)) top.blocks = top.blocks.map(pruneBlock).filter(Boolean);
  return content;
}
