// Local (this-browser-only) projects backend. Function-for-function mirror of the original projects module:
//   listMine, getProject, createProject, updateProject, deleteProject,
//   markCompleted, reopen, publish, unpublish, listCommunity,
//   myLikes, like, unlike, fork, getOrCreateShareToken, getSharedProject
// Row-level security from the original Supabase policies is enforced here.

import { table, setTable, commit, uuid, now, currentUser, randomToken } from './db.js';

export const COLUMNS = ['id', 'user_id', 'title', 'description', 'status', 'thumbnail', 'created_at', 'updated_at',
  'completed_at', 'is_public', 'published_at', 'author_name', 'likes_count', 'forked_from', 'hidden_at'];

export const EMPTY_CONTENT = () => ({ version: '1.1', objects: [] });

function requireUser() {
  const u = currentUser();
  if (!u) throw new Error('You need to be signed in.');
  return u;
}

const pick = (row) => Object.fromEntries(COLUMNS.map((c) => [c, row[c] ?? null]));
const clone = (x) => (x == null ? x : structuredClone(x));

// RLS: you can read a row if it's yours or it's public.
function canRead(row, u) { return row.is_public || (u && row.user_id === u.id) || isModerator(); }
function owned(id) {
  const u = requireUser();
  const row = table('projects').find((p) => p.id === id);
  if (!row || row.user_id !== u.id) throw new Error("That project doesn't exist or you don't have access to it.");
  return row;
}

export function listMine() {
  const u = requireUser();
  return table('projects').filter((p) => p.user_id === u.id)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at)).map(pick);
}

export function getProject(id) {
  const row = table('projects').find((p) => p.id === id);
  return row && canRead(row, currentUser()) ? clone(row) : null;
}

export function createProject({ title, description, content } = {}, asUser) {
  const u = asUser || requireUser();
  const t = now();
  const row = {
    id: uuid(), user_id: u.id,
    title: title?.trim() || 'Untitled robot',
    description: description?.trim() || '',
    content: content || EMPTY_CONTENT(),
    status: 'draft', thumbnail: null,
    created_at: t, updated_at: t, completed_at: null,
    is_public: false, published_at: null, author_name: u.name, likes_count: 0, forked_from: null,
  };
  table('projects').push(row);
  commit();
  return clone(row);
}

const HIDDEN_MSG = "A moderator hid this build, so it can't be published. If you think that's a mistake, email hello@sprocket-studio.com.";
const WRITABLE = new Set(['title', 'description', 'content', 'status', 'thumbnail', 'completed_at', 'is_public']);

export function updateProject(id, patch) {
  const row = owned(id);
  if (patch.is_public && row.hidden_at) throw new Error(HIDDEN_MSG);
  for (const [k, v] of Object.entries(patch)) if (WRITABLE.has(k)) row[k] = v;
  if ('is_public' in patch) {
    row.published_at = patch.is_public ? (row.published_at || now()) : null;
    row.author_name = currentUser().name;
  }
  row.updated_at = now();
  commit();
  return clone(row);
}

export function deleteProject(id) {
  owned(id);
  setTable('projects', table('projects').filter((p) => p.id !== id));
  setTable('project_likes', table('project_likes').filter((l) => l.project_id !== id));
  setTable('project_shares', table('project_shares').filter((s) => s.project_id !== id));
  setTable('project_reports', table('project_reports').filter((r) => r.project_id !== id));
  commit();
}

export const markCompleted = (id) => updateProject(id, { status: 'completed', completed_at: now() });
export const reopen = (id) => updateProject(id, { status: 'draft', completed_at: null });
export const publish = (id, title) => updateProject(id, title ? { title, is_public: true } : { is_public: true });
export const unpublish = (id) => updateProject(id, { is_public: false });

// Ordered like the original: likes desc, then newest published.
export function listCommunity({ limit = 120 } = {}) {
  return table('projects').filter((p) => p.is_public)
    .sort((a, b) => (b.likes_count - a.likes_count) || (b.published_at || '').localeCompare(a.published_at || ''))
    .slice(0, limit).map(pick);
}

export function myLikes() {
  const u = currentUser();
  if (!u) return new Set();
  return new Set(table('project_likes').filter((l) => l.user_id === u.id).map((l) => l.project_id));
}

// likes_count is maintained like a DB trigger would.
function recount(projectId) {
  const p = table('projects').find((x) => x.id === projectId);
  if (p) p.likes_count = table('project_likes').filter((l) => l.project_id === projectId).length;
}

export function like(projectId) {
  const u = requireUser();
  const p = table('projects').find((x) => x.id === projectId);
  if (!p || !p.is_public) throw new Error('That build is no longer public.');
  // unique (project_id, user_id): duplicate insert (23505) is ignored, as in the original.
  if (!table('project_likes').some((l) => l.project_id === projectId && l.user_id === u.id)) {
    table('project_likes').push({ project_id: projectId, user_id: u.id, created_at: now() });
    recount(projectId); commit();
  }
}

export function unlike(projectId) {
  const u = requireUser();
  setTable('project_likes', table('project_likes').filter((l) => !(l.project_id === projectId && l.user_id === u.id)));
  recount(projectId); commit();
}

export function fork(projectId) {
  const u = requireUser();
  const src = getProject(projectId) || getSharedRaw(projectId);
  if (!src) throw new Error("Couldn't find that robot.");
  const row = createProject({ title: `${src.title || 'Robot'} (copy)`.slice(0, 200), description: src.description, content: clone(src.content) }, u);
  const stored = table('projects').find((p) => p.id === row.id);
  stored.thumbnail = src.thumbnail ?? null;
  stored.forked_from = src.id;
  commit();
  return clone(stored);
}

export function getOrCreateShareToken(projectId) {
  owned(projectId);
  const existing = table('project_shares').filter((s) => s.project_id === projectId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (existing) return existing.token;
  const tok = randomToken(18);
  table('project_shares').push({ project_id: projectId, token: tok, created_at: now() });
  commit();
  return tok;
}

// SECURITY DEFINER rpc in the original: anyone holding the token can read the project.
export function getSharedProject(tok) {
  const s = table('project_shares').find((x) => x.token === tok);
  if (!s) return null;
  const p = table('projects').find((x) => x.id === s.project_id);
  return p && (!p.hidden_at || p.user_id === currentUser()?.id) ? clone(p) : null;
}
function getSharedRaw(id) {
  // Allows forking a private project you reached through a share link.
  const shared = table('project_shares').some((s) => s.project_id === id);
  return shared && !table('projects').find((p) => p.id === id)?.hidden_at ? clone(table('projects').find((p) => p.id === id)) : null;
}

export function importProject(json) {
  const data = typeof json === 'string' ? JSON.parse(json) : json;
  const content = data.content && Array.isArray(data.content.objects) ? data.content
    : Array.isArray(data.objects) ? data : null;
  if (!content) throw new Error("That file isn't a robot project.");
  return createProject({ title: data.title || content.name || 'Imported robot', description: data.description || '', content });
}

// ---------------------------------------------------------------- reports + moderation
// Mirrors report_project / is_moderator / moderation_queue / moderate_project in schema.sql.
// Locally, moderators are the user ids in the "moderators" table (tests add them directly).
const REASONS = ['inappropriate', 'spam', 'copyright', 'other'];
export function reportProject(projectId, reason, details) {
  const u = currentUser();
  if (!u) throw new Error('Log in to report a build.');
  if (!REASONS.includes(reason)) throw new Error('Pick a reason.');
  const p = table('projects').find((x) => x.id === projectId);
  if (!p || !(p.is_public || table('project_shares').some((s) => s.project_id === projectId))) throw new Error("Couldn't find that build.");
  const reports = table('project_reports');
  if (reports.some((r) => r.project_id === projectId && r.reporter_id === u.id && !r.resolved_at)) return;
  const dayAgo = new Date(Date.now() - 864e5).toISOString();
  if (reports.filter((r) => r.reporter_id === u.id && r.created_at > dayAgo).length >= 20) {
    throw new Error("You've sent a lot of reports today. Email hello@sprocket-studio.com if something urgent needs attention.");
  }
  reports.push({ id: uuid(), project_id: projectId, reporter_id: u.id, reason, details: (details || '').trim().slice(0, 1000) || null, created_at: now(), resolved_at: null, resolution: null });
  commit();
}
export function isModerator() {
  const u = currentUser();
  return !!u && table('moderators').some((m) => m.user_id === u.id);
}
function requireModerator() { if (!isModerator()) throw new Error('Moderators only.'); }
export function moderationQueue() {
  requireModerator();
  const open = table('project_reports').filter((r) => !r.resolved_at).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const by = new Map();
  for (const r of open) {
    const p = table('projects').find((x) => x.id === r.project_id);
    if (!p) continue;
    if (!by.has(p.id)) by.set(p.id, { project_id: p.id, title: p.title, author_name: p.author_name, owner_id: p.user_id, is_public: p.is_public, hidden_at: p.hidden_at || null, thumbnail: p.thumbnail, reports: 0, reasons: [], details: [], first_reported: r.created_at });
    const q = by.get(p.id);
    q.reports++; if (!q.reasons.includes(r.reason)) q.reasons.push(r.reason); if (r.details) q.details.push(r.details);
  }
  return [...by.values()];
}
export function moderateProject(projectId, action) {
  requireModerator();
  if (!['hide', 'restore', 'dismiss'].includes(action)) throw new Error('Unknown action.');
  const p = table('projects').find((x) => x.id === projectId);
  if (p && action === 'hide') Object.assign(p, { hidden_at: now(), is_public: false, published_at: null });
  if (p && action === 'restore') p.hidden_at = null;
  for (const r of table('project_reports')) {
    if (r.project_id === projectId && !r.resolved_at) Object.assign(r, { resolved_at: now(), resolution: action === 'hide' ? 'hidden' : 'dismissed' });
  }
  commit();
}
