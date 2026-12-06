// Local (this-browser-only) projects backend. Function-for-function mirror of the original projects module:
//   listMine, getProject, createProject, updateProject, deleteProject,
//   markCompleted, reopen, publish, unpublish, listCommunity,
//   myLikes, like, unlike, fork, getOrCreateShareToken, getSharedProject
// Row-level security from the original Supabase policies is enforced here.

import { table, setTable, commit, uuid, now, currentUser, randomToken } from './db.js';

export const COLUMNS = ['id', 'user_id', 'title', 'description', 'status', 'thumbnail', 'created_at', 'updated_at',
  'completed_at', 'is_public', 'published_at', 'author_name', 'likes_count', 'forked_from'];

export const EMPTY_CONTENT = () => ({ version: '1.1', objects: [] });

function requireUser() {
  const u = currentUser();
  if (!u) throw new Error('You need to be signed in.');
  return u;
}

const pick = (row) => Object.fromEntries(COLUMNS.map((c) => [c, row[c] ?? null]));
const clone = (x) => (x == null ? x : structuredClone(x));

// RLS: you can read a row if it's yours or it's public.
function canRead(row, u) { return row.is_public || (u && row.user_id === u.id); }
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

const WRITABLE = new Set(['title', 'description', 'content', 'status', 'thumbnail', 'completed_at', 'is_public']);

export function updateProject(id, patch) {
  const row = owned(id);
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
  commit();
}

export const markCompleted = (id) => updateProject(id, { status: 'completed', completed_at: now() });
export const reopen = (id) => updateProject(id, { status: 'draft', completed_at: null });
export const publish = (id, title) => updateProject(id, title ? { title, is_public: true } : { is_public: true });
export const unpublish = (id) => updateProject(id, { is_public: false });

// Ordered like the original: likes desc, then newest published.
export function listCommunity() {
  return table('projects').filter((p) => p.is_public)
    .sort((a, b) => (b.likes_count - a.likes_count) || (b.published_at || '').localeCompare(a.published_at || ''))
    .map(pick);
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
  return p ? clone(p) : null;
}
function getSharedRaw(id) {
  // Allows forking a private project you reached through a share link.
  const shared = table('project_shares').some((s) => s.project_id === id);
  return shared ? clone(table('projects').find((p) => p.id === id)) : null;
}

export function importProject(json) {
  const data = typeof json === 'string' ? JSON.parse(json) : json;
  const content = data.content && Array.isArray(data.content.objects) ? data.content
    : Array.isArray(data.objects) ? data : null;
  if (!content) throw new Error("That file isn't a robot project.");
  return createProject({ title: data.title || content.name || 'Imported robot', description: data.description || '', content });
}
