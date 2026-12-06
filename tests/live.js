// Live check against the real Printables API through serve.ps1 (needs internet).
// Open http://localhost:5173/tests/live.html
globalThis.__SPROCKET_MEMORY_ASSETS = true;
const out = [];
const say = (s) => { out.push(s); console.log('[L] ' + s); };
try {
  const PR = await import('../js/data/printables.js');
  const { importMesh } = await import('../js/editor/importer.js');
  const r = await PR.search('servo bracket', 1);
  say(`search: ${r.total} results, first: ${r.hits.slice(0, 3).map((h) => `${h.name} (${h.author})`).join(' / ')}`);
  let done = false;
  for (const hit of r.hits.slice(0, 8)) {
    const t = await PR.thing(hit.id);
    const f = t.files.filter((x) => x.printable).sort((a, b) => a.size - b.size)[0];
    if (!f || f.size > 15e6) continue;
    const { bytes, name } = await PR.downloadFile(t.id, f.id);
    const meta = await importMesh(name || f.name, bytes, { owner: 'live', attribution: { site: 'Printables', title: t.name, author: t.author, license: t.license, url: t.url } });
    say(`imported "${t.name}" file ${f.name}: ${bytes.byteLength} bytes -> ${meta.triangles} triangles, ${meta.size.x.toFixed(1)}x${meta.size.y.toFixed(1)}x${meta.size.z.toFixed(1)} ${meta.unit}, license "${t.license}"`);
    done = true; break;
  }
  document.title = done ? 'LIVE OK' : 'LIVE NOFILE';
} catch (e) { say('ERROR ' + e.message); document.title = 'LIVE FAIL'; }
document.body.textContent = out.join('\n');
