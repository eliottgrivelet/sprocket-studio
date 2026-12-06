// A small stand-in for supabase-js that runs on PGlite (tests/pg.js), so the app's
// cloud code (js/data/cloud.js, projects-cloud.js, assets.js) can be tested end to
// end with the real schema and row-level security. Only the calls the app makes are
// implemented. Emails are captured in `outbox` instead of being sent.

const ident = (s) => { if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error(`bad identifier ${s}`); return s; };
const cols = (s) => (s === '*' ? '*' : s.split(',').map((c) => ident(c.trim())).join(', '));
const iso = (rows) => rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v instanceof Date ? v.toISOString() : v])));
const pgErr = (e) => ({ message: e.message, code: e.code || (/row-level security/.test(e.message) ? '42501' : /duplicate key/.test(e.message) ? '23505' : 'PGERR') });

export function makeFakeSupabase({ db, as, url = 'https://fake.supabase.co' }) {
  const state = { session: null, confirmEmail: true, outbox: [], tokens: new Map(), codes: new Map(), listeners: new Set(), oauth: [], storage: new Map() };
  const uid = () => state.session?.user.id || null;
  const emit = (event) => state.listeners.forEach((fn) => fn(event, state.session));
  const userRow = async (where, params) => (await db.query(`select id, email, encrypted_password, raw_user_meta_data, email_confirmed_at, created_at from auth.users where ${where}`, params)).rows[0];
  const toUser = (r) => ({ id: r.id, email: r.email, user_metadata: r.raw_user_meta_data || {}, created_at: new Date(r.created_at).toISOString() });
  const signInRow = (r, event = 'SIGNED_IN') => { state.session = { access_token: `tok-${r.id}`, user: toUser(r) }; emit(event); return state.session; };
  const mail = (type, email, redirectTo, userId) => {
    const token = `th_${crypto.randomUUID()}`;
    state.tokens.set(token, { type, userId, used: false });
    const u = new URL(redirectTo || `${location.origin}/`);
    u.searchParams.set('token_hash', token); u.searchParams.set('type', type);
    state.outbox.push({ type, email, link: u.toString(), token });
  };
  const ok = (data) => ({ data, error: null });
  const fail = (message, code) => ({ data: null, error: { message, code } });

  const auth = {
    async getSession() { return ok({ session: state.session }); },
    onAuthStateChange(fn) { state.listeners.add(fn); return { data: { subscription: { unsubscribe: () => state.listeners.delete(fn) } } }; },
    async signUp({ email, password, options = {} }) {
      email = email.toLowerCase();
      if (await userRow('email = $1', [email])) return fail('User already registered');
      const id = crypto.randomUUID();
      await db.query('insert into auth.users (id, email, encrypted_password, raw_user_meta_data, email_confirmed_at) values ($1, $2, $3, $4, $5)',
        [id, email, password, JSON.stringify(options.data || {}), state.confirmEmail ? null : new Date().toISOString()]);
      const r = await userRow('id = $1', [id]);
      if (state.confirmEmail) { mail('signup', email, options.emailRedirectTo, id); return ok({ user: toUser(r), session: null }); }
      return ok({ user: toUser(r), session: signInRow(r) });
    },
    async signInWithPassword({ email, password }) {
      const r = await userRow('email = $1', [email.toLowerCase()]);
      if (!r || r.encrypted_password !== password) return fail('Invalid login credentials');
      if (!r.email_confirmed_at) return fail('Email not confirmed');
      return ok({ user: toUser(r), session: signInRow(r) });
    },
    async signInWithOtp({ email, options = {} }) {
      email = email.toLowerCase();
      let r = await userRow('email = $1', [email]);
      if (!r && options.shouldCreateUser) {
        await db.query('insert into auth.users (id, email) values ($1, $2)', [crypto.randomUUID(), email]);
        r = await userRow('email = $1', [email]);
      }
      if (r) mail('magiclink', email, options.emailRedirectTo, r.id);
      return ok({});
    },
    async signInWithOAuth({ provider, options = {} }) {
      state.oauth.push({ provider, redirectTo: options.redirectTo });
      return ok({ provider, url: `${url}/auth/v1/authorize?provider=${provider}` }); // the real one navigates away
    },
    // test helper: complete an OAuth sign-in as if the provider redirected back with ?code=
    async _oauthReturn(email, fullName) {
      let r = await userRow('email = $1', [email]);
      if (!r) {
        await db.query('insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values ($1, $2, $3, now())', [crypto.randomUUID(), email, JSON.stringify({ full_name: fullName })]);
        r = await userRow('email = $1', [email]);
      }
      const code = `code_${crypto.randomUUID()}`;
      state.codes.set(code, r.id);
      return code;
    },
    async exchangeCodeForSession(code) {
      const id = state.codes.get(code);
      if (!id) return fail('invalid flow state, no valid flow state found / code verifier');
      state.codes.delete(code);
      return ok({ session: signInRow(await userRow('id = $1', [id])) });
    },
    async verifyOtp({ token_hash, type }) {
      const t = state.tokens.get(token_hash);
      if (!t || t.used || (t.type !== type && !(type === 'email' && t.type === 'magiclink'))) return fail('Email link is invalid or has expired');
      t.used = true;
      await db.query('update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = $1', [t.userId]);
      const s = signInRow(await userRow('id = $1', [t.userId]), type === 'recovery' ? 'PASSWORD_RECOVERY' : 'SIGNED_IN');
      return ok({ session: s, user: s.user });
    },
    async resetPasswordForEmail(email, { redirectTo } = {}) {
      const r = await userRow('email = $1', [email.toLowerCase()]);
      if (r) mail('recovery', r.email, redirectTo, r.id);
      return ok({});
    },
    async updateUser({ password, data }) {
      if (!uid()) return fail('Auth session missing!');
      if (password) await db.query('update auth.users set encrypted_password = $2 where id = $1', [uid(), password]);
      if (data) await db.query('update auth.users set raw_user_meta_data = raw_user_meta_data || $2 where id = $1', [uid(), JSON.stringify(data)]);
      return ok({ user: state.session.user });
    },
    async signOut() { state.session = null; emit('SIGNED_OUT'); return { error: null }; },
  };

  class Query {
    constructor(table) { this.table = ident(table); this.op = 'select'; this.cols = '*'; this.filters = []; this.orders = []; this.lim = null; this.mode = 'many'; this.ret = null; }
    select(c = '*') { if (this.op === 'select') this.cols = c; else this.ret = c; return this; }
    insert(row) { this.op = 'insert'; this.row = row; return this; }
    update(row) { this.op = 'update'; this.row = row; return this; }
    delete() { this.op = 'delete'; return this; }
    eq(c, v) { this.filters.push([ident(c), v]); return this; }
    order(c, { ascending = true } = {}) { this.orders.push(`${ident(c)} ${ascending ? 'asc' : 'desc'}`); return this; }
    limit(n) { this.lim = +n; return this; }
    single() { this.mode = 'single'; return this; }
    maybeSingle() { this.mode = 'maybe'; return this; }
    then(res, rej) { return this.run().then(res, rej); }
    async run() {
      const p = [];
      const arg = (v) => { p.push(v && typeof v === 'object' ? JSON.stringify(v) : v); return `$${p.length}`; };
      const where = this.filters.length ? ` where ${this.filters.map(([c, v]) => `${c} = ${arg(v)}`).join(' and ')}` : '';
      let sql;
      if (this.op === 'select') sql = `select ${cols(this.cols)} from ${this.table}${where}${this.orders.length ? ` order by ${this.orders.join(', ')}` : ''}${this.lim != null ? ` limit ${this.lim}` : ''}`;
      else if (this.op === 'insert') {
        const ks = Object.keys(this.row).map(ident);
        sql = `insert into ${this.table} (${ks.join(', ')}) values (${ks.map((k) => arg(this.row[k])).join(', ')})`;
      } else if (this.op === 'update') {
        sql = `update ${this.table} set ${Object.keys(this.row).map((k) => `${ident(k)} = ${arg(this.row[k])}`).join(', ')}${where}`;
      } else sql = `delete from ${this.table}${where}`;
      if (this.op !== 'select' && this.ret) sql += ` returning ${cols(this.ret)}`;
      let rows;
      try { rows = iso((await as(uid(), sql, p)).rows); } catch (e) { return { data: null, error: pgErr(e) }; }
      if (this.op !== 'select' && !this.ret) return ok(null);
      if (this.mode === 'single') return rows.length === 1 ? ok(rows[0]) : fail(`JSON object requested, multiple (or no) rows returned`, 'PGRST116');
      if (this.mode === 'maybe') return rows.length > 1 ? fail('multiple rows', 'PGRST116') : ok(rows[0] || null);
      return ok(rows);
    }
  }

  class Rpc {
    constructor(fn, args) { this.fn = ident(fn); this.args = args || {}; this.mode = 'many'; }
    single() { this.mode = 'single'; return this; }
    then(res, rej) { return this.run().then(res, rej); }
    async run() {
      const ks = Object.keys(this.args).map(ident);
      const sql = `select * from ${this.fn}(${ks.map((k, i) => `${k} => $${i + 1}`).join(', ')})`;
      let rows;
      try { rows = iso((await as(uid(), sql, ks.map((k) => this.args[k]))).rows); } catch (e) { return { data: null, error: pgErr(e) }; }
      if (this.mode === 'single') return rows.length === 1 && rows[0].id ? ok(rows[0]) : fail('no rows', 'PGRST116');
      return ok(rows);
    }
  }

  const storage = {
    from(bucket) {
      return {
        async upload(path, blob, { upsert = false } = {}) {
          const bytes = new Uint8Array(await blob.arrayBuffer());
          try {
            await as(uid(), `insert into storage.objects (bucket_id, name) values ($1, $2)`, [bucket, path]);
          } catch (e) {
            if (/duplicate key/.test(e.message) && !upsert) return fail('The resource already exists', '409');
            return { data: null, error: pgErr(e) };
          }
          state.storage.set(`${bucket}/${path}`, bytes);
          return ok({ path });
        },
        async remove(paths) {
          let rows;
          try { rows = (await as(uid(), 'delete from storage.objects where bucket_id = $1 and name = any($2) returning name', [bucket, paths])).rows; }
          catch (e) { return { data: null, error: pgErr(e) }; }
          for (const r of rows) state.storage.delete(`${bucket}/${r.name}`);
          return ok(rows);
        },
      };
    },
  };

  const client = { auth, from: (t) => new Query(t), rpc: (fn, args) => new Rpc(fn, args), storage };
  // Public object URLs (what the app fetches for meshes)
  const publicPrefix = `${url}/storage/v1/object/public/`;
  const fetchPublic = (u) => {
    const bytes = state.storage.get(u.slice(publicPrefix.length));
    return bytes ? new Response(bytes, { status: 200 }) : new Response('{"error":"not found"}', { status: 400 });
  };
  return { createClient: () => client, client, state, publicPrefix, fetchPublic };
}
