import { route, resolve, navigate, parseHash } from './router.js';
import { currentUser } from './data/db.js';
import { seedIfNeeded } from './data/seed.js';

// RequireAuth equivalent: bounce to /login?redirect=<path>.
const requireAuth = ({ path }) => {
  if (currentUser()) return true;
  navigate(`/login?redirect=${encodeURIComponent(path)}`, { replace: true });
  return false;
};
// Signed-in users skip the auth pages.
const guestOnly = ({ query }) => {
  if (!currentUser()) return true;
  navigate(query.get('redirect') || '/dashboard', { replace: true });
  return false;
};

route('/', () => import('./pages/landing.js'));
route('/login', () => import('./pages/auth.js').then((m) => ({ default: m.login })), { guard: guestOnly });
route('/signup', () => import('./pages/auth.js').then((m) => ({ default: m.signup })), { guard: guestOnly });
route('/forgot-password', () => import('./pages/auth.js').then((m) => ({ default: m.forgot })));
route('/reset-password', () => import('./pages/auth.js').then((m) => ({ default: m.reset })));
route('/dashboard', () => import('./pages/dashboard.js'), { guard: requireAuth });
route('/community', () => import('./pages/dashboard.js').then((m) => ({ default: (ctx) => m.default({ ...ctx, tab: 'community' }) })));
route('/tutorials', () => import('./pages/tutorials.js'));
route('/project/$id', () => import('./pages/editor-page.js'), { guard: requireAuth });
route('/view/$id', () => import('./pages/editor-page.js').then((m) => ({ default: (ctx) => m.default({ ...ctx, readOnly: true }) })));
route('/share/$token', () => import('./pages/share.js'));

seedIfNeeded().catch((e) => console.warn('seed failed', e)).finally(() => {
  if (!parseHash().path || location.hash === '') history.replaceState(null, '', '#/');
  resolve();
});
