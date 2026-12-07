import { h, popupMenu } from './dom.js';
import { icon } from './icons.js';
import { themeButton } from './theme.js';
import { auth, currentUser, isCloud } from '../data/db.js';
import { navigate } from '../router.js';

export function nav(active) {
  const u = currentUser();
  const link = (to, label) => h('a', { href: `#${to}`, class: active === to ? 'on' : '', 'aria-current': active === to ? 'page' : null }, label);
  const skip = h('button', { class: 'skip-link', type: 'button', onclick: () => { const m = document.querySelector('main'); if (m) { m.tabIndex = -1; m.focus(); } } }, 'Skip to content');
  return h('nav', { class: 'nav', 'aria-label': 'Main' },
    skip,
    h('a', { class: 'brand', href: u ? '#/dashboard' : '#/' }, h('img', { src: 'assets/favicon.svg', alt: '', width: 30, height: 30 }), h('span', null, 'Sprocket Studio')),
    h('div', { class: 'links' }, u ? link('/dashboard', 'My robots') : null, link('/community', 'Community'), link('/tutorials', 'Tutorials')),
    h('div', { class: 'spacer' }),
    themeButton(h),
    u
      ? accountMenu(u, active)
      : [h('a', { class: 'btn sm ghost', href: '#/login' }, 'Log in'), h('a', { class: 'btn sm primary', href: '#/signup' }, 'Start a robot')],
  );
}

// Signed in: one button with the maker's first name; Account and Sign out live in its menu.
// Names from Google/GitHub aren't trimmed, and may start with an emoji: never index blindly.
export const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || 'maker';
export const initialOf = (name) => ([...String(name || '').trim()][0] || 'm').toUpperCase();

function accountMenu(u, active) {
  const first = firstName(u.name);
  const b = h('button', { class: `btn sm ghost account-link ${active === '/account' ? 'on' : ''}`, type: 'button', 'aria-haspopup': 'menu', title: 'Account' },
    h('span', { class: 'avatar', 'aria-hidden': 'true' }, initialOf(first)), h('span', { class: 'who' }, first), icon('down', { size: 14 }));
  b.onclick = () => popupMenu(b, [
    { label: 'Account settings', onClick: () => navigate('/account') },
    { label: 'Sign out', onClick: async () => { await auth.signOut(); navigate('/'); } },
  ]);
  return b;
}

export function footer() {
  return h('footer', { class: 'footer' },
    h('span', null, '© ', new Date().getFullYear(), ' Sprocket Studio'),
    h('span', null, isCloud ? 'Build, wire, code and test robots in your browser.' : 'Runs entirely in your browser. Your robots are saved on this device.'),
    h('a', { href: '#/privacy' }, 'Privacy'),
    h('a', { href: '#/terms' }, 'Terms'),
    h('a', { href: '#/tutorials' }, 'Tutorials'),
  );
}
