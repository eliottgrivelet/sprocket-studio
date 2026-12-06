-- Sprocket Studio database schema for Supabase.
-- Run once in the Supabase dashboard: SQL Editor > New query > paste this file > Run.
-- Safe to re-run: it drops and recreates the policies, functions and triggers.
--
-- Security model: the browser talks to Postgres directly with the public anon key,
-- so every rule lives here as row-level security (RLS). The app never needs the
-- service_role key; never put that key in the site.

-- ---------------------------------------------------------------- profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default 'Maker' check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "profiles are readable" on public.profiles;
create policy "profiles are readable" on public.profiles for select using (true);
drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles for update using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- New user -> profile row, named from sign-up form or the OAuth provider.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name)
  values (new.id, left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
                                nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
                                nullif(trim(new.raw_user_meta_data ->> 'user_name'), ''),
                                split_part(new.email, '@', 1), 'Maker'), 80))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------- projects
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  title text not null default 'Untitled robot' check (char_length(title) between 1 and 200),
  description text not null default '' check (char_length(description) <= 2000),
  content jsonb not null default '{"version":"1.1","objects":[]}'::jsonb,
  status text not null default 'draft' check (status in ('draft', 'completed')),
  thumbnail text check (thumbnail is null or (char_length(thumbnail) <= 400000 and thumbnail like 'data:image/%')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  is_public boolean not null default false,
  published_at timestamptz,
  author_name text,
  likes_count integer not null default 0,
  forked_from uuid references public.projects (id) on delete set null,
  constraint content_size check (pg_column_size(content) <= 5000000)
);
-- set by a moderator (moderate_project): a hidden build can't be public, shared or copied
alter table public.projects add column if not exists hidden_at timestamptz;
create index if not exists projects_user_idx on public.projects (user_id, updated_at desc);
create index if not exists projects_public_idx on public.projects (likes_count desc, published_at desc) where is_public;
alter table public.projects enable row level security;

create table if not exists public.moderators (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
create or replace function public.is_moderator() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.moderators where user_id = auth.uid());
$$;
-- moderators can open any build (to check reports, including hidden or link-shared ones)
drop policy if exists "read own or public projects" on public.projects;
create policy "read own or public projects" on public.projects for select using (is_public or (select auth.uid()) = user_id or (select public.is_moderator()));
drop policy if exists "insert own projects" on public.projects;
create policy "insert own projects" on public.projects for insert with check ((select auth.uid()) = user_id);
drop policy if exists "update own projects" on public.projects;
create policy "update own projects" on public.projects for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "delete own projects" on public.projects;
create policy "delete own projects" on public.projects for delete using ((select auth.uid()) = user_id);

-- Server-maintained columns: clients can't fake likes, authorship or timestamps.
create or replace function public.projects_before_write() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- trusted internal updates (likes recount, fork link) set this flag for their transaction
  if current_setting('sprocket.internal', true) = 'on' then return new; end if;
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.likes_count := 0;
    new.hidden_at := null;
    new.published_at := case when new.is_public then now() end;
  else
    new.id := old.id; new.user_id := old.user_id; new.created_at := old.created_at;
    new.likes_count := old.likes_count;
    new.hidden_at := old.hidden_at;
    if new.hidden_at is not null and new.is_public then
      raise exception 'A moderator hid this build, so it can''t be published. If you think that''s a mistake, email hello@sprocket-studio.com.';
    end if;
    -- the fork link can be cleared (its source was deleted) but never re-pointed
    new.forked_from := case when new.forked_from is null then null else old.forked_from end;
    if new.is_public and not old.is_public then new.published_at := now();
    elsif not new.is_public then new.published_at := null;
    else new.published_at := old.published_at; end if;
  end if;
  new.updated_at := now();
  new.author_name := (select name from public.profiles where id = new.user_id);
  return new;
end $$;
drop trigger if exists projects_before_write on public.projects;
create trigger projects_before_write before insert or update on public.projects for each row execute function public.projects_before_write();

-- Renaming yourself updates the author name on your projects.
create or replace function public.profiles_after_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.name is distinct from old.name then
    update public.projects set author_name = new.name where user_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists profiles_after_update on public.profiles;
create trigger profiles_after_update after update on public.profiles for each row execute function public.profiles_after_update();

-- ---------------------------------------------------------------- likes
create table if not exists public.project_likes (
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);
alter table public.project_likes enable row level security;
drop policy if exists "read own likes" on public.project_likes;
create policy "read own likes" on public.project_likes for select using ((select auth.uid()) = user_id);
drop policy if exists "like public projects" on public.project_likes;
create policy "like public projects" on public.project_likes for insert
  with check ((select auth.uid()) = user_id and exists (select 1 from public.projects p where p.id = project_id and p.is_public));
drop policy if exists "unlike" on public.project_likes;
create policy "unlike" on public.project_likes for delete using ((select auth.uid()) = user_id);

create or replace function public.recount_likes() returns trigger
language plpgsql security definer set search_path = public as $$
declare pid uuid := coalesce(new.project_id, old.project_id);
begin
  perform set_config('sprocket.internal', 'on', true);
  update public.projects set likes_count = (select count(*) from public.project_likes where project_id = pid) where id = pid;
  perform set_config('sprocket.internal', 'off', true);
  return null;
end $$;
drop trigger if exists likes_recount on public.project_likes;
create trigger likes_recount after insert or delete on public.project_likes for each row execute function public.recount_likes();

-- ---------------------------------------------------------------- share links
create table if not exists public.project_shares (
  token text primary key check (char_length(token) between 20 and 64),
  project_id uuid not null references public.projects (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.project_shares enable row level security;
drop policy if exists "owner manages shares" on public.project_shares;
create policy "owner manages shares" on public.project_shares for all
  using (exists (select 1 from public.projects p where p.id = project_id and p.user_id = (select auth.uid())))
  with check (exists (select 1 from public.projects p where p.id = project_id and p.user_id = (select auth.uid())));

-- Anyone holding a share token can read that one project (even if private).
create or replace function public.get_shared_project(p_token text) returns setof public.projects
language sql stable security definer set search_path = public as $$
  select p.* from public.projects p join public.project_shares s on s.project_id = p.id
  where s.token = p_token and (p.hidden_at is null or p.user_id = auth.uid()) limit 1;
$$;
revoke all on function public.get_shared_project(text) from public;
grant execute on function public.get_shared_project(text) to anon, authenticated;

-- Forking keeps a link to the source; the column is protected from clients,
-- so forks go through this function (which checks the caller can read the source).
create or replace function public.fork_project(p_source uuid, p_token text default null) returns public.projects
language plpgsql security definer set search_path = public as $$
declare src public.projects; dst public.projects;
begin
  if auth.uid() is null then raise exception 'You need to be signed in.'; end if;
  select * into src from public.projects p where p.id = p_source
    and (p.is_public or p.user_id = auth.uid()
         or (p.hidden_at is null and exists (select 1 from public.project_shares s where s.project_id = p.id and s.token = p_token)));
  if not found then raise exception 'Couldn''t find that robot.'; end if;
  insert into public.projects (user_id, title, description, content, thumbnail)
  values (auth.uid(), left(coalesce(src.title, 'Robot') || ' (copy)', 200), src.description, src.content, src.thumbnail)
  returning * into dst;
  perform set_config('sprocket.internal', 'on', true);
  update public.projects set forked_from = src.id where id = dst.id returning * into dst;
  perform set_config('sprocket.internal', 'off', true);
  return dst;
end $$;
revoke all on function public.fork_project(uuid, text) from public;
grant execute on function public.fork_project(uuid, text) to authenticated;

-- ---------------------------------------------------------------- 3D-print meshes (Storage)
-- Bucket "meshes": files named <asset id>.bin (asset ids are "mesh_" + a random UUID).
-- Meshes are needed to view public and shared robots, so reads are public. Signed-in
-- users can add new files (never overwrite: there is no update policy) and delete
-- only their own. 25 MB per file.
insert into storage.buckets (id, name, public, file_size_limit)
values ('meshes', 'meshes', true, 26214400)
on conflict (id) do update set public = true, file_size_limit = 26214400;

drop policy if exists "upload own meshes" on storage.objects;
create policy "upload own meshes" on storage.objects for insert to authenticated
  with check (bucket_id = 'meshes' and name ~ '^mesh_[0-9a-f-]{13,36}\.bin$');
drop policy if exists "delete own meshes" on storage.objects;
create policy "delete own meshes" on storage.objects for delete to authenticated
  using (bucket_id = 'meshes' and owner_id = (select auth.uid())::text);
-- Postgres only lets you delete rows you can see, so meshes need a read policy too
-- (they're public anyway: anyone can download them by URL).
drop policy if exists "read meshes" on storage.objects;
create policy "read meshes" on storage.objects for select using (bucket_id = 'meshes');

-- ---------------------------------------------------------------- account deletion
-- The app first removes the user's mesh files through the Storage API (so the files
-- themselves are deleted, not just their rows), then calls delete_my_account(), which
-- deletes the auth user; projects, likes, shares and the profile go with it (cascade).
create or replace function public.my_mesh_files() returns setof text
language sql stable security definer set search_path = public as $$
  select name from storage.objects where bucket_id = 'meshes' and owner_id = auth.uid()::text;
$$;
revoke all on function public.my_mesh_files() from public;
grant execute on function public.my_mesh_files() to authenticated;

create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'You need to be signed in.'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function public.delete_my_account() from public;
grant execute on function public.delete_my_account() to authenticated;

-- ---------------------------------------------------------------- function access
-- Supabase grants new functions straight to anon and authenticated, so "revoke from
-- public" above isn't enough. Trigger functions: nobody calls them directly.
-- Account functions: signed-in users only. get_shared_project stays open to visitors
-- (share links work without an account).
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.profiles_after_update() from public, anon, authenticated;
revoke all on function public.projects_before_write() from public, anon, authenticated;
revoke all on function public.recount_likes() from public, anon, authenticated;
revoke all on function public.fork_project(uuid, text) from anon;
revoke all on function public.my_mesh_files() from anon;
revoke all on function public.delete_my_account() from anon;

-- ---------------------------------------------------------------- indexes for foreign keys
create index if not exists project_likes_user_idx on public.project_likes (user_id);
create index if not exists project_shares_project_idx on public.project_shares (project_id);
create index if not exists projects_forked_from_idx on public.projects (forked_from);

-- ---------------------------------------------------------------- error reports
-- Crashes in visitors' browsers (js/ui/errors.js). Nobody can read this table through
-- the API: view it in the Supabase dashboard (Table Editor → error_reports). Rows hold
-- no account details. report_error() is the only way in: it merges repeats of the same
-- error, caps new rows at 300 an hour site-wide, and deletes reports older than 30 days.
create table if not exists public.error_reports (
  id bigint generated always as identity primary key,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  count integer not null default 1,
  message text not null,
  stack text,
  page text,
  browser text,
  release text,
  fingerprint text not null unique
);
alter table public.error_reports enable row level security;
-- (no policies: the API can't select, insert, update or delete rows directly)
revoke all on public.error_reports from anon, authenticated;

create or replace function public.report_error(p_message text, p_stack text default null, p_page text default null,
  p_browser text default null, p_release text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  m text := left(coalesce(nullif(trim(p_message), ''), 'Unknown error'), 500);
  s text := left(p_stack, 4000);
  fp text := md5(m || '|' || coalesce(left(s, 300), ''));
begin
  update error_reports set count = count + 1, last_seen = now(),
    page = coalesce(left(p_page, 300), page), browser = coalesce(left(p_browser, 200), browser), release = coalesce(left(p_release, 40), release)
  where fingerprint = fp;
  if found then return; end if;
  if (select count(*) from error_reports where first_seen > now() - interval '1 hour') >= 300 then return; end if;
  insert into error_reports (message, stack, page, browser, release, fingerprint)
  values (m, s, left(p_page, 300), left(p_browser, 200), left(p_release, 40), fp)
  on conflict (fingerprint) do update set count = error_reports.count + 1, last_seen = now();
  -- housekeeping, now and then
  if random() < 0.05 then delete from error_reports where last_seen < now() - interval '30 days'; end if;
end $$;
revoke all on function public.report_error(text, text, text, text, text) from public;
grant execute on function public.report_error(text, text, text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------- reports + moderation
-- Signed-in users report a build (report_project). Moderators are listed in
-- public.moderators (add yourself in the SQL editor:
--   insert into public.moderators (user_id) select id from auth.users where email = 'you@example.com';)
-- and see open reports in the app at #/moderation. Nobody else can read reports.
-- (public.moderators and is_moderator() are created with the projects table above)
alter table public.moderators enable row level security;
revoke all on public.moderators from anon, authenticated;

create table if not exists public.project_reports (
  id bigint generated always as identity primary key,
  project_id uuid not null references public.projects (id) on delete cascade,
  reporter_id uuid references auth.users (id) on delete set null,
  reason text not null check (reason in ('inappropriate', 'spam', 'copyright', 'other')),
  details text check (char_length(details) <= 1000),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolution text check (resolution in ('hidden', 'dismissed'))
);
create index if not exists project_reports_open_idx on public.project_reports (created_at) where resolved_at is null;
create index if not exists project_reports_project_idx on public.project_reports (project_id);
create index if not exists project_reports_reporter_idx on public.project_reports (reporter_id, created_at);
alter table public.project_reports enable row level security;
revoke all on public.project_reports from anon, authenticated;

-- One open report per person per build; at most 20 reports a day per person.
create or replace function public.report_project(p_project uuid, p_reason text, p_details text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Log in to report a build.'; end if;
  if p_reason not in ('inappropriate', 'spam', 'copyright', 'other') then raise exception 'Pick a reason.'; end if;
  if not exists (select 1 from projects p where p.id = p_project and (p.is_public or exists (select 1 from project_shares s where s.project_id = p.id))) then
    raise exception 'Couldn''t find that build.';
  end if;
  if exists (select 1 from project_reports where project_id = p_project and reporter_id = auth.uid() and resolved_at is null) then return; end if;
  if (select count(*) from project_reports where reporter_id = auth.uid() and created_at > now() - interval '1 day') >= 20 then
    raise exception 'You''ve sent a lot of reports today. Email hello@sprocket-studio.com if something urgent needs attention.';
  end if;
  insert into project_reports (project_id, reporter_id, reason, details) values (p_project, auth.uid(), p_reason, nullif(left(trim(p_details), 1000), ''));
end $$;

-- Moderators: the open reports, grouped by build.
create or replace function public.moderation_queue() returns table (
  project_id uuid, title text, author_name text, owner_id uuid, is_public boolean, hidden_at timestamptz, thumbnail text,
  reports bigint, reasons text[], details text[], first_reported timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_moderator() then raise exception 'Moderators only.'; end if;
  return query
    select p.id, p.title, p.author_name, p.user_id, p.is_public, p.hidden_at, p.thumbnail,
      count(*), array_agg(distinct r.reason), array_remove(array_agg(r.details order by r.created_at), null), min(r.created_at)
    from project_reports r join projects p on p.id = r.project_id
    where r.resolved_at is null
    group by p.id order by min(r.created_at);
end $$;

-- Moderators: 'hide' unpublishes the build and blocks republishing, share links and copies;
-- 'restore' lifts that (the owner can publish again); 'dismiss' closes the reports.
create or replace function public.moderate_project(p_project uuid, p_action text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_moderator() then raise exception 'Moderators only.'; end if;
  if p_action not in ('hide', 'restore', 'dismiss') then raise exception 'Unknown action.'; end if;
  perform set_config('sprocket.internal', 'on', true);
  if p_action = 'hide' then
    update projects set hidden_at = now(), is_public = false, published_at = null where id = p_project;
  elsif p_action = 'restore' then
    update projects set hidden_at = null where id = p_project;
  end if;
  perform set_config('sprocket.internal', 'off', true);
  update project_reports set resolved_at = now(), resolution = case when p_action = 'hide' then 'hidden' else 'dismissed' end
  where project_id = p_project and resolved_at is null;
end $$;

revoke all on function public.is_moderator() from public;
revoke all on function public.report_project(uuid, text, text) from public, anon;
revoke all on function public.moderation_queue() from public, anon;
revoke all on function public.moderate_project(uuid, text) from public, anon;
grant execute on function public.is_moderator() to anon, authenticated; -- used by the projects read rule; false for visitors
grant execute on function public.report_project(uuid, text, text) to authenticated;
grant execute on function public.moderation_queue() to authenticated;
grant execute on function public.moderate_project(uuid, text) to authenticated;
