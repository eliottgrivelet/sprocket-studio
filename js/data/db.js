// Local-first stand-in for the original Supabase backend.
//
// Original (reverse engineered):
//   auth: signUp / signInWithPassword / signInWithOAuth(google) / signOut /
//         resetPasswordForEmail / verifyOtp / updateUser
//   tables: projects, project_likes, project_shares, beta_signups
//   rpc:   get_shared_project(token)
// Row-level security is emulated in data/projects.js (owner-only writes,
// private rows visible only to their owner).
//
// Everything lives in one localStorage key so it syncs across tabs.

const KEY = 'sprocket:db:v1';
const listeners = new Set();

function blank() {
  return { users: [], projects: [], project_likes: [], project_shares: [], project_reports: [], moderators: [], beta_signups: [], session: null, seeded: false };
}

let state = read();

function read() {
  try { return { ...blank(), ...(JSON.parse(localStorage.getItem(KEY)) || {}) }; }
  catch { return blank(); }
}

export function commit() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch (e) {
    console.error(e);
    throw new Error('Browser storage is full. Delete some robots (or their thumbnails) and try again.');
  }
}

export function table(name) { return state[name]; }
export function setTable(name, rows) { state[name] = rows; }
export function getState() { return state; }

// Other tabs: reload and notify auth listeners if the session changed.
window.addEventListener('storage', (e) => {
  if (e.key !== KEY) return;
  const prevUser = state.session?.user_id;
  state = read();
  if (state.session?.user_id !== prevUser) emit();
});

export const uuid = () => crypto.randomUUID();
export const now = () => new Date().toISOString();

async function hash(password, salt) {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function token(bytes = 18) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return btoa(String.fromCharCode(...a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export { token as randomToken };

function emit() { const u = localCurrentUser(); listeners.forEach((fn) => fn(u)); }

function publicUser(u) { return u ? { id: u.id, email: u.email, name: u.name, created_at: u.created_at } : null; }

function localCurrentUser() {
  const s = state.session;
  if (!s) return null;
  return publicUser(state.users.find((u) => u.id === s.user_id));
}

const localAuth = {
  cloud: false,
  providers: [],
  getUser: () => localCurrentUser(),
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },

  async signUp({ name, email, password }) {
    email = String(email || '').trim().toLowerCase();
    name = String(name || '').trim();
    if (!name) throw new Error('Tell us your name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email.');
    if (String(password || '').length < 8) throw new Error('Password must be at least 8 characters.');
    if (state.users.some((u) => u.email === email)) throw new Error('An account with that email already exists.');
    const salt = token(12);
    const user = { id: uuid(), email, name, salt, pw: await hash(password, salt), created_at: now() };
    state.users.push(user);
    state.session = { user_id: user.id, created_at: now() };
    commit(); emit();
    return publicUser(user);
  },

  async signIn({ email, password }) {
    email = String(email || '').trim().toLowerCase();
    const u = state.users.find((x) => x.email === email);
    if (!u || u.system || (await hash(password, u.salt)) !== u.pw) throw new Error('Wrong email or password.');
    state.session = { user_id: u.id, created_at: now() };
    commit(); emit();
    return publicUser(u);
  },

  signOut() { state.session = null; commit(); emit(); },

  // No email server locally: we return the recovery token and the UI shows the link
  // that the original would have emailed (resetPasswordForEmail -> verifyOtp).
  requestReset(email) {
    email = String(email || '').trim().toLowerCase();
    const u = state.users.find((x) => x.email === email && !x.system);
    if (!u) return null; // don't reveal whether the account exists
    u.reset = { token: token(24), expires: Date.now() + 3600_000 };
    commit();
    return u.reset.token;
  },

  async resetPassword(tok, password) {
    if (String(password || '').length < 8) throw new Error('Password must be at least 8 characters.');
    const u = state.users.find((x) => x.reset?.token === tok);
    if (!u || u.reset.expires < Date.now()) throw new Error('This reset link has expired or is invalid.');
    u.salt = token(12);
    u.pw = await hash(password, u.salt);
    delete u.reset;
    state.session = { user_id: u.id, created_at: now() };
    commit(); emit();
  },

  // Removes the account and its robots, likes and share links from this browser.
  async deleteAccount() {
    const id = state.session?.user_id;
    if (!id) throw new Error('You need to be signed in.');
    const mine = new Set(state.projects.filter((p) => p.user_id === id).map((p) => p.id));
    state.projects = state.projects.filter((p) => !mine.has(p.id));
    state.project_likes = state.project_likes.filter((l) => l.user_id !== id && !mine.has(l.project_id));
    state.project_shares = state.project_shares.filter((s) => !mine.has(s.project_id));
    for (const p of state.projects) p.likes_count = state.project_likes.filter((l) => l.project_id === p.id).length;
    state.users = state.users.filter((u) => u.id !== id);
    state.session = null;
    commit(); emit();
    return { files: 0 };
  },

  updateProfile({ name }) {
    const u = state.users.find((x) => x.id === state.session?.user_id);
    if (!u) throw new Error('You need to be signed in.');
    if (name) u.name = String(name).trim().slice(0, 80);
    commit(); emit();
  },
};

// System author for the seeded community examples.
export function ensureSystemUser() {
  let u = state.users.find((x) => x.system);
  if (!u) {
    u = { id: uuid(), email: 'team@sprocket.local', name: 'Sprocket Team', system: true, created_at: now() };
    state.users.push(u);
    commit();
  }
  return u;
}

// ---- which backend: Supabase when configured (js/config.js), otherwise this browser
import * as cloudBackend from './cloud.js';
export const isCloud = cloudBackend.enabled;
export const auth = isCloud ? cloudBackend.auth : localAuth;
export const currentUser = isCloud ? cloudBackend.currentUser : localCurrentUser;
// Before routing: restores the session (and finishes email/OAuth sign-ins in cloud mode).
export async function initAuth() { return isCloud ? cloudBackend.init() : {}; }
