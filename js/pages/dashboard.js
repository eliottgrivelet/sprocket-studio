import { h, clear, toast, confirmDialog, promptDialog, popupMenu, timeAgo, download, modal } from '../ui/dom.js';
import { nav, footer } from '../ui/chrome.js';
import { currentUser } from '../data/db.js';
import { importAssets, exportAssets } from '../data/assets.js';
import * as P from '../data/projects.js';
import { navigate } from '../router.js';

export default function dashboard({ app, tab = 'mine', query }) {
  const u = currentUser();
  if (!u) tab = 'community';
  let q = '';
  let likes = P.myLikes();
  const content = h('div');
  const search = h('input', { class: 'input', style: { maxWidth: '260px' }, placeholder: tab === 'mine' ? 'Search robots' : 'Search builds or makers' });
  search.addEventListener('input', () => { q = search.value.trim().toLowerCase(); render(); });
  const fileIn = h('input', { type: 'file', accept: '.json,application/json', style: { display: 'none' } });
  fileIn.addEventListener('change', async () => {
    const f = fileIn.files[0]; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (data.assets) await importAssets(data.assets, u?.id);
      const row = P.importProject(data); toast(`Imported “${row.title}”`); render(); }
    catch (e) { toast(e.message, 'error'); }
    fileIn.value = '';
  });

  const tabs = h('div', { class: 'tabs' },
    u ? h('button', { class: tab === 'mine' ? 'on' : '', onclick: () => navigate('/dashboard') }, 'My robots') : null,
    h('button', { class: tab === 'community' ? 'on' : '', onclick: () => navigate('/community') }, 'Community'));

  app.append(nav(tab === 'mine' ? '/dashboard' : '/community'), h('main', { class: 'page' },
    h('div', { class: 'dash-head' },
      h('h1', null, tab === 'mine' ? 'Your workshop' : 'Community builds'),
      tabs, h('span', { class: 'grow' }), search,
      tab === 'mine' ? h('button', { class: 'btn', title: 'Import a .json project', onclick: () => fileIn.click() }, '⬆ Import') : null,
      tab === 'mine' ? h('button', { class: 'btn primary', onclick: newRobot }, '＋ New robot') : null, fileIn),
    content), footer());

  async function newRobot() {
    const title = await promptDialog({ title: 'New robot', label: 'What are you building?', placeholder: 'e.g. Stair-climbing spider', ok: 'Create' });
    if (!title) return;
    const row = P.createProject({ title });
    navigate(`/project/${row.id}`);
  }

  function render() {
    clear(content);
    likes = P.myLikes();
    if (tab === 'mine') renderMine(); else renderCommunity();
  }

  function renderMine() {
    const rows = P.listMine().filter((p) => !q || p.title.toLowerCase().includes(q) || (p.description || '').toLowerCase().includes(q));
    if (!rows.length) {
      content.append(q
        ? h('div', { class: 'empty' }, 'No robots match that.')
        : h('div', { class: 'empty' }, h('div', { class: 'big' }, '🤖'), h('h2', null, 'Your workshop is empty.'),
          h('p', null, 'Start from scratch, or fork a community build and make it yours.'),
          h('div', { class: 'row', style: { justifyContent: 'center' } }, h('button', { class: 'btn primary', onclick: newRobot }, '＋ New robot'), h('a', { class: 'btn', href: '#/community' }, 'Browse community'))));
      return;
    }
    content.append(h('div', { class: 'grid' }, ...rows.map(mineCard)));
  }

  function thumb(p, onclick) {
    return h('div', { class: 'thumb', onclick },
      p.thumbnail ? h('img', { src: p.thumbnail, alt: '' }) : h('span', { class: 'ph' }, '🤖'),
      h('div', { class: 'tags' },
        p.status === 'completed' ? h('span', { class: 'badge green' }, '✓ Completed') : null,
        p.is_public ? h('span', { class: 'badge indigo' }, 'Public') : null,
        p.forked_from ? h('span', { class: 'badge' }, 'Fork') : null));
  }

  function mineCard(p) {
    const open = () => navigate(`/project/${p.id}`);
    const menuBtn = h('button', { class: 'btn sm ghost', title: 'More' }, '⋯');
    menuBtn.onclick = () => popupMenu(menuBtn, [
      { label: '✏️ Rename', onClick: async () => { const t = await promptDialog({ title: 'Rename robot', label: 'Name', value: p.title }); if (t) { P.updateProject(p.id, { title: t }); render(); } } },
      p.status === 'completed'
        ? { label: '↺ Mark as in progress', onClick: () => { P.reopen(p.id); render(); } }
        : { label: '✓ Mark completed', onClick: () => { P.markCompleted(p.id); toast('Nice work! 🎉'); render(); } },
      p.is_public
        ? { label: '🔒 Unpublish', onClick: () => { P.unpublish(p.id); toast('Removed from Community'); render(); } }
        : { label: '🌍 Publish to Community', onClick: () => publishFlow(p) },
      { label: '🔗 Copy share link', onClick: () => shareFlow(p) },
      { label: '⧉ Duplicate', onClick: () => { P.fork(p.id); toast('Duplicated'); render(); } },
      { label: '⬇ Download (.json)', onClick: async () => { const full = P.getProject(p.id); download(`${p.title.replace(/[^\w-]+/g, '-')}.json`, JSON.stringify({ title: full.title, description: full.description, content: full.content, assets: await exportAssets(full.content) }, null, 2)); } },
      'sep',
      { label: '🗑 Delete', danger: true, onClick: async () => {
        if (await confirmDialog({ title: 'Delete for good?', body: `“${p.title}” will be gone forever, along with its share links.`, ok: 'Delete', danger: true })) {
          P.deleteProject(p.id); toast('Deleted'); render();
        }
      } },
    ]);
    return h('div', { class: 'card' }, thumb(p, open),
      h('div', { class: 'body' }, h('div', { class: 'title', title: p.title }, p.title),
        h('div', { class: 'meta' }, `Edited ${timeAgo(p.updated_at)}`, p.is_public ? ` · ♥ ${p.likes_count}` : '')),
      h('div', { class: 'actions' }, h('button', { class: 'btn sm primary', onclick: open }, 'Open'), h('span', { class: 'grow' }), menuBtn));
  }

  async function publishFlow(p) {
    const title = await promptDialog({ title: 'Name and publish', label: 'Robot name (shown in Community)', value: p.title === 'Untitled robot' ? '' : p.title, ok: 'Publish', hint: 'Anyone using Sprocket Studio on this device can view and fork it.' });
    if (!title) return;
    P.publish(p.id, title);
    toast('Published to Community 🌍');
    render();
  }

  async function shareFlow(p) {
    const tok = P.getOrCreateShareToken(p.id);
    const url = `${location.origin}${location.pathname}#/share/${tok}`;
    try { await navigator.clipboard.writeText(url); toast('Share link copied'); }
    catch {
      modal((box, close) => box.append(h('h2', null, 'Share link'), h('input', { class: 'input', value: url, readOnly: true, onfocus: (e) => e.target.select() }),
        h('div', { class: 'foot' }, h('button', { class: 'btn primary', onclick: () => close() }, 'Done'))));
    }
  }

  function renderCommunity() {
    const rows = P.listCommunity().filter((p) => !q || p.title.toLowerCase().includes(q) || (p.author_name || '').toLowerCase().includes(q) || (p.description || '').toLowerCase().includes(q));
    if (!rows.length) { content.append(h('div', { class: 'empty' }, q ? 'No builds match that.' : 'Nothing published yet. Be the first!')); return; }
    content.append(h('div', { class: 'grid' }, ...rows.map(communityCard)));
  }

  function communityCard(p) {
    const mine = u && p.user_id === u.id;
    const view = () => navigate(mine ? `/project/${p.id}` : `/view/${p.id}`);
    const liked = likes.has(p.id);
    const likeBtn = h('button', { class: `like ${liked ? 'on' : ''}`, title: u ? (liked ? 'Unlike' : 'Like') : 'Log in to like' }, liked ? '♥' : '♡', ` ${p.likes_count}`);
    likeBtn.onclick = () => {
      if (!u) { navigate('/login?redirect=/community'); return; }
      try { liked ? P.unlike(p.id) : P.like(p.id); render(); } catch (e) { toast(e.message, 'error'); }
    };
    const forkBtn = mine ? null : h('button', { class: 'btn sm', title: 'Copy into your workshop', onclick: () => {
      if (!u) { navigate('/login?redirect=/community'); return; }
      const row = P.fork(p.id); toast('Copied to your workshop'); navigate(`/project/${row.id}`);
    } }, 'Build your own');
    return h('div', { class: 'card' }, thumb(p, view),
      h('div', { class: 'body' }, h('div', { class: 'title', title: p.title }, p.title),
        h('div', { class: 'meta' }, `by ${mine ? 'You' : p.author_name || 'a maker'} · ${timeAgo(p.published_at)}`),
        p.description ? h('div', { class: 'tiny' }, p.description) : null),
      h('div', { class: 'actions' }, h('button', { class: 'btn sm primary', onclick: view }, mine ? 'Open' : 'View'), forkBtn, h('span', { class: 'grow' }), likeBtn));
  }

  render();
  const onStorage = () => render();
  window.addEventListener('storage', onStorage);
  return { cleanup: () => window.removeEventListener('storage', onStorage) };
}
