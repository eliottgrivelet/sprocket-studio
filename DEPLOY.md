# Deploying Sprocket Studio

The hosted site is static files on **Cloudflare Pages** (plus two small Pages Functions
for Thingiverse/Printables search), with **Supabase** for accounts, projects and file
storage. Both have free tiers that cover a launch. Allow about an hour.

Without any of this the app still runs locally (`start.cmd`), storing everything in
the browser.

## 1. Put the code on GitHub

Cloudflare builds from a Git repository.

```bash
gh repo create sprocket-studio --private --source . --push
# or: create an empty repo on github.com, then
git remote add origin https://github.com/<you>/sprocket-studio.git && git push -u origin main
```

## 2. Supabase (accounts and data)

1. Create a project at <https://supabase.com/dashboard>. Pick a region near your users
   and save the database password somewhere safe.
2. **SQL Editor → New query**: paste all of `supabase/schema.sql` and **Run**. It
   creates the tables, the row-level security rules and the `meshes` storage bucket.
   It's safe to run again after updates.
3. **Project Settings → API**: copy the **Project URL** and the **anon public** key.
   (Never use the `service_role` key in the site.)
4. **Authentication → URL Configuration**:
   - Site URL: `https://<your-project>.pages.dev` (your final domain later)
   - Redirect URLs: add `https://<your-project>.pages.dev/**` and, for local testing,
     `http://localhost:5173/**`
5. **Authentication → Emails → Templates**: for *Confirm signup*, *Magic link*,
   *Reset password* and *Change email address*, paste the matching file from
   `supabase/emails/` (`confirm.html`, `magic.html`, `reset.html`, `change.html`).
   Their links work on any device and browser.
6. **Authentication → Emails → SMTP settings**: **set up a real email sender before
   launch.** Supabase's built-in sender is for testing only: it sends only a few emails
   an hour. Any SMTP provider works (Resend, Postmark, Amazon SES, Brevo…).
7. **Authentication → Sign In / Providers**:
   - **Email**: on, with *Confirm email* on.
   - **Google**: create an OAuth client in Google Cloud Console (*APIs & Services →
     Credentials → OAuth client ID → Web application*). Authorized redirect URI:
     `https://<project-ref>.supabase.co/auth/v1/callback`. Paste the client ID and
     secret into Supabase. Set up the OAuth consent screen with your app name and the
     privacy policy URL `https://<site>/#/privacy`.
   - **GitHub**: on GitHub, *Settings → Developer settings → OAuth Apps → New*.
     Callback URL: `https://<project-ref>.supabase.co/auth/v1/callback`. Paste the
     client ID and secret into Supabase.
   - If you skip a provider, leave it out of `AUTH_PROVIDERS` (step 3).
8. **Authentication → Attack Protection**: turn on leaked-password protection and
   CAPTCHA if you get bot sign-ups.

## 3. Cloudflare (the website)

The repo deploys as a **Cloudflare Worker with static assets** (`wrangler.jsonc`):
`npx wrangler deploy` runs `build.sh`, uploads `dist/`, and `worker/index.js` serves
the search API and `/js/config.js`.

1. <https://dash.cloudflare.com> → **Workers & Pages → Create → Import a repository**,
   then choose the repo. Keep the defaults: build command empty, deploy command
   `npx wrangler deploy`. The Worker name must be `sprocket-studio` (or change `name`
   in `wrangler.jsonc` to match).
2. In the Worker's **Settings → Variables and secrets**, add:

   | Name | Value |
   |---|---|
   | `SUPABASE_URL` | Project URL from step 2.3 |
   | `SUPABASE_ANON_KEY` | publishable / anon key from step 2.3 |
   | `AUTH_PROVIDERS` | `google,github` once those are set up (empty or missing = email only) |
   | `THINGIVERSE_TOKEN` | *(optional, type **Secret**)* a Thingiverse App Token, to turn on Thingiverse search |

   These are read when a page loads, so changing one takes effect without a rebuild.
3. Your site is at `https://sprocket-studio.<your-subdomain>.workers.dev`. Put that
   address into the Supabase URL settings (step 2.4).
4. Custom domain (optional): Worker → **Settings → Domains & Routes → Add → Custom
   domain**, then update the Supabase Site URL, Redirect URLs and OAuth consent screens.
5. Rate limiting: the search proxy has a basic per-visitor limit built in. On a custom
   domain you can add a stronger one under **Security → WAF → Rate limiting rules**
   (for example, 60 requests per minute to `/api/*`).

*Cloudflare Pages also works* (build command `bash build.sh`, output `dist`, and the
same variables as **build** variables); `functions/` is picked up automatically there.

Thingiverse token: sign in at <https://www.thingiverse.com/apps/create>, create a
*Web App*, and copy its **App Token**. It stays a server-side secret; visitors can't
see or change it.

## 4. Before you announce it

- [ ] Fill in `[OPERATOR NAME]`, `[CONTACT EMAIL]`, `[COUNTRY]`, `[DATE]`, the backup
      retention and the liability cap in `js/pages/legal.js` (the `LEGAL` object), and
      have both pages reviewed by a lawyer.
- [ ] Make sure the contact email in those pages is monitored (privacy and abuse
      reports go there).
- [ ] Do a trademark search for the name (USPTO, EUIPO, UK IPO), and register the
      domain you want.
- [ ] Sign up, confirm by email, sign in with Google and GitHub, reset a password,
      publish a robot, open it from another browser, upload a 3D-print file, delete a
      test account.
- [ ] Try it in Chrome, Firefox and Safari, including an iPhone or iPad.
- [ ] In Supabase, check **Advisors → Security** shows no warnings.
- [ ] Battle parts were removed in December 2026: sign in as the account that published
      "Spinner Battle Bot" and delete it from Community (it still opens, with its weapon
      turned into a plain box).

## Updating

Push to `main` and Cloudflare rebuilds automatically. If `supabase/schema.sql`
changed, run it again in the SQL Editor.

## Testing locally against Supabase

```bash
SUPABASE_URL=... SUPABASE_ANON_KEY=... bash build.sh
powershell -ExecutionPolicy Bypass -File serve.ps1 -Dist     # serves dist/ with the production headers
```

The Thingiverse/Printables search uses `serve.ps1`'s own proxy locally, not the
Pages Functions.

## Tests

```bash
bash tests/get-pglite.sh          # once: Postgres-in-WebAssembly for the database tests
powershell -ExecutionPolicy Bypass -File serve.ps1 -NoBrowser   # in another terminal
bash tests/run-all.sh             # every suite in headless Edge/Chrome
```

Suites: `run` (simulator, interpreter, blocks), `e2e` (the app in local mode),
`functions` (the Pages Functions), `schema` (every database rule, on real Postgres),
`cloud` (the app's hosted mode end to end against that database).

## Reports and moderation

Signed-in users can report a community or shared build (⚑ on a card, or ⋯ → Report in the viewer).

1. **Make yourself a moderator.** In Supabase → SQL Editor, run (with your account's email):
   `insert into public.moderators (user_id) select id from auth.users where email = 'you@example.com' on conflict do nothing;`
2. Open **https://sprocket-studio.com/#/moderation** (also linked from your Account page) to see open reports.
   - **Hide** unpublishes the build, turns off its share links and blocks copies; the maker keeps it but can't republish.
   - **Restore** lifts that. **Dismiss** closes the reports without changing anything.
3. **Email alerts (optional).** Run `supabase/report-email.sql`, then store a Resend *sending* key once:
   `select vault.create_secret('re_...', 'resend_api_key');`
   You'll get one email at hello@ the first time a build is reported (at most 30 an hour).

## Backups

The free Supabase plan has no restorable backups, so `.github/workflows/backup.yml` saves one every Monday
(kept 90 days, downloadable only by you from the repo's **Actions** tab → *Database backup* → a run → *Artifacts*).

1. Supabase → **Project Settings → Database → Connection string** → *Session pooler* (or *Transaction pooler*).
   It looks like `postgresql://postgres.idlilrdggbwmfzaqworm:[YOUR-PASSWORD]@aws-0-us-west-2.pooler.supabase.com:5432/postgres`.
   Put in your database password (reset it on the same page if you don't have it).
2. GitHub → the repo → **Settings → Secrets and variables → Actions → New repository secret**:
   name `SUPABASE_DB_URL`, value = that string.
3. **Actions → Database backup → Run workflow** once to check it works.

**Restoring** (into an empty project, after running `supabase/schema.sql` there):
`pg_restore --data-only --no-owner --disable-triggers -d "<connection string>" sprocket-backup-YYYY-MM-DD.dump`
