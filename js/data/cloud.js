// Supabase backend: auth + client. Only loaded when js/config.js has a Supabase URL.
//
// Email links and OAuth use the PKCE flow, which returns to
//   <site>/?code=...&next=/some/route
// (a query string, so it doesn't clash with the hash router). init() exchanges the
// code for a session and then sends the app to #<next>.

import { CONFIG } from '../config.js';

export const enabled = !!(CONFIG.supabaseUrl && CONFIG.supabaseAnonKey);

let sb = null;
let user = null; // { id, email, name, created_at }
const listeners = new Set();
let recovering = false; // signed in through a password-reset link

export function client() {
  if (!sb) throw new Error('Supabase is not initialised.');
  return sb;
}

const siteRoot = () => `${location.origin}${location.pathname}`;
const returnTo = (next) => `${siteRoot()}?next=${encodeURIComponent(next)}`;

async function loadProfile(u) {
  if (!u) return null;
  const meta = u.user_metadata || {};
  let name = meta.name || meta.full_name || meta.user_name || (u.email || '').split('@')[0] || 'Maker';
  const { data } = await sb.from('profiles').select('name').eq('id', u.id).maybeSingle();
  if (data?.name) name = data.name;
  return { id: u.id, email: u.email, name, created_at: u.created_at };
}

async function setUser(u) {
  const prev = user?.id;
  user = await loadProfile(u);
  if (user?.id !== prev) listeners.forEach((fn) => fn(user));
}

// Call once before routing. Returns the route to open if we arrived from an email/OAuth link.
export async function init() {
  const { createClient } = globalThis.__SPROCKET_TEST_SUPABASE || await import('../../vendor/supabase/supabase-js.js'); // test pages can swap in a fake
  sb = createClient(CONFIG.supabaseUrl, CONFIG.supabaseAnonKey, {
    auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  const q = new URLSearchParams(location.search);
  let next = q.get('next');
  let error = q.get('error_description');
  if (q.get('token_hash') && q.get('type')) {
    // email links from the templates in supabase/emails/ (work on any device)
    const { error: e } = await sb.auth.verifyOtp({ token_hash: q.get('token_hash'), type: q.get('type') });
    if (e) error = /expired|invalid/i.test(e.message) ? 'That link has expired or was already used. Ask for a new one.' : e.message;
    if (q.get('type') === 'recovery' && !e) recovering = true;
  } else if (q.get('code')) {
    // OAuth (and PKCE email links opened in the same browser)
    const { error: e } = await sb.auth.exchangeCodeForSession(q.get('code'));
    if (e) error = /code verifier/i.test(e.message) ? 'Open that link in the same browser you signed up with, or log in here.' : e.message;
  }
  if (q.has('code') || q.has('token_hash') || q.has('next') || q.has('error')) {
    // drop ?code=... from the address bar (and history) once used
    history.replaceState(null, '', `${location.pathname}${next ? `#${next}` : location.hash}`);
  }
  if (next && !/^\/[\w\-/?=&%.]*$/.test(next)) next = null; // only same-site hash routes
  const { data } = await sb.auth.getSession();
  await setUser(data.session?.user || null);
  sb.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') recovering = true;
    // defer: supabase-js warns against awaiting other calls inside this callback
    setTimeout(() => setUser(session?.user || null), 0);
  });
  if (next === '/reset-password') recovering = true;
  return { next, error };
}

export const currentUser = () => user;

const friendly = (e) => {
  const m = e?.message || String(e);
  if (/Invalid login credentials/i.test(m)) return 'Wrong email or password.';
  if (/Email not confirmed/i.test(m)) return 'Confirm your email first: check your inbox for the link we sent.';
  if (/User already registered/i.test(m)) return 'An account with that email already exists.';
  if (/rate limit|too many/i.test(m)) return 'Too many attempts. Wait a minute and try again.';
  return m;
};
const check = ({ data, error }) => { if (error) throw new Error(friendly(error)); return data; };

export const auth = {
  cloud: true,
  providers: CONFIG.authProviders || ['google', 'github'],
  getUser: () => user,
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },

  // Returns { user } when signed straight in, or { confirm: true } when an email confirmation was sent.
  async signUp({ name, email, password, next = '/dashboard' }) {
    name = String(name || '').trim().slice(0, 80);
    if (!name) throw new Error('Tell us your name.');
    if (String(password || '').length < 8) throw new Error('Password must be at least 8 characters.');
    const data = check(await sb.auth.signUp({ email: String(email).trim(), password, options: { data: { name }, emailRedirectTo: returnTo(next) } }));
    if (data.session) { await setUser(data.user); return { user }; }
    return { confirm: true };
  },

  async signIn({ email, password }) {
    const data = check(await sb.auth.signInWithPassword({ email: String(email).trim(), password }));
    await setUser(data.user);
    return user;
  },

  async sendMagicLink(email, next = '/dashboard') {
    check(await sb.auth.signInWithOtp({ email: String(email).trim(), options: { emailRedirectTo: returnTo(next), shouldCreateUser: true } }));
  },

  async signInWithProvider(provider, next = '/dashboard') {
    check(await sb.auth.signInWithOAuth({ provider, options: { redirectTo: returnTo(next) } }));
    // the browser is now navigating to the provider
  },

  async signOut() { await sb.auth.signOut(); await setUser(null); },

  // Emails a reset link; always resolves (doesn't reveal whether the account exists).
  async requestReset(email) {
    const { error } = await sb.auth.resetPasswordForEmail(String(email).trim(), { redirectTo: returnTo('/reset-password') });
    if (error && /rate limit/i.test(error.message)) throw new Error(friendly(error));
    return null;
  },

  // After arriving from the reset email (session already established by init()).
  async resetPassword(_token, password) {
    if (String(password || '').length < 8) throw new Error('Password must be at least 8 characters.');
    if (!user) throw new Error('This reset link has expired or is invalid. Ask for a new one.');
    check(await sb.auth.updateUser({ password }));
    recovering = false;
  },
  get recovering() { return recovering; },

  // Deletes the account and everything in it: mesh files first (Storage API, so the
  // files really go), then the user (projects, likes, share links follow by cascade).
  async deleteAccount() {
    if (!user) throw new Error('You need to be signed in.');
    const files = check(await sb.rpc('my_mesh_files')).map((r) => (typeof r === 'string' ? r : Object.values(r)[0]));
    for (let i = 0; i < files.length; i += 100) check(await sb.storage.from('meshes').remove(files.slice(i, i + 100)));
    check(await sb.rpc('delete_my_account'));
    await sb.auth.signOut().catch(() => {});
    await setUser(null);
    return { files: files.length };
  },

  async updateProfile({ name }) {
    if (!user) throw new Error('You need to be signed in.');
    name = String(name || '').trim().slice(0, 80);
    if (!name) return;
    check(await sb.from('profiles').update({ name }).eq('id', user.id));
    user = { ...user, name };
    listeners.forEach((fn) => fn(user));
  },
};
