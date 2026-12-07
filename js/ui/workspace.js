// The editor's own colours ("workspace"), separate from the site's light/dark theme.
// While the editor is open, html[data-workspace] overrides the colour tokens (see
// css/app.css) and html[data-theme] follows the workspace; leaving the editor puts the
// site theme back. 3D views and Blockly recolour on the window 'themechange' event.
import { showTheme } from './theme.js';

const KEY = 'sprocket.workspace';

export const WORKSPACES = {
  graphite: { label: 'Graphite', note: 'Dark grey. Easy on the eyes.', theme: 'dark', swatch: ['#1c1e21', '#26292d', '#4a4f55'] },
  black: { label: 'Black', note: 'As dark as it gets.', theme: 'dark', swatch: ['#0e0f10', '#17191b', '#3b3f43'] },
  light: { label: 'Light', note: 'Bright, for sunny rooms.', theme: 'light', swatch: ['#f5f7f4', '#e6ece7', '#c9d3cc'] },
  green: { label: 'Workshop green', note: 'The cutting mat from the home page.', theme: 'dark', swatch: ['#0f201a', '#163f33', '#2f7a62'] },
};

export function getWorkspace() {
  let w = null;
  try { w = localStorage.getItem(KEY); } catch { /* storage blocked */ }
  return WORKSPACES[w] ? w : 'graphite';
}

const root = () => document.documentElement;

function show(name) {
  root().setAttribute('data-workspace', name);
  showTheme(WORKSPACES[name].theme);
  // also when the theme itself didn't change (graphite -> black), so scenes recolour
  window.dispatchEvent(new CustomEvent('themechange', { detail: WORKSPACES[name].theme }));
}

// Call when the editor opens; returns the function to call when it closes.
export function enterWorkspace() {
  const siteTheme = root().getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  show(getWorkspace());
  return function leave() {
    root().removeAttribute('data-workspace');
    showTheme(siteTheme);
    window.dispatchEvent(new CustomEvent('themechange', { detail: siteTheme }));
  };
}

export function setWorkspace(name) {
  if (!WORKSPACES[name]) return;
  try { localStorage.setItem(KEY, name); } catch { /* storage blocked */ }
  if (root().hasAttribute('data-workspace')) show(name);
}
