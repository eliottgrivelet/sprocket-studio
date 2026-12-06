// /account: change your display name, download everything, delete your account.
import { h, toast, download } from '../ui/dom.js';
import { nav, footer } from '../ui/chrome.js';
import { auth, currentUser, isCloud } from '../data/db.js';
import * as P from '../data/projects.js';
import { listAssets, deleteAsset, exportAssets } from '../data/assets.js';
import { navigate } from '../router.js';

export default function account({ app }) {
  const u = currentUser();
  const name = h('input', { class: 'input', value: u.name, maxLength: 80, autocomplete: 'name', style: { maxWidth: '320px' } });
  const saveBtn = h('button', { class: 'btn primary', type: 'submit' }, 'Save');
  const nameForm = h('form', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } }, name, saveBtn);
  nameForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    saveBtn.disabled = true;
    try { await auth.updateProfile({ name: name.value }); toast('Name updated'); } catch (ex) { toast(ex.message, 'error'); }
    saveBtn.disabled = false;
  });

  const exportBtn = h('button', { class: 'btn' }, '⬇ Download all my data');
  exportBtn.onclick = async () => {
    exportBtn.disabled = true; exportBtn.textContent = 'Preparing…';
    try {
      const list = await P.listMine();
      const projects = [];
      for (const p of list) {
        const full = await P.getProject(p.id);
        projects.push({ ...full, assets: await exportAssets(full.content).catch(() => ({})) });
      }
      download(`sprocket-studio-${new Date().toISOString().slice(0, 10)}.json`,
        JSON.stringify({ exported_at: new Date().toISOString(), account: { email: u.email, name: currentUser().name, created_at: u.created_at }, projects }, null, 1),
        'application/json');
    } catch (ex) { toast(ex.message, 'error'); }
    exportBtn.disabled = false; exportBtn.textContent = '⬇ Download all my data';
  };

  const confirmIn = h('input', { class: 'input', placeholder: 'Type DELETE', 'aria-label': 'Type DELETE to confirm', autocomplete: 'off', style: { maxWidth: '200px' } });
  const delBtn = h('button', { class: 'btn danger', disabled: true }, 'Delete my account');
  confirmIn.addEventListener('input', () => { delBtn.disabled = confirmIn.value.trim() !== 'DELETE'; });
  delBtn.onclick = async () => {
    delBtn.disabled = true; delBtn.textContent = 'Deleting…';
    try {
      const assets = await listAssets(u.id).catch(() => []);
      await auth.deleteAccount();
      for (const a of assets) await deleteAsset(a.id).catch(() => {}); // local copies on this device
      toast('Your account and robots have been deleted.');
      navigate('/', { replace: true });
    } catch (ex) { toast(ex.message, 'error', 6000); delBtn.disabled = false; delBtn.textContent = 'Delete my account'; }
  };

  const modSlot = h('div');
  P.isModerator().then((yes) => { if (yes) modSlot.append(h('section', { class: 'panel-sec' }, h('h2', null, 'Moderation'), h('a', { class: 'btn', href: '#/moderation' }, 'Open reports'))); }).catch(() => {});

  app.append(nav('/account'), h('main', { class: 'page narrow' },
    h('h1', null, 'Account'),
    modSlot,
    h('section', { class: 'panel-sec' },
      h('h2', null, 'Profile'),
      h('p', { class: 'muted' }, `Signed in as ${u.email}.`),
      h('label', { class: 'field' }, 'Display name (shown on your published builds)', nameForm)),
    h('section', { class: 'panel-sec' },
      h('h2', null, 'Your data'),
      h('p', { class: 'muted' }, 'A JSON file with your account details and every robot, including uploaded 3D-print meshes. You can import robots back from the dashboard.'),
      exportBtn),
    h('section', { class: 'panel-sec danger-zone' },
      h('h2', null, 'Delete account'),
      h('p', { class: 'muted' }, isCloud
        ? 'Permanently deletes your account, all your robots (published ones too), your likes, share links and uploaded meshes. This cannot be undone. Copies other people made of your public builds are theirs and stay.'
        : 'Deletes your account and robots from this browser. This cannot be undone.'),
      h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } }, confirmIn, delBtn))),
  footer());
}
