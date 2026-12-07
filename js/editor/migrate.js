// Brings saved robots up to date with the current catalog. The battle parts
// (cannon, flipper, flamethrower, spinner) and the battle arena were removed in
// December 2026: any part the catalog no longer knows becomes a plain box of about
// the same size, so the robot still opens and keeps its shape. Mutates and returns
// `content`; running it twice changes nothing.
import { CATALOG } from './catalog.js';

const FALLBACK = 0.04;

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
      if (!o || CATALOG[o.type]) return o;
      removed.add(o.id);
      const { attach, props, pins, ...rest } = o;
      return { ...rest, type: 'box', params: boxSize(o.params) };
    });
  }
  if (content.settings?.terrain === 'arena') content.settings.terrain = 'flat';
  const conns = content.electronics?.connections;
  if (conns) for (const id of removed) delete conns[id];
  const top = content.electronics?.blocks?.blocks;
  if (Array.isArray(top?.blocks)) top.blocks = top.blocks.map(pruneBlock).filter(Boolean);
  return content;
}
