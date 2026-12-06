// Projects API on Supabase. Same functions as projects-local.js, all async.
// Permissions are enforced by row-level security in supabase/schema.sql; the
// checks here only give friendlier errors.

import { client, currentUser } from './cloud.js';
import { randomToken } from './db.js';

export const COLUMNS = ['id', 'user_id', 'title', 'description', 'status', 'thumbnail', 'created_at', 'updated_at',
  'completed_at', 'is_public', 'published_at', 'author_name', 'likes_count', 'forked_from', 'hidden_at'];
const LIST = COLUMNS.join(',');
const WRITABLE = new Set(['title', 'description', 'content', 'status', 'thumbnail', 'completed_at', 'is_public']);

function requireUser() {
  const u = currentUser();
  if (!u) throw new Error('You need to be signed in.');
  return u;
}
function check({ data, error }, what = 'That request') {
  if (error) {
    if (error.code === 'PGRST116') throw new Error("That project doesn't exist or you don't have access to it.");
    if (error.code === 'P0001') throw new Error(error.message); // raised by our own SQL functions: already friendly
    if (/JWT|token/i.test(error.message)) throw new Error('Your session expired. Log in again.');
    if (/Failed to fetch|NetworkError/i.test(error.message)) throw new Error("Can't reach the server. Check your connection.");
    throw new Error(`${what} failed: ${error.message}`);
  }
  return data;
}

export async function listMine() {
  const u = requireUser();
  return check(await client().from('projects').select(LIST).eq('user_id', u.id).order('updated_at', { ascending: false }), 'Loading your robots');
}

export async function getProject(id) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data, error } = await client().from('projects').select('*').eq('id', id).maybeSingle();
  if (error) check({ error }, 'Opening the project');
  return data || null;
}

export async function createProject({ title, description, content } = {}) {
  requireUser();
  const row = { title: title?.trim() || 'Untitled robot', description: description?.trim() || '' };
  if (content) row.content = content;
  return check(await client().from('projects').insert(row).select('*').single(), 'Creating the robot');
}

export async function updateProject(id, patch) {
  requireUser();
  const row = Object.fromEntries(Object.entries(patch).filter(([k]) => WRITABLE.has(k)));
  return check(await client().from('projects').update(row).eq('id', id).select(LIST).single(), 'Saving');
}

export async function deleteProject(id) {
  requireUser();
  check(await client().from('projects').delete().eq('id', id), 'Deleting');
}

export const markCompleted = (id) => updateProject(id, { status: 'completed', completed_at: new Date().toISOString() });
export const reopen = (id) => updateProject(id, { status: 'draft', completed_at: null });
export const publish = (id, title) => updateProject(id, title ? { title, is_public: true } : { is_public: true });
export const unpublish = (id) => updateProject(id, { is_public: false });

export async function listCommunity({ limit = 120 } = {}) {
  return check(await client().from('projects').select(LIST).eq('is_public', true)
    .order('likes_count', { ascending: false }).order('published_at', { ascending: false }).limit(limit), 'Loading community builds');
}

export async function myLikes() {
  const u = currentUser();
  if (!u) return new Set();
  const rows = check(await client().from('project_likes').select('project_id').eq('user_id', u.id), 'Loading likes');
  return new Set(rows.map((r) => r.project_id));
}

export async function like(projectId) {
  requireUser();
  const { error } = await client().from('project_likes').insert({ project_id: projectId });
  if (error && error.code !== '23505') { // already liked: fine
    if (error.code === '42501') throw new Error('That build is no longer public.');
    check({ error }, 'Liking');
  }
}

export async function unlike(projectId) {
  const u = requireUser();
  check(await client().from('project_likes').delete().eq('project_id', projectId).eq('user_id', u.id), 'Unliking');
}

// given: the project as already loaded (a share-link view passes its token along).
export async function fork(projectId, given) {
  requireUser();
  return check(await client().rpc('fork_project', { p_source: projectId, p_token: given?.share_token || null }).single(), 'Copying');
}

export async function getOrCreateShareToken(projectId) {
  requireUser();
  const existing = check(await client().from('project_shares').select('token').eq('project_id', projectId)
    .order('created_at', { ascending: false }).limit(1), 'Making a share link');
  if (existing.length) return existing[0].token;
  const token = randomToken(24);
  check(await client().from('project_shares').insert({ project_id: projectId, token }), 'Making a share link');
  return token;
}

export async function getSharedProject(token) {
  if (!/^[\w-]{20,64}$/.test(token || '')) return null;
  const rows = check(await client().rpc('get_shared_project', { p_token: token }), 'Opening the shared robot');
  const p = rows?.[0];
  return p ? { ...p, share_token: token } : null;
}

// ---------------------------------------------------------------- reports + moderation (schema.sql)
export async function reportProject(projectId, reason, details) {
  if (!currentUser()) throw new Error('Log in to report a build.');
  check(await client().rpc('report_project', { p_project: projectId, p_reason: reason, p_details: details || null }), 'Sending the report');
}
export async function isModerator() {
  if (!currentUser()) return false;
  const { data, error } = await client().rpc('is_moderator');
  return !error && data === true;
}
export async function moderationQueue() {
  return check(await client().rpc('moderation_queue'), 'Loading reports') || [];
}
export async function moderateProject(projectId, action) {
  check(await client().rpc('moderate_project', { p_project: projectId, p_action: action }), 'Moderating');
}
