// /share/$token: anyone with the link can view (read-only) and fork.
// Equivalent of the original's get_shared_project(token) RPC.
import { h } from '../ui/dom.js';
import { getSharedProject } from '../data/projects.js';
import editorPage from './editor-page.js';

export default async function share({ app, params }) {
  let project;
  try { project = await getSharedProject(params.token); } catch { project = null; }
  if (!project) {
    app.append(h('div', { class: 'boot' }, h('h1', null, 'Link expired or invalid'),
      h('p', null, 'Ask the owner for a fresh share link.'), h('a', { class: 'btn primary', href: '#/' }, 'Go to Sprocket Studio')));
    return null;
  }
  return editorPage({ app, params: { id: project.id }, readOnly: true, project, backTo: '/community' });
}
