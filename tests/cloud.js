// End-to-end test of the app's hosted (Supabase) mode: the real cloud.js,
// projects-cloud.js and assets.js against real Postgres (PGlite) with the real
// schema and row-level security, through tests/fake-supabase.js. Logs "[C] PASS|FAIL".
import { makeDb } from './pg.js';
import { makeFakeSupabase } from './fake-supabase.js';

const results = [];
const log = (s) => { console.log(s); const p = document.createElement('pre'); p.textContent = s; document.body.append(p); };
async function test(name, fn) {
  try { const r = await fn(); results.push(true); log(`[C] PASS ${name} -- ${r ?? ''}`); }
  catch (e) { results.push(false); log(`[C] FAIL ${name} -- ${e.message}`); console.error(e); }
}
const assert = (c, m) => { if (!c) throw new Error(m); };
const throws = async (fn) => { try { await fn(); return null; } catch (e) { return e.message; } };

const { db, as } = await makeDb();
const fake = makeFakeSupabase({ db, as });
globalThis.__SPROCKET_TEST_CONFIG = { supabaseUrl: 'https://fake.supabase.co', supabaseAnonKey: 'anon-key', authProviders: ['google', 'github'] };
globalThis.__SPROCKET_TEST_SUPABASE = { createClient: fake.createClient };
globalThis.__SPROCKET_MEMORY_ASSETS = true;
const realFetch = globalThis.fetch;
globalThis.fetch = (u, ...a) => (String(u).startsWith(fake.publicPrefix) ? Promise.resolve(fake.fetchPublic(String(u))) : realFetch(u, ...a));

const D = await import('../js/data/db.js');
const P = await import('../js/data/projects.js');
const A = await import('../js/data/assets.js');
const cloud = await import('../js/data/cloud.js');
const page = location.pathname;
// open an email/OAuth link: put its query string on this page and re-run init()
async function arrive(link) {
  const u = new URL(link);
  history.replaceState(null, '', `${page}${u.search}`);
  return cloud.init();
}
const lastMail = (type) => [...fake.state.outbox].reverse().find((m) => m.type === type);

await test('hosted mode is on, and init() works with nobody signed in', async () => {
  assert(D.isCloud && P.isCloud, 'not in cloud mode');
  const r = await D.initAuth();
  assert(!D.currentUser() && !r.next, JSON.stringify(r));
  return 'signed out';
});

await test('sign up -> confirmation email -> link signs you in and opens #/dashboard', async () => {
  const res = await D.auth.signUp({ name: 'Ada', email: 'ada@x.io', password: 'password123', next: '/dashboard' });
  assert(res.confirm && !D.currentUser(), 'expected confirmation step');
  const early = await throws(() => D.auth.signIn({ email: 'ada@x.io', password: 'password123' }));
  assert(/Confirm your email/.test(early), early);
  const m = lastMail('signup');
  assert(m && m.link.includes('next=%2Fdashboard'), JSON.stringify(m));
  const r = await arrive(m.link);
  assert(r.next === '/dashboard' && D.currentUser()?.name === 'Ada', JSON.stringify([r, D.currentUser()]));
  assert(!location.search && location.hash === '#/dashboard', `url left as ${location.search}${location.hash}`);
  const again = await arrive(m.link);
  assert(/expired or was already used/.test(again.error || ''), 'link worked twice');
  return 'confirmed, url cleaned, link single-use';
});

let robot;
await test('create, save, list, open a robot', async () => {
  robot = await P.createProject({ title: 'Rover' });
  const saved = await P.updateProject(robot.id, { content: { version: '1.1', objects: [{ id: 'b1', type: 'box' }] }, thumbnail: 'data:image/png;base64,AAAA' });
  const list = await P.listMine();
  const full = await P.getProject(robot.id);
  assert(list.length === 1 && list[0].title === 'Rover' && !('content' in list[0]), JSON.stringify(list[0]));
  assert(full.content.objects[0].id === 'b1' && full.author_name === 'Ada' && saved.updated_at, JSON.stringify(full));
  return `${list.length} robot, content round-trips`;
});

await test('wrong password, and sign in again', async () => {
  await D.auth.signOut();
  assert(!D.currentUser(), 'still signed in');
  const bad = await throws(() => D.auth.signIn({ email: 'ada@x.io', password: 'nope' }));
  assert(bad === 'Wrong email or password.', bad);
  await D.auth.signIn({ email: 'ada@x.io', password: 'password123' });
  assert(D.currentUser()?.name === 'Ada', 'not signed in');
  return bad;
});

await test('publish -> community; author and published time set by server', async () => {
  await P.publish(robot.id, 'Rover X');
  const c = await P.listCommunity();
  assert(c.length === 1 && c[0].title === 'Rover X' && c[0].author_name === 'Ada' && c[0].published_at, JSON.stringify(c));
  return 'listed';
});

let secret, token;
await test('share link for a private robot (same token each time)', async () => {
  secret = await P.createProject({ title: 'Secret arm', content: { version: '1.1', objects: [] } });
  token = await P.getOrCreateShareToken(secret.id);
  const again = await P.getOrCreateShareToken(secret.id);
  assert(token === again && token.length >= 20, `${token} ${again}`);
  return `${token.length}-char token`;
});

await test('OAuth (GitHub) sign-in: new user named from the provider', async () => {
  await D.auth.signOut();
  await D.auth.signInWithProvider('github', '/community');
  const o = fake.state.oauth.at(-1);
  assert(o.provider === 'github' && o.redirectTo.endsWith('?next=%2Fcommunity'), JSON.stringify(o));
  const code = await fake.client.auth._oauthReturn('bo@x.io', 'Bo Smith');
  const r = await arrive(`${location.origin}${page}?code=${code}&next=%2Fcommunity`);
  assert(r.next === '/community' && D.currentUser()?.name === 'Bo Smith', JSON.stringify([r, D.currentUser()]));
  return 'Bo Smith';
});

await test("another user: can see public builds only, can't edit or delete them", async () => {
  const pub = await P.getProject(robot.id);
  const priv = await P.getProject(secret.id);
  const upd = await throws(() => P.updateProject(robot.id, { title: 'hacked' }));
  await P.deleteProject(robot.id).catch(() => {});
  const still = await P.getProject(robot.id);
  assert(pub && !priv && upd && still?.title === 'Rover X', `${!!pub} ${!!priv} ${upd} ${still?.title}`);
  return upd;
});

await test('likes: count goes up and down, double-like is harmless', async () => {
  await P.like(robot.id); await P.like(robot.id);
  const liked = await P.myLikes();
  const n1 = (await P.listCommunity())[0].likes_count;
  await P.unlike(robot.id);
  const n0 = (await P.listCommunity())[0].likes_count;
  assert(liked.has(robot.id) && n1 === 1 && n0 === 0, `${[...liked]} ${n1} ${n0}`);
  return '0 -> 1 -> 0';
});

await test('share link opens the private robot; forking needs the link', async () => {
  const shared = await P.getSharedProject(token);
  const bad = await P.getSharedProject('x'.repeat(30));
  const noLink = await throws(() => P.fork(secret.id));
  const copy = await P.fork(secret.id, shared);
  const pubCopy = await P.fork(robot.id);
  assert(shared?.title === 'Secret arm' && bad === null, 'share lookup');
  assert(noLink && copy.title === 'Secret arm (copy)' && copy.forked_from === secret.id && copy.user_id === D.currentUser().id, JSON.stringify(copy));
  assert(pubCopy.forked_from === robot.id && (await P.listMine()).length === 2, 'public fork');
  return `fork without link refused: "${noLink}"`;
});

await test('magic link: email-only sign in creates the account', async () => {
  await D.auth.signOut();
  await D.auth.sendMagicLink('cy@x.io', '/tutorials');
  const r = await arrive(lastMail('magiclink').link);
  assert(r.next === '/tutorials' && D.currentUser()?.email === 'cy@x.io' && D.currentUser().name === 'cy', JSON.stringify([r, D.currentUser()]));
  return 'signed in as cy';
});

await test('forgot password -> email -> set a new one -> log in with it', async () => {
  await D.auth.signOut();
  await D.auth.requestReset('ada@x.io');
  await D.auth.requestReset('nobody@x.io'); // doesn't reveal anything
  const r = await arrive(lastMail('recovery').link);
  assert(r.next === '/reset-password' && D.auth.recovering && D.currentUser()?.name === 'Ada', JSON.stringify(r));
  const short = await throws(() => D.auth.resetPassword(null, 'short'));
  await D.auth.resetPassword(null, 'newpass456');
  await D.auth.signOut();
  const old = await throws(() => D.auth.signIn({ email: 'ada@x.io', password: 'password123' }));
  await D.auth.signIn({ email: 'ada@x.io', password: 'newpass456' });
  assert(short && old && D.currentUser()?.name === 'Ada', `${short} ${old}`);
  return 'old password rejected, new one works';
});

await test('rename yourself: author name follows on your builds', async () => {
  await D.auth.updateProfile({ name: 'Ada Lovelace' });
  const c = (await P.listCommunity()).find((p) => p.id === robot.id);
  assert(D.currentUser().name === 'Ada Lovelace' && c.author_name === 'Ada Lovelace', c.author_name);
  return c.author_name;
});

await test('3D-print meshes upload, and load on another device', async () => {
  const id = `mesh_${crypto.randomUUID()}`;
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]);
  const index = new Uint32Array([0, 1, 2, 0, 2, 3]);
  await A.putAsset({ id, name: 'bracket.stl', format: 'stl', unit: 'mm', positions, index, triangles: 2, size: { x: 1, y: 1, z: 1 }, volume: 0.1, owner: D.currentUser().id, created_at: new Date().toISOString() });
  assert(fake.state.storage.has(`meshes/${id}.bin`), 'not uploaded');
  await A.deleteAsset(id); // "another device": nothing local
  const content = { objects: [{ id: 'c1', type: 'custom', params: { asset: id } }] };
  const missing = await A.preloadAssets(content);
  const got = A.getCached(id);
  assert(missing.length === 0 && got?.meta.name === 'bracket.stl' && got.geometry.attributes.position.count === 4 && got.geometry.index.count === 6, JSON.stringify({ missing, meta: got?.meta }));
  const unknown = await A.preloadAssets({ objects: [{ type: 'custom', params: { asset: `mesh_${crypto.randomUUID()}` } }] });
  assert(unknown.length === 1, 'unknown mesh not reported missing');
  return '4 vertices, 2 triangles back';
});

await test('sign-in page shows Google and GitHub; buttons start OAuth with the redirect', async () => {
  await D.auth.signOut();
  const { login } = await import('../js/pages/auth.js');
  const app = document.createElement('div'); document.body.append(app);
  login({ app, query: new URLSearchParams('redirect=/project/abc') });
  const btns = [...app.querySelectorAll('.btn.social')].map((b) => b.textContent.trim());
  app.querySelector('.btn.social').click();
  await new Promise((r) => setTimeout(r, 50));
  const o = fake.state.oauth.at(-1);
  const magic = app.querySelector('.linkish')?.textContent;
  app.remove();
  assert(btns.join('|') === 'Continue with Google|Continue with GitHub' && o.provider === 'google' && o.redirectTo.endsWith('?next=%2Fproject%2Fabc'), JSON.stringify([btns, o]));
  assert(/log-in link/.test(magic || ''), 'no magic-link option');
  return btns.join(', ');
});

await test("delete account: robots, likes, share links and mesh files go; others' copies stay", async () => {
  await D.auth.signIn({ email: 'ada@x.io', password: 'newpass456' });
  const adaId = D.currentUser().id;
  const meshId = `mesh_${crypto.randomUUID()}`;
  await A.putAsset({ id: meshId, name: 'm.stl', format: 'stl', unit: 'mm', positions: new Float32Array(9), index: null, triangles: 1, size: { x: 1, y: 1, z: 1 }, volume: 0, owner: adaId, created_at: new Date().toISOString() });
  const r = await D.auth.deleteAccount();
  const left = (await db.query(`select (select count(*) from projects where user_id = $1) p, (select count(*) from project_shares s join projects x on x.id = s.project_id where x.user_id = $1) s,
    (select count(*) from auth.users where id = $1) u, (select count(*) from profiles where id = $1) pr, (select count(*) from storage.objects where owner_id = $1::text) o`, [adaId])).rows[0];
  const forks = (await db.query('select count(*) n from projects where forked_from is null and title like $1', ['%(copy)'])).rows[0];
  const signIn = await throws(() => D.auth.signIn({ email: 'ada@x.io', password: 'newpass456' }));
  assert(!D.currentUser() && r.files >= 2 && !fake.state.storage.has(`meshes/${meshId}.bin`), JSON.stringify(r));
  assert(+left.p === 0 && +left.s === 0 && +left.u === 0 && +left.pr === 0 && +left.o === 0, JSON.stringify(left));
  assert(+forks.n === 2 && signIn, `Bo's copies should stay (source link cleared): ${forks.n}; sign-in: ${signIn}`);
  return `${r.files} mesh files removed; Bo's 2 copies kept`;
});

await test('crash reports reach the database, scrubbed, and visitors cannot read them back', async () => {
  const { installErrorReporting } = await import('../js/ui/errors.js');
  const win = new EventTarget();
  installErrorReporting((args) => fake.client.rpc('report_error', args).then(({ error }) => { if (error) throw new Error(error.message); }), { win });
  const e = new Error('Save failed for ada@x.io'); e.stack = `Error: Save failed for ada@x.io\n    at save (${location.origin}/js/editor/editor.js:10:5)`;
  win.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason: e }));
  let row;
  for (let i = 0; i < 50 && !row; i++) { await new Promise((r) => setTimeout(r, 20)); row = (await db.query(`select * from error_reports where message like 'Error: Save failed%'`)).rows[0]; }
  assert(row && row.message === 'Error: Save failed for [email]' && !/ada@/.test(row.stack) && row.release === 'dev', JSON.stringify(row));
  const { data } = await fake.client.from('error_reports').select('*');
  assert(!data || data.length === 0, `visitor read ${data?.length} reports`);
  return `${row.message} (${row.browser})`;
});

await test('signed out: your data calls refuse politely', async () => {
  const e = await throws(() => P.listMine());
  const c = await P.listCommunity();
  assert(e === 'You need to be signed in.' && c.length === 0, `${e} ${c.length}`);
  return 'community readable (empty now Ada is gone)';
});

globalThis.fetch = realFetch;
const pass = results.filter(Boolean).length;
document.title = `C ${pass}/${results.length}`;
log(`[C] DONE ${pass}/${results.length}`);
