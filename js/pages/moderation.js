// /moderation: open reports, grouped by build. Only moderators (supabase table
// public.moderators) can load the queue; everyone else gets a short explanation.
import { h, toast, timeAgo, confirmDialog } from '../ui/dom.js';
import { nav, footer } from '../ui/chrome.js';
import * as P from '../data/projects.js';

const REASON = { inappropriate: 'Inappropriate', spam: 'Spam', copyright: 'Copied', other: 'Other' };

export default async function moderation({ app }) {
  const list = h('div', { class: 'modq', 'aria-live': 'polite' }, h('span', { class: 'spinner' }));
  app.append(nav('/moderation'), h('main', { class: 'page narrow' },
    h('h1', null, 'Reports'),
    h('p', { class: 'muted' }, 'Hiding a build unpublishes it, turns off its share links and stops copies. The maker keeps it in their workshop and can\'t republish it unless you restore it.'),
    list), footer());

  if (!(await P.isModerator())) {
    list.replaceChildren(h('div', { class: 'empty' }, 'This page is for moderators.'));
    return;
  }

  // Fill an empty Community with the 4 example robots, published by the signed-in account.
  const seedBtn = h('button', { class: 'btn' }, 'Publish the example robots');
  seedBtn.onclick = async () => {
    seedBtn.disabled = true; seedBtn.textContent = 'Publishing…';
    try {
      const [{ EXAMPLES }, { renderThumbnail }] = await Promise.all([import('../data/seed.js'), import('../editor/thumb.js')]);
      const have = new Set((await P.listMine()).filter((p) => p.is_public).map((p) => p.title));
      let n = 0;
      for (const make of [EXAMPLES.blocksDemo, EXAMPLES.avoider, EXAMPLES.lineFollower, EXAMPLES.battleBot]) {
        const ex = make();
        if (have.has(ex.title)) continue;
        const row = await P.createProject({ title: ex.title, description: ex.description, content: ex.content });
        await P.updateProject(row.id, { thumbnail: renderThumbnail(ex.content), status: 'completed', completed_at: new Date().toISOString() });
        await P.publish(row.id);
        n++;
      }
      toast(n ? `Published ${n} example robot${n === 1 ? '' : 's'} to Community` : 'They are already published');
    } catch (e) { toast(e.message, 'error'); }
    seedBtn.disabled = false; seedBtn.textContent = 'Publish the example robots';
  };
  list.before(h('section', { class: 'panel-sec' }, h('h2', null, 'Starter robots'),
    h('p', { class: 'muted' }, 'Publishes the 4 example robots under the account you are signed in as (skips any already published). Use it once to fill an empty Community.'),
    seedBtn));

  async function load() {
    let rows;
    try { rows = await P.moderationQueue(); } catch (e) { list.replaceChildren(h('p', { class: 'error-text' }, e.message)); return; }
    if (!rows.length) { list.replaceChildren(h('div', { class: 'empty' }, 'No open reports. 🎉')); return; }
    list.replaceChildren(...rows.map(item));
  }

  const act = (id, action, msg) => async (e) => {
    if (action === 'hide' && !(await confirmDialog({ title: 'Hide this build?', body: 'It leaves Community straight away. You can restore it later.', ok: 'Hide it', danger: true }))) return;
    e.target.disabled = true;
    try { await P.moderateProject(id, action); toast(msg); } catch (x) { toast(x.message, 'error'); }
    load();
  };

  function item(r) {
    return h('article', { class: 'item' },
      r.thumbnail ? h('img', { src: r.thumbnail, alt: '' }) : h('div', { class: 'noimg' }),
      h('div', null,
        h('h2', { class: 'h3', style: { margin: 0 } }, r.title),
        h('div', { class: 'tiny' }, `by ${r.author_name || 'a maker'} · ${r.reports} report${r.reports == 1 ? '' : 's'}, first ${timeAgo(r.first_reported)}`,
          r.hidden_at ? ' · hidden' : r.is_public ? ' · public' : ' · not public (share link)'),
        h('div', { class: 'row', style: { gap: '6px', marginTop: '6px', flexWrap: 'wrap' } }, ...(r.reasons || []).map((x) => h('span', { class: 'badge' }, REASON[x] || x))),
        r.details?.length ? h('ul', null, ...r.details.map((d) => h('li', null, d))) : null),
      h('div', { class: 'acts' },
        h('a', { class: 'btn sm', href: `#/view/${r.project_id}`, target: '_blank', rel: 'noopener' }, 'View'),
        r.hidden_at
          ? h('button', { class: 'btn sm', onclick: act(r.project_id, 'restore', 'Restored') }, 'Restore')
          : h('button', { class: 'btn sm danger', onclick: act(r.project_id, 'hide', 'Hidden from Community') }, 'Hide'),
        h('button', { class: 'btn sm ghost', onclick: act(r.project_id, 'dismiss', 'Reports dismissed') }, 'Dismiss')));
  }
  load();
}
