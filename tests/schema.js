// Runs supabase/schema.sql on real Postgres (PGlite, in the browser) with small
// stand-ins for Supabase's auth and storage schemas, then checks every row-level
// security rule and trigger by acting as different users. Logs "[S] PASS|FAIL ...".
// PGlite is a test-only download: see tests/README or run tests/get-pglite.sh.
import { makeDb } from './pg.js';

const results = [];
const log = (s) => { console.log(s); const p = document.createElement('pre'); p.textContent = s; document.body.append(p); };
async function test(name, fn) {
  try { const r = await fn(); results.push(true); log(`[S] PASS ${name} -- ${r ?? ''}`); }
  catch (e) { results.push(false); log(`[S] FAIL ${name} -- ${e.message}`); }
}
const assert = (c, m) => { if (!c) throw new Error(m); };

log('[S] loading PGlite');
const { db, as, schemaError } = await makeDb((m) => log('[S] ' + m));

const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b';
const rows = async (uid, sql, params) => (await as(uid, sql, params)).rows;
const fails = async (uid, sql, params) => { try { await as(uid, sql, params); return null; } catch (e) { return e.message; } };

await test('schema.sql runs cleanly, twice', async () => { if (schemaError) throw schemaError; return 'ok'; });

await test('new users get a profile named from sign-up, OAuth or email', async () => {
  await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, 'ada@x.io', '{"name":"Ada"}'), ($2, 'bo.smith@x.io', '{"full_name":"Bo Smith"}'),
    ('00000000-0000-4000-8000-00000000000c', 'cy@x.io', '{}')`, [A, B]);
  const p = (await db.query('select name from public.profiles order by id')).rows.map((r) => r.name);
  assert(p.join(',') === 'Ada,Bo Smith,cy', p.join(','));
  return p.join(', ');
});

let pid;
await test('create: owner and author filled in by the server; fake counters ignored', async () => {
  const r = (await rows(A, `insert into projects (title, likes_count, published_at, author_name) values ('Rover', 99, now() - interval '9 days', 'Mallory') returning *`))[0];
  pid = r.id;
  assert(r.user_id === A && r.likes_count === 0 && r.published_at === null && r.author_name === 'Ada' && !r.is_public, JSON.stringify(r));
  return `user_id=A, author=${r.author_name}, likes=${r.likes_count}`;
});

await test("can't create a project as someone else", async () => {
  const e = await fails(A, `insert into projects (user_id, title) values ($1, 'spoof')`, [B]);
  assert(e && /row-level security/.test(e), e || 'insert succeeded');
  return 'blocked by RLS';
});

await test('private projects: only the owner can read them', async () => {
  const mine = await rows(A, 'select id from projects where id = $1', [pid]);
  const other = await rows(B, 'select id from projects where id = $1', [pid]);
  const anon = await rows(null, 'select id from projects where id = $1', [pid]);
  assert(mine.length === 1 && other.length === 0 && anon.length === 0, `${mine.length}/${other.length}/${anon.length}`);
  return 'owner 1, other user 0, visitor 0';
});

await test("others can't edit or delete your project", async () => {
  const u = await as(B, `update projects set title = 'hacked' where id = $1`, [pid]);
  const d = await as(B, 'delete from projects where id = $1', [pid]);
  const t = (await rows(A, 'select title from projects where id = $1', [pid]))[0].title;
  assert(u.affectedRows === 0 && d.affectedRows === 0 && t === 'Rover', `${u.affectedRows} ${d.affectedRows} ${t}`);
  return '0 rows changed';
});

await test("owner can't change protected columns (owner, likes, created_at)", async () => {
  await as(A, `update projects set user_id = $2, likes_count = 50, created_at = '2000-01-01', title = 'Rover 2' where id = $1`, [pid, B]);
  const r = (await db.query('select user_id, likes_count, created_at, title from projects where id = $1', [pid])).rows[0];
  assert(r.user_id === A && r.likes_count === 0 && new Date(r.created_at).getFullYear() > 2020 && r.title === 'Rover 2', JSON.stringify(r));
  return 'title changed, protected columns kept';
});

await test('publishing: visible to everyone, published_at set by server; unpublish clears it', async () => {
  await as(A, 'update projects set is_public = true where id = $1', [pid]);
  const seen = await rows(null, 'select published_at from projects where id = $1', [pid]);
  assert(seen.length === 1 && seen[0].published_at, 'visitor cannot see published project');
  await as(A, 'update projects set is_public = false where id = $1', [pid]);
  const after = (await db.query('select published_at from projects where id = $1', [pid])).rows[0];
  assert(after.published_at === null, 'published_at not cleared');
  await as(A, 'update projects set is_public = true where id = $1', [pid]);
  return 'ok';
});

await test('likes: counted by the server, one per user, only on public builds', async () => {
  await as(B, 'insert into project_likes (project_id) values ($1)', [pid]);
  const dup = await fails(B, 'insert into project_likes (project_id) values ($1)', [pid]);
  const c1 = (await db.query('select likes_count from projects where id = $1', [pid])).rows[0].likes_count;
  const spoof = await fails(B, 'insert into project_likes (project_id, user_id) values ($1, $2)', [pid, A]);
  const priv = (await rows(B, `insert into projects (title) values ('B private') returning id`))[0].id;
  const onPrivate = await fails(A, 'insert into project_likes (project_id) values ($1)', [priv]);
  const othersLikes = await rows(A, 'select * from project_likes where user_id = $1', [B]);
  await as(B, 'delete from project_likes where project_id = $1', [pid]);
  const c2 = (await db.query('select likes_count from projects where id = $1', [pid])).rows[0].likes_count;
  assert(c1 === 1 && c2 === 0, `counts ${c1} -> ${c2}`);
  assert(dup && /duplicate key/.test(dup), `double like: ${dup}`);
  assert(spoof && /row-level security/.test(spoof), `like as someone else: ${spoof}`);
  assert(onPrivate && /row-level security/.test(onPrivate), `like private: ${onPrivate}`);
  assert(othersLikes.length === 0, "can read other people's likes");
  return 'count 1 -> 0; duplicate, spoofed and private likes refused';
});

let token, privId;
await test('share links: only the owner can make one; the token opens a private project', async () => {
  privId = (await rows(A, `insert into projects (title) values ('Secret arm') returning id`))[0].id;
  token = 'tok_' + 'x'.repeat(28);
  const e = await fails(B, 'insert into project_shares (project_id, token) values ($1, $2)', [privId, 'tok_' + 'y'.repeat(28)]);
  await as(A, 'insert into project_shares (project_id, token) values ($1, $2)', [privId, token]);
  const viaToken = await rows(null, 'select title from get_shared_project($1)', [token]);
  const wrong = await rows(null, 'select title from get_shared_project($1)', ['tok_' + 'z'.repeat(28)]);
  const tokens = await rows(B, 'select token from project_shares');
  assert(e && /row-level security/.test(e), `B made a share: ${e}`);
  assert(viaToken[0]?.title === 'Secret arm' && wrong.length === 0, 'token lookup wrong');
  assert(tokens.length === 0, 'B can list share tokens');
  return 'visitor with token sees it; wrong token sees nothing';
});

await test('forking: public or with the share token only; source recorded', async () => {
  const noTok = await fails(B, 'select * from fork_project($1)', [privId]);
  const anon = await fails(null, 'select * from fork_project($1, $2)', [privId, token]);
  const f = (await rows(B, 'select * from fork_project($1, $2)', [privId, token]))[0];
  const pub = (await rows(B, 'select * from fork_project($1)', [pid]))[0];
  assert(noTok && /Couldn't find/.test(noTok), `no token: ${noTok}`);
  assert(anon, 'anonymous fork allowed');
  assert(f.user_id === B && f.forked_from === privId && f.title === 'Secret arm (copy)' && !f.is_public && f.author_name === 'Bo Smith', JSON.stringify(f));
  assert(pub.forked_from === pid, 'public fork');
  return `fork owned by B, forked_from set, private`;
});

await test('renaming yourself updates your author name; you can only rename yourself', async () => {
  await as(A, `update profiles set name = 'Ada L.' where id = $1`, [A]);
  const u = await as(B, `update profiles set name = 'pwned' where id = $1`, [A]);
  const r = (await db.query('select author_name from projects where id = $1', [pid])).rows[0];
  const n = (await db.query('select name from profiles where id = $1', [A])).rows[0].name;
  assert(r.author_name === 'Ada L.' && n === 'Ada L.' && u.affectedRows === 0, `${r.author_name} ${n} ${u.affectedRows}`);
  return 'author_name follows profile';
});

await test('thumbnail must be a data:image URL', async () => {
  const e = await fails(A, `update projects set thumbnail = 'javascript:alert(1)' where id = $1`, [pid]);
  await as(A, `update projects set thumbnail = 'data:image/png;base64,AAAA' where id = $1`, [pid]);
  assert(e && /check constraint/.test(e), e);
  return 'javascript: refused';
});

await test('mesh storage: signed-in users add well-named files, delete only their own', async () => {
  const id = 'mesh_' + crypto.randomUUID();
  await as(B, `insert into storage.objects (bucket_id, name) values ('meshes', $1)`, [`${id}.bin`]);
  const bad = await fails(B, `insert into storage.objects (bucket_id, name) values ('meshes', '../evil.html')`);
  const anon = await fails(null, `insert into storage.objects (bucket_id, name) values ('meshes', $1)`, [`mesh_${crypto.randomUUID()}.bin`]);
  const del = await as(A, `delete from storage.objects where name = $1`, [`${id}.bin`]);
  const own = await as(B, `delete from storage.objects where name = $1`, [`${id}.bin`]);
  const bucket = (await db.query(`select public, file_size_limit from storage.buckets where id = 'meshes'`)).rows[0];
  assert(bad && anon && del.affectedRows === 0 && own.affectedRows === 1, `${bad} | ${anon} | ${del.affectedRows} ${own.affectedRows}`);
  assert(bucket.public === true && +bucket.file_size_limit === 26214400, JSON.stringify(bucket));
  return 'bad name and visitor refused; others cannot delete';
});

await test('deleting a project removes its likes and share links', async () => {
  await as(B, 'insert into project_likes (project_id) values ($1)', [pid]);
  await as(A, 'insert into project_shares (project_id, token) values ($1, $2)', [pid, 'tok_' + 'w'.repeat(28)]);
  const d = await as(A, 'delete from projects where id = $1', [pid]);
  const left = (await db.query('select (select count(*) from project_likes where project_id = $1) l, (select count(*) from project_shares where project_id = $1) s', [pid])).rows[0];
  assert(d.affectedRows === 1 && +left.l === 0 && +left.s === 0, JSON.stringify(left));
  return 'cascade ok';
});

await test('visitors can read profiles and public builds but write nothing', async () => {
  const p = await rows(null, 'select name from profiles');
  const ins = await fails(null, `insert into projects (title) values ('anon')`);
  const like = await fails(null, 'insert into project_likes (project_id) values ($1)', [privId]);
  assert(p.length === 3 && ins && like, `${p.length} ${ins} ${like}`);
  return 'read-only';
});

await test('error reports: anyone can report, nobody can read or edit through the API; repeats merge', async () => {
  await rows(null, 'select report_error($1, $2, $3, $4, $5)', ['TypeError: x is undefined', 'at f (app.js:1:2)', '/#/dashboard', 'Firefox 140', 'abc123']);
  await rows(A, 'select report_error($1, $2, $3, $4, $5)', ['TypeError: x is undefined', 'at f (app.js:1:2)', '/#/community', 'Safari 19', 'abc123']);
  await rows(null, 'select report_error($1)', ['x'.repeat(5000)]);
  const all = (await db.query('select message, count, page, length(message) len from error_reports order by id')).rows;
  assert(all.length === 2 && all[0].count === 2 && all[0].page === '/#/community' && all[1].len === 500, JSON.stringify(all));
  const peek = await fails(null, 'select * from error_reports');
  const peekA = await rows(A, 'select * from error_reports').catch((e) => e.message);
  const ins = await fails(null, `insert into error_reports (message, fingerprint) values ('spam', 'f')`);
  const del = await rows(A, 'delete from error_reports returning id').catch((e) => e.message);
  assert((peek || (await rows(null, 'select * from error_reports')).length === 0) && (typeof peekA === 'string' || peekA.length === 0), `read: ${peek} / ${JSON.stringify(peekA)}`);
  assert(ins && (typeof del === 'string' || del.length === 0), `insert: ${ins}; delete: ${JSON.stringify(del)}`);
  return `2 rows (1 merged x2), long message cut to 500; direct access refused`;
});

await test('error reports: at most 300 new reports an hour, repeats still counted', async () => {
  for (let i = 0; i < 320; i++) await rows(null, 'select report_error($1)', [`flood ${i}`]);
  await rows(null, 'select report_error($1, $2)', ['TypeError: x is undefined', 'at f (app.js:1:2)']);
  const n = +(await db.query('select count(*) n from error_reports')).rows[0].n;
  const c = (await db.query(`select count from error_reports where message = 'TypeError: x is undefined'`)).rows[0].count;
  assert(n === 300 && c === 3, `rows ${n}, repeat count ${c}`);
  return `${n} rows kept, flood stopped`;
});

await test('reports: signed-in users report public builds once; only moderators see the queue', async () => {
  const pub = (await rows(A, `insert into projects (title, is_public) values ('Flagged', true) returning id`))[0].id;
  const priv = (await rows(A, `insert into projects (title) values ('Secret') returning id`))[0].id;
  const anon = await fails(null, 'select report_project($1, $2)', [pub, 'spam']);
  const hiddenOne = await fails(B, 'select report_project($1, $2)', [priv, 'spam']);
  await rows(B, 'select report_project($1, $2, $3)', [pub, 'inappropriate', 'rude words on it']);
  await rows(B, 'select report_project($1, $2)', [pub, 'spam']); // second open report from B: ignored
  const direct = (await fails(B, 'select * from project_reports')) || ((await rows(B, 'select * from project_reports')).length === 0 ? 'no rows' : null);
  const notMod = await fails(B, 'select * from moderation_queue()');
  await db.query('insert into moderators (user_id) values ($1)', ['00000000-0000-4000-8000-00000000000c']);
  const q = await rows('00000000-0000-4000-8000-00000000000c', 'select * from moderation_queue()');
  assert(anon && hiddenOne && direct && /Moderators only/.test(notMod || ''), `${anon} | ${hiddenOne} | ${direct} | ${notMod}`);
  assert(q.length === 1 && q[0].title === 'Flagged' && +q[0].reports === 1 && q[0].details[0] === 'rude words on it', JSON.stringify(q));
  return 'visitor, private build, direct read and non-moderator all refused; queue shows 1';
});

await test('moderation: hide unpublishes and blocks republish/share/fork; restore lifts it', async () => {
  const M = '00000000-0000-4000-8000-00000000000c';
  const pub = (await rows(A, `select id from projects where title = 'Flagged'`))[0].id;
  await rows(A, `insert into project_shares (token, project_id) values ('tok_flagged_1234567890', $1)`, [pub]);
  const notMod = await fails(B, 'select moderate_project($1, $2)', [pub, 'hide']);
  await rows(M, 'select moderate_project($1, $2)', [pub, 'hide']);
  const seenByB = await rows(B, 'select id from projects where id = $1', [pub]);
  const shared = await rows(null, 'select id from get_shared_project($1)', ['tok_flagged_1234567890']);
  const ownerShared = await rows(A, 'select id from get_shared_project($1)', ['tok_flagged_1234567890']);
  const fork = await fails(B, 'select fork_project($1, $2)', [pub, 'tok_flagged_1234567890']);
  const repub = await fails(A, 'update projects set is_public = true where id = $1', [pub]);
  const unhide = await as(A, 'update projects set hidden_at = null, title = $2 where id = $1 returning hidden_at', [pub, 'Renamed']);
  const queue = await rows(M, 'select * from moderation_queue()');
  assert(/Moderators only/.test(notMod || '') && !seenByB.length && !shared.length && ownerShared.length === 1 && fork && /moderator hid/.test(repub || ''),
    `${notMod} | ${seenByB.length} | ${shared.length} | ${ownerShared.length} | ${fork} | ${repub}`);
  assert(unhide.rows[0].hidden_at !== null && !queue.length, `owner cleared hidden_at or queue not empty: ${JSON.stringify(unhide.rows)} ${queue.length}`);
  await rows(M, 'select moderate_project($1, $2)', [pub, 'restore']);
  const back = await rows(A, 'update projects set is_public = true where id = $1 returning is_public', [pub]);
  assert(back[0]?.is_public === true, 'could not republish after restore');
  return 'hidden: gone for others, share link + fork + republish refused; owner keeps it; restore works';
});

await test('moderators can open any build to check it; other users still cannot', async () => {
  const priv = (await rows(A, `select id from projects where title = 'Secret'`))[0].id;
  const mod = await rows('00000000-0000-4000-8000-00000000000c', 'select id from projects where id = $1', [priv]);
  const other = await rows(B, 'select id from projects where id = $1', [priv]);
  const edit = await as('00000000-0000-4000-8000-00000000000c', `update projects set title = 'x' where id = $1`, [priv]);
  assert(mod.length === 1 && other.length === 0 && edit.affectedRows === 0, `${mod.length} ${other.length} ${edit.affectedRows}`);
  return 'moderator reads (not edits) a private build; others see nothing';
});

const pass = results.filter(Boolean).length;
document.title = `S ${pass}/${results.length}`;
log(`[S] DONE ${pass}/${results.length}`);
