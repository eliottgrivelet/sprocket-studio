import { h } from './dom.js';
import { themeButton } from './theme.js';
import { auth, currentUser, isCloud } from '../data/db.js';
import { navigate } from '../router.js';

export function nav(active) {
  const u = currentUser();
  const link = (to, label) => h('a', { href: `#${to}`, class: active === to ? 'on' : '', 'aria-current': active === to ? 'page' : null }, label);
  const skip = h('button', { class: 'skip-link', type: 'button', onclick: () => { const m = document.querySelector('main'); if (m) { m.tabIndex = -1; m.focus(); } } }, 'Skip to content');
  return h('nav', { class: 'nav', 'aria-label': 'Main' },
    skip,
    h('a', { class: 'brand', href: u ? '#/dashboard' : '#/' }, h('img', { src: 'assets/favicon.svg', alt: '' }), 'Sprocket Studio'),
    h('div', { class: 'links' }, u ? link('/dashboard', 'My robots') : null, link('/community', 'Community'), link('/tutorials', 'Tutorials')),
    h('div', { class: 'spacer' }),
    themeButton(h),
    u
      ? [h('a', { class: `btn sm ghost account-link ${active === '/account' ? 'on' : ''}`, href: '#/account', title: 'Account settings' }, `Hi, ${u.name.split(' ')[0]}`),
        h('button', { class: 'btn sm', onclick: async () => { await auth.signOut(); navigate('/'); } }, 'Sign out')]
      : [h('a', { class: 'btn sm ghost', href: '#/login' }, 'Log in'), h('a', { class: 'btn sm primary', href: '#/signup' }, 'Start free')],
  );
}

export function footer() {
  return h('footer', { class: 'footer' },
    h('span', null, '© ', new Date().getFullYear(), ' Sprocket Studio'),
    h('span', null, isCloud ? 'Build, code and simulate robots in your browser.' : 'Runs entirely in your browser. Your robots are saved on this device.'),
    h('a', { href: '#/privacy' }, 'Privacy'),
    h('a', { href: '#/terms' }, 'Terms'),
    h('a', { href: '#/tutorials' }, 'Tutorials'),
  );
}
