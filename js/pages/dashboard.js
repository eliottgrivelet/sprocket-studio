import { h, clear, toast, confirmDialog, promptDialog, popupMenu, timeAgo, download, modal, pressable } from '../ui/dom.js';
import { nav, footer } from '../ui/chrome.js';
import { currentUser } from '../data/db.js';
import { importAssets, exportAssets } from '../data/assets.js';
import * as P from '../data/projects.js';
import { navigate } from '../router.js';
import { reportBuild } from '../ui/report.js';
import { icon } from '../ui/icons.js';

export default function dashboard({ app, tab = 'mine', query }) {
  const u = currentUser();
  if (!u) tab = 'community';
  let q = '';
  let likes = new Set();
  const content = h('div');
  const search = h('input', { class: 'input', style: { maxWidth: '260px' }, placeholder: tab === 'mine' ? 'Search robots' : 'Search builds or makers', 'aria-label': tab === 'mine' ? 'Search your robots' : 'Search community builds', type: 'search' });
  search.addEventListener('input', () => { q = search.value.trim().toLowerCase(); render(); });
  const fileIn = h('input', { type: 'file', accept: '.json,application/json', style: { display: 'none' } });
  fileIn.addEventListener('change', async () => {
    const f = fileIn.files[0]; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (data.assets) await importAssets(data.assets, u?.id);
      const row = await P.importProject(data); toast(`Imported “${row.title}”`); render(); }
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
      tab === 'mine' ? h('button', { class: 'btn', title: 'Import a .json project', onclick: () => fileIn.click() }, icon('upload'), 'Import') : null,
      tab === 'mine' ? h('button', { class: 'btn primary', onclick: newRobot }, '＋ New robot') : null, fileIn),
    content), footer());

  async function newRobot() {
    const title = await promptDialog({ title: 'New robot', label: 'What are you building?', placeholder: 'e.g. Stair-climbing spider', ok: 'Create' });
    if (!title) return;
    let row;
    try { row = await P.createProject({ title }); } catch (e) { toast(e.message, 'error'); return; }
    navigate(`/project/${row.id}`);
  }

  // A working robot to explore: the line follower (it has wiring, code and a track).
  async function tryExample() {
    let row;
    try {
      const { EXAMPLES } = await import('../data/seed.js');
      const ex = EXAMPLES.lineFollower();
      row = await P.createProject({ title: ex.title, description: ex.description, content: ex.content });
    } catch (e) { toast(e.message, 'error'); return; }
    navigate(`/project/${row.id}`);
  }

  let renderSeq = 0;
  async function render() {
    const seq = ++renderSeq;
    if (!content.childElementCount) content.append(h('div', { class: 'empty' }, h('span', { class: 'spinner' })));
    try {
      const [l, rows] = await Promise.all([P.myLikes(), tab === 'mine' ? P.listMine() : P.listCommunity()]);
      if (seq !== renderSeq) return; // a newer render started
      likes = l;
      clear(content);
      if (tab === 'mine') renderMine(rows); else renderCommunity(rows);
    } catch (e) {
      if (seq !== renderSeq) return;
      clear(content);
      content.append(h('div', { class: 'empty' }, h('p', { class: 'error-text' }, e.message), h('button', { class: 'btn', onclick: () => render() }, 'Try again')));
    }
  }
  // run a project action, then refresh; errors become toasts
  const act = (fn, msg) => async () => { try { await fn(); if (msg) toast(msg); } catch (e) { toast(e.message, 'error'); } render(); };

  function renderMine(all) {
    const rows = all.filter((p) => !q || p.title.toLowerCase().includes(q) || (p.description || '').toLowerCase().includes(q));
    if (!rows.length) {
      content.append(q
        ? h('div', { class: 'empty' }, 'No robots match that.')
        : h('div', { class: 'empty' }, h('div', { class: 'big' }, icon('robot', { size: 48 })), h('h2', null, 'Your workshop is empty.'),
          h('p', null, 'New here? Open a ready-made robot to see how it works, start from scratch, or copy a community build.'),
          h('div', { class: 'row', style: { justifyContent: 'center', flexWrap: 'wrap' } },
            h('button', { class: 'btn primary', onclick: tryExample }, 'Try an example robot'),
            h('button', { class: 'btn', onclick: newRobot }, '＋ New robot'),
            h('a', { class: 'btn', href: '#/community' }, 'Browse community'))));
      return;
    }
    content.append(h('div', { class: 'grid' }, ...rows.map(mineCard)));
  }

  function thumb(p, onclick) {
    return pressable(h('div', { class: 'thumb', onclick },
      p.thumbnail ? h('img', { src: p.thumbnail, alt: '' }) : h('span', { class: 'ph' }, icon('robot', { size: 36 })),
      h('div', { class: 'tags' },
        p.status === 'completed' ? h('span', { class: 'badge green' }, icon('check', { size: 14 }), 'Completed') : null,
        p.is_public ? h('span', { class: 'badge indigo' }, 'Public') : null,
        p.forked_from ? h('span', { class: 'badge' }, 'Fork') : null)), `Open ${p.title || 'robot'}`);
  }

  function mineCard(p) {
    const open = () => navigate(`/project/${p.id}`);
    const menuBtn = h('button', { class: 'btn sm ghost', title: 'More', 'aria-label': `More for ${p.title}`, 'aria-haspopup': 'menu' }, icon('more'));
    menuBtn.onclick = () => popupMenu(menuBtn, [
      { label: 'Rename', onClick: async () => { const t = await promptDialog({ title: 'Rename robot', label: 'Name', value: p.title }); if (t) await act(() => P.updateProject(p.id, { title: t }))(); } },
      p.status === 'completed'
        ? { label: 'Mark as in progress', onClick: act(() => P.reopen(p.id)) }
        : { label: 'Mark completed', onClick: act(() => P.markCompleted(p.id), 'Marked completed') },
      p.is_public
        ? { label: 'Unpublish', onClick: act(() => P.unpublish(p.id), 'Removed from Community') }
        : { label: 'Publish to Community', onClick: () => publishFlow(p) },
      { label: 'Copy share link', onClick: () => shareFlow(p) },
      { label: 'Duplicate', onClick: act(() => P.fork(p.id), 'Duplicated') },
      { label: 'Download file (.json)', onClick: async () => { const full = await P.getProject(p.id); download(`${p.title.replace(/[^\w-]+/g, '-')}.json`, JSON.stringify({ title: full.title, description: full.description, content: full.content, assets: await exportAssets(full.content) }, null, 2)); } },
      'sep',
      { label: 'Delete', danger: true, onClick: async () => {
        if (await confirmDialog({ title: 'Delete for good?', body: `“${p.title}” will be gone forever, along with its share links.`, ok: 'Delete', danger: true })) {
          await act(() => P.deleteProject(p.id), 'Deleted')();
        }
      } },
    ]);
    return h('div', { class: 'card' }, thumb(p, open),
      h('div', { class: 'body' }, h('div', { class: 'title', title: p.title }, p.title),
        h('div', { class: 'meta' }, `Edited ${timeAgo(p.updated_at)}`, p.is_public ? `, ${p.likes_count} like${p.likes_count === 1 ? '' : 's'}` : '')),
      h('div', { class: 'actions' }, h('button', { class: 'btn sm primary', onclick: open }, 'Open'), h('span', { class: 'grow' }), menuBtn));
  }

  async function publishFlow(p) {
    const title = await promptDialog({ title: 'Name and publish', label: 'Robot name (shown in Community)', value: p.title === 'Untitled robot' ? '' : p.title, ok: 'Publish', hint: P.isCloud ? 'Anyone can view it, like it and build their own copy.' : 'Anyone using Sprocket Studio on this device can view and fork it.' });
    if (!title) return;
    await act(() => P.publish(p.id, title), 'Published to Community')();
  }

  async function shareFlow(p) {
    let tok;
    try { tok = await P.getOrCreateShareToken(p.id); } catch (e) { toast(e.message, 'error'); return; }
    const url = `${location.origin}${location.pathname}#/share/${tok}`;
    try { await navigator.clipboard.writeText(url); toast('Share link copied'); }
    catch {
      modal((box, close) => box.append(h('h2', null, 'Share link'), h('input', { class: 'input', value: url, readOnly: true, onfocus: (e) => e.target.select() }),
        h('div', { class: 'foot' }, h('button', { class: 'btn primary', onclick: () => close() }, 'Done'))));
    }
  }

  function renderCommunity(all) {
    const rows = all.filter((p) => !q || p.title.toLowerCase().includes(q) || (p.author_name || '').toLowerCase().includes(q) || (p.description || '').toLowerCase().includes(q));
    if (!rows.length) { content.append(h('div', { class: 'empty' }, q ? 'No builds match that.' : 'Nothing published yet. Be the first!')); return; }
    content.append(h('div', { class: 'grid' }, ...rows.map(communityCard)));
  }

  function communityCard(p) {
    const mine = u && p.user_id === u.id;
    const view = () => navigate(mine ? `/project/${p.id}` : `/view/${p.id}`);
    const liked = likes.has(p.id);
    const likeName = `${u ? (liked ? 'Unlike' : 'Like') : 'Log in to like'} ${p.title}, ${p.likes_count} like${p.likes_count === 1 ? '' : 's'}`;
    const likeBtn = h('button', { class: `like ${liked ? 'on' : ''}`, title: u ? (liked ? 'Unlike' : 'Like') : 'Log in to like', 'aria-label': likeName, 'aria-pressed': u ? String(liked) : null }, icon(liked ? 'liked' : 'like'), ` ${p.likes_count}`);
    likeBtn.onclick = () => {
      if (!u) { navigate('/login?redirect=/community'); return; }
      likeBtn.disabled = true;
      act(() => (liked ? P.unlike(p.id) : P.like(p.id)))();
    };
    const forkBtn = mine ? null : h('button', { class: 'btn sm', title: 'Copy into your workshop', onclick: async () => {
      if (!u) { navigate('/login?redirect=/community'); return; }
      let row;
      try { row = await P.fork(p.id); } catch (e) { toast(e.message, 'error'); return; }
      toast('Copied to your workshop'); navigate(`/project/${row.id}`);
    } }, 'Build your own');
    const flagBtn = mine ? null : h('button', { class: 'btn sm ghost flag', title: 'Report this build', 'aria-label': `Report ${p.title}`, onclick: () => reportBuild(p) }, icon('report'));
    return h('div', { class: 'card' }, thumb(p, view),
      h('div', { class: 'body' }, h('div', { class: 'title', title: p.title }, p.title),
        h('div', { class: 'meta' }, `by ${mine ? 'You' : p.author_name || 'a maker'} · ${timeAgo(p.published_at)}`),
        p.description ? h('div', { class: 'tiny' }, p.description) : null),
      h('div', { class: 'actions' }, h('button', { class: 'btn sm primary', onclick: view }, mine ? 'Open' : 'View'), forkBtn, h('span', { class: 'grow' }), flagBtn, likeBtn));
  }

  render();
  const onStorage = () => render();
  window.addEventListener('storage', onStorage);
  return { cleanup: () => window.removeEventListener('storage', onStorage) };
}
