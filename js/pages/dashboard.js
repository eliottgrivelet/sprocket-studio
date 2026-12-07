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
  const search = h('input', { class: 'input dash-search', placeholder: tab === 'mine' ? 'Search robots' : 'Search builds or makers', 'aria-label': tab === 'mine' ? 'Search your robots' : 'Search community builds', type: 'search' });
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

  app.append(nav(tab === 'mine' ? '/dashboard' : '/community'), h('main', { class: 'page' },
    h('div', { class: 'dash-head' },
      h('div', { class: 'dash-title' },
        h('h1', null, tab === 'mine' ? 'My robots' : 'Community'),
        h('p', { class: 'muted' }, tab === 'mine' ? 'Everything on your bench. Only you can see these unless you publish one.' : 'Robots other makers published. Open one to see how it works, or build your own copy.')),
      h('span', { class: 'grow' }), search,
      tab === 'mine' ? h('button', { class: 'btn', title: 'Import a .json project', onclick: () => fileIn.click() }, icon('upload'), 'Import') : null,
      tab === 'mine' ? h('button', { class: 'btn primary', onclick: newRobot }, icon('plus'), 'New robot') : null, fileIn),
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
        : h('div', { class: 'bench empty-bench' },
          h('div', { class: 'empty-sheet' },
            h('span', { class: 'tape-label' }, 'Nothing here yet'),
            h('h2', null, 'Your bench is empty.'),
            h('p', null, 'Open a ready-made robot to see how one works, or start your own from a blank grid.'),
            h('div', { class: 'row' },
              h('button', { class: 'btn tape', onclick: tryExample }, 'Try an example robot'),
              h('button', { class: 'btn', onclick: newRobot }, 'Start a robot')))));
      return;
    }
    // a dashed empty spot at the start of the bench, where the next robot goes
    const newTile = q ? null : h('button', { class: 'new-tile', type: 'button', onclick: newRobot },
      h('span', { class: 'new-frame' }, icon('plus', { size: 30 }), h('span', null, 'New robot')));
    content.append(h('div', { class: 'bench' }, newTile, ...rows.map(mineCard)));
  }

  // The picture, as a print lying on the mat. Clicking it opens the robot.
  function print(p, onclick, label, done) {
    return pressable(h('div', { class: 'print', onclick },
      p.thumbnail ? h('img', { src: p.thumbnail, alt: '' }) : h('span', { class: 'ph' }, icon('robot', { size: 40 })),
      label ? h('span', { class: 'tape-label' }, label) : null,
      done ? h('span', { class: 'done-mark', title: 'Completed' }, icon('check', { size: 14 }), 'Completed') : null), `Open ${p.title || 'robot'}`);
  }

  // One robot on the bench: the print, then one line with its name and buttons, then a quiet meta line.
  function tile(p, { open, label, done, meta, buttons }) {
    return h('article', { class: 'robot' }, print(p, open, label, done),
      h('div', { class: 'robot-line' }, h('h2', { class: 'name', title: p.title }, p.title), ...buttons),
      h('div', { class: 'meta' }, meta));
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
    return tile(p, { open, label: p.is_public ? 'Published' : null, done: p.status === 'completed', buttons: [menuBtn],
      meta: `Edited ${timeAgo(p.updated_at)}${p.is_public ? ` · ${p.likes_count} like${p.likes_count === 1 ? '' : 's'}` : ''}` });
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
    content.append(h('div', { class: 'bench' }, ...rows.map(communityCard)));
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
    const buildOwn = async () => {
      if (!u) { navigate('/login?redirect=/community'); return; }
      let row;
      try { row = await P.fork(p.id); } catch (e) { toast(e.message, 'error'); return; }
      toast('Copied to your workshop'); navigate(`/project/${row.id}`);
    };
    const menuBtn = h('button', { class: 'btn sm ghost', title: 'More', 'aria-label': `More for ${p.title}`, 'aria-haspopup': 'menu' }, icon('more'));
    menuBtn.onclick = () => popupMenu(menuBtn, [
      { label: mine ? 'Open' : 'View', onClick: view },
      mine ? null : { label: 'Build your own', onClick: buildOwn },
      mine ? null : 'sep',
      mine ? null : { label: 'Report this build', onClick: () => reportBuild(p) },
    ]);
    return tile(p, { open: view, buttons: [likeBtn, menuBtn],
      meta: `by ${mine ? 'you' : p.author_name || 'a maker'} · ${timeAgo(p.published_at)}` });
  }

  render();
  const onStorage = () => render();
  window.addEventListener('storage', onStorage);
  return { cleanup: () => window.removeEventListener('storage', onStorage) };
}
