// "Find parts online" window: pick a site -> search -> open a model -> pick a file -> import.
//   Thingiverse  searched here through our server (it keeps the app token)
//   Printables   blocks requests from cloud servers and allows no cross-site calls,
//                so, like MakerWorld, we open its own search in a new tab and
//                the user drops the downloaded file in
//   MakerWorld   no public API and downloads need a Bambu login (same approach)
import { h, clear, modal } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import * as TV from '../data/thingiverse.js';

const kb = (n) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

export const SITES = {
  thingiverse: { label: 'Thingiverse', api: TV, noun: 'Thing' },
  printables: {
    label: 'Printables',
    external: {
      search: (q) => `https://www.printables.com/search/models?q=${encodeURIComponent(q)}`,
      model: (id) => `https://www.printables.com/model/${id}`,
      why: "Printables doesn't let other websites search it, so it opens in a new tab. ",
      steps: ['Find a model there, click ', 'Download', ' (choose the STL files), then drop a file onto the 3D view. It becomes a part like any upload.'],
    },
  },
  makerworld: {
    label: 'MakerWorld',
    external: {
      search: (q) => `https://makerworld.com/en/search/models?keyword=${encodeURIComponent(q)}`,
      why: "It has no public API, and downloads need a Bambu Lab sign-in, so it can't be searched from here. ",
      steps: ['Find a model there, click ', 'Download', ' (STL or 3MF), then drop the file onto the 3D view. It becomes a part like any upload.'],
    },
  },
};
let lastSite = 'thingiverse';
const memory = {}; // per-site last query/page, kept while the page is open

// Which site/model a pasted URL points at (or null).
export function parseModelUrl(url) {
  const s = String(url);
  let m = s.match(/thingiverse\.com\/thing:(\d+)/);
  if (m) return { site: 'thingiverse', id: m[1] };
  m = s.match(/printables\.com\/(?:[a-z]{2}\/)?model\/(\d+)/);
  if (m) return { site: 'printables', id: m[1] };
  if (/makerworld\.com/.test(s)) return { site: 'makerworld', id: null };
  return null;
}

// onImport({ bytes, name, attribution }) -> Promise; resolves when the part is added.
export function openPartsSearch({ onImport, site = lastSite, initialThing = null }) {
  return modal((box, close) => {
    box.classList.add('tv-modal');
    const tabs = h('div', { class: 'cat-tabs tv-sites' });
    const body = h('div', { class: 'tv-body' });
    box.append(h('div', { class: 'tv-head' }, h('h2', null, 'Find parts online'),
      h('button', { class: 'btn sm ghost', title: 'Close', 'aria-label': 'Close', onclick: () => close(null) }, icon('cross'))), tabs, body);
    const msg = (text, cls = 'tiny') => h('div', { class: cls, style: { padding: '18px 4px' } }, text);

    function setSite(id, thingId = null) {
      site = lastSite = id;
      clear(tabs);
      tabs.append(...Object.entries(SITES).map(([k, s]) =>
        h('button', { class: k === id ? 'on' : '', onclick: () => setSite(k) }, s.label)));
      start(thingId);
    }

    async function start(thingId) {
      const S = SITES[site];
      if (S.external) return showExternal(thingId);
      clear(body); body.append(msg('Checking connection…'));
      const st = await S.api.status();
      if (st.configured) { if (thingId) showThing(thingId); else showSearch(); }
      else if (st.code === 'no_server') { clear(body); body.append(msg(st.error, 'error-text')); }
      else if (st.canConfigure === false) { clear(body); body.append(msg('Thingiverse search is not set up on this site yet. Try the Printables or MakerWorld tabs, or import a file from your computer.', 'muted')); }
      else showConnect(null, thingId);
    }

    function showExternal(modelId) {
      const S = SITES[site], X = S.external;
      clear(body);
      const open = (url) => window.open(url, '_blank', 'noopener');
      const q = h('input', { class: 'input', placeholder: `Search ${S.label}…`, value: memory[site]?.q || '' });
      const go = () => {
        const term = q.value.trim(); if (!term) return;
        memory[site] = { q: term };
        open(X.search(term));
      };
      q.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      const [a, b, c] = X.steps;
      body.append(
        modelId && X.model ? h('div', { class: 'row', style: { marginBottom: '10px' } },
          h('button', { class: 'btn primary', onclick: () => open(X.model(modelId)) }, `Open this model on ${S.label}`, icon('external', { size: 14 }))) : null,
        h('div', { class: 'row' }, q, h('button', { class: modelId ? 'btn' : 'btn primary', onclick: go }, `Open on ${S.label}`, icon('external', { size: 14 }))),
        h('div', { class: 'tv-note' }, h('b', null, `${S.label} opens in a new tab. `), X.why, a, h('b', null, b), c),
        h('div', { class: 'tiny' }, 'Tip: Thingiverse can be searched right here, and its files import in one click.'));
      setTimeout(() => q.focus(), 30);
    }

    function showConnect(error, thingId) {
      clear(body);
      const input = h('input', { class: 'input', placeholder: 'Paste your Thingiverse App Token', autocomplete: 'off', spellcheck: false });
      const err = h('div', { class: 'error-text' }, error || '');
      const btn = h('button', { class: 'btn primary' }, 'Connect');
      const go = async () => {
        if (!input.value.trim()) return;
        btn.disabled = true; btn.textContent = 'Checking…'; err.textContent = '';
        try { await TV.connect(input.value.trim()); if (thingId) showThing(thingId); else showSearch(); }
        catch (e) { err.textContent = e.message; btn.disabled = false; btn.textContent = 'Connect'; }
      };
      btn.onclick = go;
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      body.append(
        h('p', { class: 'muted', style: { margin: 0 } }, 'Thingiverse needs a free app token to search (one-time setup):'),
        h('ol', { class: 'tv-steps' },
          h('li', null, 'Sign in at ', h('a', { href: 'https://www.thingiverse.com/apps/create', target: '_blank', rel: 'noopener' }, 'thingiverse.com/apps/create'), '.'),
          h('li', null, 'Create a "Web App" (any name, e.g. "My robot workshop"). Agree to the terms.'),
          h('li', null, 'Copy the ', h('b', null, 'App Token'), ' it shows you and paste it below.')),
        h('div', { class: 'row' }, input, btn), err,
        h('div', { class: 'tiny' }, 'The token is saved on this computer by the local server (in .thingiverse-token) and never sent to the browser or anywhere else.'));
      setTimeout(() => input.focus(), 30);
    }

    function showSearch() {
      const S = SITES[site], mem = (memory[site] ||= { q: '', page: 1 });
      clear(body);
      const q = h('input', { class: 'input', placeholder: `Search ${S.label}: gear, wheel hub, servo bracket, robot arm…`, value: mem.q });
      const results = h('div', { class: 'tv-results' });
      const doSearch = async (page = 1) => {
        const term = q.value.trim(); if (!term) return;
        mem.q = term; mem.page = page;
        const forSite = site;
        clear(results); results.append(msg('Searching…'));
        try {
          const r = await S.api.search(term, page);
          if (forSite !== site) return; // user switched tabs meanwhile
          clear(results);
          if (!r.hits.length) { results.append(msg(`Nothing found for “${term}”.`)); return; }
          const grid = h('div', { class: 'tv-grid' }, ...r.hits.map((t) =>
            h('button', { class: 'tv-card', onclick: () => showThing(t.id) },
              t.thumbnail ? h('img', { src: t.thumbnail, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer', onerror: (e) => e.target.replaceWith(h('div', { class: 'tv-noimg' }, icon('mesh', { size: 28 }))) }) : h('div', { class: 'tv-noimg' }, icon('mesh', { size: 28 })),
              h('div', { class: 'tv-name' }, t.name),
              h('div', { class: 'tiny' }, `${t.author}, ${t.likes} likes`))));
          const pages = Math.ceil(r.total / 24);
          results.append(...[h('div', { class: 'tiny', style: { margin: '0 0 8px' } }, `${r.total.toLocaleString()}${r.more ? "+" : ""} results`), grid,
            pages > 1 ? h('div', { class: 'row', style: { justifyContent: 'center', marginTop: '10px' } },
              h('button', { class: 'btn sm', disabled: page <= 1, onclick: () => doSearch(page - 1) }, icon('back'), 'Previous'),
              h('span', { class: 'tiny' }, `Page ${page} of ${pages}`),
              h('button', { class: 'btn sm', disabled: page >= pages, onclick: () => doSearch(page + 1) }, 'Next', icon('forward'))) : null].filter(Boolean));
        } catch (e) {
          if (forSite !== site) return;
          if (e.code === 'not_configured') return showConnect();
          clear(results); results.append(msg(e.message, 'error-text'));
        }
      };
      q.addEventListener('keydown', (e) => { if (e.key === 'Enter') doSearch(1); });
      body.append(h('div', { class: 'row' }, q, h('button', { class: 'btn primary', onclick: () => doSearch(1) }, 'Search')), results,
        site === 'thingiverse' ? h('div', { class: 'tiny', style: { textAlign: 'right' } }, h('a', { href: '#', onclick: (e) => { e.preventDefault(); showConnect(); } }, 'Change token')) : null);
      if (mem.q) doSearch(mem.page);
      setTimeout(() => q.focus(), 30);
    }

    async function showThing(id) {
      const S = SITES[site];
      clear(body); body.append(msg('Loading files…'));
      let t;
      try { t = await S.api.thing(id); }
      catch (e) { clear(body); body.append(msg(e.message, 'error-text'), h('button', { class: 'btn sm', onclick: showSearch }, icon('back'), 'Back')); return; }
      clear(body);
      const files = t.files.filter((f) => f.printable);
      const status = h('div', { class: 'tiny' });
      const list = h('div', { class: 'tv-files' }, ...files.map((f) => {
        const b = h('button', { class: 'btn sm primary' }, 'Add to robot');
        b.onclick = async () => {
          b.disabled = true; b.textContent = 'Downloading…'; status.textContent = '';
          try {
            const { bytes } = await S.api.downloadFile(t.id, f.id);
            b.textContent = 'Converting…';
            await onImport({ bytes, name: f.name, attribution: { site: S.label, title: t.name, author: t.author, license: t.license, url: t.url } });
            close(true);
          } catch (e) { status.textContent = e.message; status.className = 'error-text'; b.disabled = false; b.textContent = 'Add to robot'; }
        };
        return h('div', { class: 'tv-file' }, h('span', { class: 'grow' }, f.name), h('span', { class: 'tiny' }, kb(f.size)), b);
      }));
      body.append(
        h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: showSearch }, icon('back'), 'Results'),
          h('a', { class: 'tiny', href: t.url, target: '_blank', rel: 'noopener', style: { marginLeft: 'auto' } }, `Open on ${S.label}`, icon('external', { size: 14 }))),
        h('div', { class: 'tv-thing' },
          t.thumbnail ? h('img', { src: t.thumbnail, alt: '', referrerPolicy: 'no-referrer', onerror: (e) => e.target.remove() }) : null,
          h('div', null, h('h3', { style: { margin: '0 0 4px' } }, t.name), h('div', { class: 'tiny' }, `by ${t.author}`),
            h('div', { class: 'tv-license' }, `License: ${t.license}`))),
        files.length ? list : h('div', { class: 'tiny' }, `This ${S.noun} has no STL / 3MF / OBJ files to import.`),
        status,
        h('div', { class: 'tiny' }, 'Credit stays attached to the part. Check the license before sharing or selling prints.'));
    }

    setSite(site, initialThing);
  });
}
