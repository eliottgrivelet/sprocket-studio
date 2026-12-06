import { route, resolve, navigate, parseHash } from './router.js';
import { currentUser, initAuth, isCloud } from './data/db.js';
import { installErrorReporting } from './ui/errors.js';
import { seedIfNeeded } from './data/seed.js';
import { toast } from './ui/dom.js';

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
route('/moderation', () => import('./pages/moderation.js'), { guard: requireAuth });
route('/account', () => import('./pages/account.js'), { guard: requireAuth });
route('/privacy', () => import('./pages/legal.js').then((m) => ({ default: m.privacy })));
route('/terms', () => import('./pages/legal.js').then((m) => ({ default: m.terms })));

async function boot() {
  if (isCloud) installErrorReporting(async (args) => (await import('./data/cloud.js')).client().rpc('report_error', args));
  let next = null;
  try {
    const r = await initAuth();
    next = r.next;
    if (r.error) setTimeout(() => toast(r.error, 'error', 8000), 300);
  } catch (e) {
    console.error(e);
    setTimeout(() => toast("Couldn't reach the server. You can browse, but signing in won't work until it's back.", 'error', 8000), 300);
  }
  await seedIfNeeded().catch((e) => console.warn('seed failed', e));
  if (next) history.replaceState(null, '', `#${next}`);
  else if (!parseHash().path || location.hash === '') history.replaceState(null, '', '#/');
  resolve();
}
boot();
