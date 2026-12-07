// Tiny hyperscript helper + UI primitives (toast, modal, confirm, prompt, menu).

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'html') el.innerHTML = v;
      else if (k in el && k !== 'list' && k !== 'form') { try { el[k] = v; } catch { el.setAttribute(k, v); } }
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children) {
    if (c == null || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function clear(el) { while (el.firstChild) el.firstChild.remove(); return el; }

export function toast(msg, kind = 'info', ms = 2600) {
  const t = h('div', { class: `toast ${kind}` }, msg);
  document.getElementById('toasts').append(t);
  setTimeout(() => t.remove(), ms);
  return t;
}

// Make a non-button element behave like one for keyboard and screen-reader users:
// focusable with Tab, announced as a button, activated with Enter or Space.
export function pressable(el, label) {
  el.tabIndex = 0;
  el.setAttribute('role', 'button');
  if (label) el.setAttribute('aria-label', label);
  el.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target === el) { e.preventDefault(); el.click(); }
  });
  return el;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Dialog: announced as one, Tab stays inside, Escape or a click outside closes it,
// and focus goes back to whatever opened it.
export function modal(build) {
  return new Promise((resolve) => {
    const opener = document.activeElement;
    const bg = h('div', { class: 'modal-bg' });
    const close = (v) => {
      bg.remove(); document.removeEventListener('keydown', onKey);
      if (opener?.isConnected) opener.focus?.();
      resolve(v);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { close(null); return; }
      if (e.key !== 'Tab') return;
      const items = [...box.querySelectorAll(FOCUSABLE)].filter((x) => x.offsetParent !== null);
      if (!items.length) { e.preventDefault(); return; }
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || !box.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !box.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(null); });
    const box = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' });
    build(box, close);
    const title = box.querySelector('h1, h2, h3');
    if (title) { title.id ||= `dlg-${Math.random().toString(36).slice(2, 8)}`; box.setAttribute('aria-labelledby', title.id); }
    bg.append(box);
    document.body.append(bg);
    setTimeout(() => {
      const shown = (sel) => [...box.querySelectorAll(sel)].find((x) => x.offsetParent !== null);
      const f = shown('input:not([type=hidden]),textarea,select') || shown('.foot .btn.primary, .foot .btn.danger') || shown(FOCUSABLE);
      (f || box).focus?.();
    }, 30);
  });
}

export function confirmDialog({ title, body, ok = 'OK', danger = false }) {
  return modal((box, close) => {
    box.append(
      h('h2', null, title),
      body ? h('p', { class: 'muted' }, body) : null,
      h('div', { class: 'foot' },
        h('button', { class: 'btn', onclick: () => close(false) }, 'Cancel'),
        h('button', { class: `btn ${danger ? 'danger' : 'primary'}`, onclick: () => close(true) }, ok)),
    );
  });
}

export function promptDialog({ title, label, value = '', placeholder = '', ok = 'Save', hint }) {
  return modal((box, close) => {
    const input = h('input', { class: 'input', value, placeholder, maxLength: 200 });
    const err = h('div', { class: 'error-text' });
    const submit = () => {
      const v = input.value.trim();
      if (!v) { err.textContent = 'Name your robot first.'; return; }
      close(v);
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    box.append(
      h('h2', null, title),
      h('label', { class: 'field' }, label, input),
      hint ? h('div', { class: 'tiny' }, hint) : null,
      err,
      h('div', { class: 'foot' },
        h('button', { class: 'btn', onclick: () => close(null) }, 'Cancel'),
        h('button', { class: 'btn primary', onclick: submit }, ok)),
    );
  });
}

// Popup menu anchored to an element. items: [{label, onClick, danger}] or 'sep'
// Keyboard: opens with focus on the first item, arrows/Home/End move, Escape or Tab
// closes and returns focus to the button that opened it.
let closeOpenMenu = null;
export function popupMenu(anchor, items) {
  if (closeOpenMenu && anchor.getAttribute('aria-expanded') === 'true') { closeOpenMenu(true); return; } // second press closes it
  closeOpenMenu?.(false);
  document.querySelectorAll('.menu').forEach((m) => m.remove());
  const r = anchor.getBoundingClientRect();
  const menu = h('div', { class: 'menu', role: 'menu' });
  const off = (e) => { if (!menu.contains(e.target) && !anchor.contains(e.target)) close(false); };
  function close(refocus) {
    if (!menu.isConnected) return;
    menu.remove();
    anchor.setAttribute('aria-expanded', 'false');
    document.removeEventListener('mousedown', off);
    closeOpenMenu = null;
    if (refocus) anchor.focus();
  }
  closeOpenMenu = close;
  for (const it of items) {
    if (it === 'sep') { menu.append(h('hr', { role: 'separator' })); continue; }
    if (!it) continue;
    menu.append(h('button', { class: it.danger ? 'danger' : '', role: 'menuitem', tabIndex: -1, onclick: () => { close(true); it.onClick(); } }, it.label));
  }
  const btns = () => [...menu.querySelectorAll('button')];
  menu.addEventListener('keydown', (e) => {
    const list = btns(), i = list.indexOf(document.activeElement);
    const to = { ArrowDown: (i + 1) % list.length, ArrowUp: (i - 1 + list.length) % list.length, Home: 0, End: list.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); list[to]?.focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); }
    else if (e.key === 'Tab') { e.preventDefault(); close(true); }
  });
  anchor.setAttribute('aria-expanded', 'true');
  document.body.append(menu);
  const mw = menu.offsetWidth, mh = menu.offsetHeight;
  menu.style.left = Math.min(window.innerWidth - mw - 8, r.left + window.scrollX) + 'px';
  const below = r.bottom + 4 + mh < window.innerHeight;
  menu.style.top = (below ? r.bottom + 4 : r.top - mh - 4) + window.scrollY + 'px';
  btns()[0]?.focus();
  setTimeout(() => { if (menu.isConnected) document.addEventListener('mousedown', off); });
}

export function timeAgo(iso) {
  if (!iso) return '';
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString();
}

export function download(filename, text, type = 'application/json') {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
