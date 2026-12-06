// Real Postgres (PGlite) with stand-ins for Supabase's auth + storage schemas and
// supabase/schema.sql applied. Shared by tests/schema.js and tests/cloud.js.
// PGlite is test-only: run `bash tests/get-pglite.sh` once to download it.

export async function makeDb(log = () => {}) {
  // headless test runs use a virtual clock that skips ahead when the page looks idle;
  // off-thread wasm compilation doesn't count, so keep a small timer ticking meanwhile
  const heartbeat = setInterval(() => {}, 4);
  try {
    const { PGlite } = await import('./pglite/dist/index.js');
    // fetch the big files one at a time (the local test server is single-threaded)
    const get = async (f) => {
      const r = await fetch(new URL(`./pglite/dist/${f}`, import.meta.url));
      if (!r.ok) throw new Error(`tests/pglite/dist/${f} missing: run bash tests/get-pglite.sh`);
      return r.arrayBuffer();
    };
    const pgliteWasmModule = await WebAssembly.compile(await get('pglite.wasm'));
    const initdbWasmModule = await WebAssembly.compile(await get('initdb.wasm'));
    const fsBundle = new Blob([await get('pglite.data')]);
    const db = new PGlite({ pgliteWasmModule, initdbWasmModule, fsBundle });
    await db.waitReady;
    log('PGlite ready');

    await db.exec(`
      create role anon nologin; create role authenticated nologin;
      create schema auth;
      create table auth.users (id uuid primary key, email text unique, encrypted_password text, raw_user_meta_data jsonb not null default '{}',
        email_confirmed_at timestamptz, created_at timestamptz default now());
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      create schema storage;
      create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
      create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets, name text,
        owner_id text default auth.uid()::text, created_at timestamptz default now(), data bytea, unique (bucket_id, name));
      alter table storage.objects enable row level security;
      create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:greatest(array_length(string_to_array(name, '/'), 1) - 1, 0)] $$;
      grant usage on schema public, auth, storage to anon, authenticated;
      grant execute on function auth.uid() to anon, authenticated;
    `);
    const schema = await (await fetch(new URL('../supabase/schema.sql', import.meta.url), { cache: 'no-store' })).text();
    let schemaError = null;
    try { await db.exec(schema); await db.exec(schema); /* must be re-runnable */ } catch (e) { schemaError = e; }
    // Supabase grants table privileges to these roles by default; RLS does the filtering.
    await db.exec(`
      grant select, insert, update, delete on all tables in schema public to anon, authenticated;
      grant select, insert, delete on storage.objects to anon, authenticated;
      grant select on storage.buckets to anon, authenticated;
    `);

    // Run SQL as a user (null = anonymous visitor), with RLS applied. Serialised, since
    // the role is connection state.
    let chain = Promise.resolve();
    function as(uid, sql, params = []) {
      const run = async () => {
        await db.exec(`set role ${uid ? 'authenticated' : 'anon'}; select set_config('request.jwt.claim.sub', '${uid ? String(uid).replace(/[^0-9a-f-]/g, '') : ''}', false);`);
        try { return await db.query(sql, params); }
        finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`); }
      };
      const p = chain.then(run, run);
      chain = p.catch(() => {});
      return p;
    }
    return { db, as, schemaError };
  } finally { clearInterval(heartbeat); }
}
