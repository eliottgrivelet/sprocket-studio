import { icon } from './icons.js';
// Light / dark theme. js/theme-boot.js applies it before first paint; this module
// switches it, follows the device setting when nothing is saved, and tells the 3D
// views (window 'themechange' event) so they can recolour.
const KEY = 'sprocket.theme';
const media = window.matchMedia?.('(prefers-color-scheme: light)');

export const getTheme = () => (document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark');

// Show a theme without saving it as the site choice (the editor workspace uses this).
export function showTheme(t) { apply(t); }

function apply(t) {
  if (getTheme() === t && document.documentElement.hasAttribute('data-theme')) return;
  document.documentElement.setAttribute('data-theme', t);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'light' ? '#f5f7f4' : '#0f201a');
  window.dispatchEvent(new CustomEvent('themechange', { detail: t }));
}

export function setTheme(t) {
  try { localStorage.setItem(KEY, t); } catch { /* ignore */ }
  apply(t);
}
export const toggleTheme = () => setTheme(getTheme() === 'light' ? 'dark' : 'light');

// Follow the device while the visitor hasn't picked one.
media?.addEventListener?.('change', (e) => {
  let saved = null; try { saved = localStorage.getItem(KEY); } catch { /* ignore */ }
  if (document.documentElement.hasAttribute('data-workspace')) return; // the editor has its own colours
  if (saved !== 'light' && saved !== 'dark') apply(e.matches ? 'light' : 'dark');
});
if (!document.documentElement.hasAttribute('data-theme')) apply(media?.matches ? 'light' : 'dark');

// Colours for three.js scenes, read from the CSS variables of the current theme.
export function sceneColors() {
  const cs = getComputedStyle(document.documentElement);
  const v = (n, d) => cs.getPropertyValue(n).trim() || d;
  return {
    bg: v('--scene-bg', '#0f201a'), ground: v('--scene-ground', '#163f33'),
    grid1: v('--scene-grid-1', '#2f7a62'), grid2: v('--scene-grid-2', '#24614d'),
    accent: v('--tape', '#f2c230'), mat: v('--mat', '#163f33'),
  };
}

// The toggle button used in the site nav and the editor top bar.
export function themeButton(h, cls = 'btn sm ghost') {
  const b = h('button', { class: `${cls} theme-toggle`, type: 'button' });
  const sync = () => {
    const light = getTheme() === 'light';
    b.replaceChildren(icon(light ? 'moon' : 'sun'));
    b.title = light ? 'Switch to dark theme' : 'Switch to light theme';
    b.setAttribute('aria-label', b.title);
  };
  b.onclick = () => { toggleTheme(); };
  const on = () => { if (!b.isConnected) { window.removeEventListener('themechange', on); return; } sync(); };
  window.addEventListener('themechange', on);
  sync();
  return b;
}
