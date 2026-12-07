// A short step-by-step tour: highlights one element at a time with a tip next to it.
// Keyboard: Enter/→ next, ← back, Escape ends it. Steps whose target isn't visible
// (e.g. a side panel hidden in a phone drawer) are shown centred instead.
import { h } from './dom.js';

export const TOUR_KEY = 'sprocket.tour.editor';
export const tourSeen = () => { try { return localStorage.getItem(TOUR_KEY) === 'done'; } catch { return true; } };
const markSeen = () => { try { localStorage.setItem(TOUR_KEY, 'done'); } catch { /* ignore */ } };

// steps: [{ target: () => Element|null, title, body }]
export function startTour(steps) {
  document.querySelector('.tour')?.remove();
  let i = 0;
  const opener = document.activeElement;
  const spot = h('div', { class: 'tour-spot', 'aria-hidden': 'true' });
  const titleEl = h('h2', { id: 'tour-title' });
  const bodyEl = h('p');
  const count = h('span', { class: 'tiny' });
  const back = h('button', { class: 'btn sm', type: 'button', onclick: () => go(i - 1) }, 'Back');
  const next = h('button', { class: 'btn sm primary', type: 'button', onclick: () => go(i + 1) });
  const skip = h('button', { class: 'btn sm ghost', type: 'button', onclick: () => end() }, 'Skip tour');
  const card = h('div', { class: 'tour-card', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'tour-title', 'aria-describedby': 'tour-body' },
    titleEl, bodyEl, h('div', { class: 'row' }, count, h('span', { class: 'grow' }), skip, back, next));
  bodyEl.id = 'tour-body';
  const root = h('div', { class: 'tour' }, spot, card);

  const place = () => {
    const s = steps[i];
    const el = s.target?.();
    const r = el?.getBoundingClientRect();
    const visible = r && r.width > 4 && r.height > 4 && r.bottom > 0 && r.right > 0 && r.left < innerWidth && r.top < innerHeight;
    const vw = innerWidth, vh = innerHeight, cw = Math.min(320, vw - 24);
    card.style.width = `${cw}px`;
    if (!visible) {
      spot.style.display = 'none'; root.classList.add('centred');
      card.style.left = `${(vw - cw) / 2}px`; card.style.top = `${Math.max(12, vh / 2 - card.offsetHeight / 2)}px`;
      return;
    }
    root.classList.remove('centred'); spot.style.display = '';
    const pad = 6;
    Object.assign(spot.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
    const ch = card.offsetHeight, gap = 14;
    let left, top;
    if (r.right + gap + cw < vw) { left = r.right + gap; top = r.top; } // right of it
    else if (r.left - gap - cw > 0) { left = r.left - gap - cw; top = r.top; } // left of it
    else if (r.bottom + gap + ch < vh) { left = r.left; top = r.bottom + gap; } // below
    else { left = r.left; top = r.top - gap - ch; } // above
    card.style.left = `${Math.min(Math.max(12, left), vw - cw - 12)}px`;
    card.style.top = `${Math.min(Math.max(12, top), vh - ch - 12)}px`;
  };

  function go(n) {
    if (n >= steps.length) { end(); return; }
    i = Math.max(0, n);
    const s = steps[i];
    titleEl.textContent = s.title; bodyEl.textContent = s.body;
    count.textContent = `${i + 1} of ${steps.length}`;
    back.disabled = i === 0;
    next.textContent = i === steps.length - 1 ? 'Start building' : 'Next';
    place();
    next.focus();
  }
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); end(); }
    else if (e.key === 'ArrowRight') go(i + 1);
    else if (e.key === 'ArrowLeft') go(i - 1);
  };
  function end() {
    markSeen();
    root.remove();
    removeEventListener('resize', place); document.removeEventListener('keydown', onKey, true);
    if (opener?.isConnected) opener.focus?.();
  }
  addEventListener('resize', place);
  document.addEventListener('keydown', onKey, true);
  document.body.append(root);
  go(0);
  return { end, go: (n) => go(n) };
}

// The editor tour. `q` finds elements inside the editor.
export function editorTour(q) {
  return startTour([
    { target: () => q('.ed-left'), title: 'Add parts', body: 'Pick shapes, motors, wheels, sensors and more from the Parts panel. Click one to drop it on the grid.' },
    { target: () => q('.ed-view'), title: 'Move around', body: 'Drag to orbit, scroll to zoom, click a part to select it. W moves it, E rotates it, F frames the view.' },
    { target: () => q('.ed-right'), title: 'Change a part', body: 'The panel on the right edits the selected part: size, colour, position, and which motor a wheel is attached to.' },
    { target: () => q('.modes'), title: 'Build, wire, code, test', body: 'Work left to right. Each step gets a tick when it is done: wheels on motors, every part wired, code that compiles. Build it for real lists what to buy.' },
    { target: () => q('.modes button:last-child'), title: 'Test', body: 'Press Test to watch it drive with real physics before you build it. Everything saves automatically, and you can replay this tour from the More menu.' },
  ]);
}
