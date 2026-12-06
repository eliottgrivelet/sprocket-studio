// /project/$id (owner, editable) and /view/$id (read-only community view).
// In the original this route hands off to a separate editor origin, passing the
// Supabase session in the URL hash; here the editor is part of the same app.

import { h, toast } from '../ui/dom.js';
import { currentUser } from '../data/db.js';
import * as P from '../data/projects.js';
import { navigate } from '../router.js';
import { reportBuild } from '../ui/report.js';

export default async function editorPage({ app, params, readOnly = false, project: given, backTo }) {
  const u = currentUser();
  let project = given;
  if (!project) {
    app.append(h('div', { class: 'boot' }, h('span', { class: 'spinner' }), h('p', null, 'Loading…')));
    try { project = await P.getProject(params.id); }
    catch (e) { app.innerHTML = ''; app.append(h('div', { class: 'boot' }, h('h1', null, "Can't open this project"), h('p', null, e.message), h('button', { class: 'btn primary', onclick: () => location.reload() }, 'Retry'))); return null; }
    app.innerHTML = '';
  }
  if (!project) {
    app.append(h('div', { class: 'boot' }, h('h1', null, "Can't open this project"),
      h('p', null, "That project doesn't exist or you don't have access to it."),
      h('a', { class: 'btn primary', href: u ? '#/dashboard' : '#/' }, u ? 'Back to dashboard' : 'Home')));
    return null;
  }
  const isOwner = u && project.user_id === u.id;
  if (!isOwner) readOnly = true;
  if (readOnly && isOwner && !given) { navigate(`/project/${project.id}`, { replace: true }); return null; }

  app.append(h('div', { class: 'boot' }, h('span', { class: 'spinner' }), h('p', null, 'Opening your workshop…')));
  let mountEditor;
  try { ({ mountEditor } = await import('../editor/editor.js')); }
  catch (e) {
    console.error(e);
    app.innerHTML = '';
    app.append(h('div', { class: 'boot' }, h('h1', null, "Couldn't open the workshop"), h('p', null, 'The 3D engine failed to load. Check your connection and try again.'),
      h('button', { class: 'btn primary', onclick: () => location.reload() }, 'Retry')));
    return null;
  }
  app.innerHTML = '';
  const cleanup = await mountEditor(app, {
    project, readOnly,
    authorLine: readOnly ? `by ${project.author_name || 'a maker'}` : '',
    save: async (patch) => { const row = await P.updateProject(project.id, patch); project.updated_at = row.updated_at; },
    onExit: () => navigate(backTo || (u ? (readOnly ? '/community' : '/dashboard') : '/community')),
    onReport: isOwner ? null : () => reportBuild(project),
    onFork: async () => {
      if (!u) { navigate(`/login?redirect=${encodeURIComponent(location.hash.slice(1))}`); return; }
      try { const row = await P.fork(project.id, project); toast('Copied to your workshop. Build away!'); navigate(`/project/${row.id}`); }
      catch (e) { toast(e.message, 'error'); }
    },
  });
  return { cleanup };
}
