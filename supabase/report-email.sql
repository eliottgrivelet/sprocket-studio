-- Emails hello@sprocket-studio.com when a build gets its first open report.
-- Hosted Supabase only (needs the pg_net and Vault extensions); run after schema.sql.
-- Re-runnable. The Resend API key is NOT in this file: store it once in the Vault
-- (SQL editor):
--   select vault.create_secret('re_...your sending key...', 'resend_api_key');
-- With no key stored, reports still work and simply send no email.
create extension if not exists pg_net;

create or replace function public.email_new_report() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text; p public.projects; recent int;
begin
  -- one email per build until its reports are dealt with
  if exists (select 1 from project_reports where project_id = new.project_id and resolved_at is null and id <> new.id) then return new; end if;
  -- and never more than 30 an hour, whatever happens
  select count(*) into recent from project_reports where created_at > now() - interval '1 hour';
  if recent > 30 then return new; end if;
  select decrypted_secret into k from vault.decrypted_secrets where name = 'resend_api_key';
  if k is null then return new; end if;
  select * into p from projects where id = new.project_id;
  perform net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || k, 'Content-Type', 'application/json'),
    body := jsonb_build_object(
      'from', 'Sprocket Studio <hello@sprocket-studio.com>',
      'to', jsonb_build_array('hello@sprocket-studio.com'),
      'subject', 'Build reported: ' || left(coalesce(p.title, 'a build'), 80),
      'text', 'A build was reported on Sprocket Studio.' || chr(10) || chr(10)
        || 'Build: ' || coalesce(p.title, '?') || ' by ' || coalesce(p.author_name, 'a maker') || chr(10)
        || 'Reason: ' || new.reason || chr(10)
        || coalesce('Details: ' || new.details || chr(10), '')
        || chr(10) || 'Review it: https://sprocket-studio.com/#/moderation' || chr(10)
        || 'Open the build: https://sprocket-studio.com/#/view/' || p.id || chr(10)));
  return new;
exception when others then
  return new; -- an email problem must never stop a report being saved
end $$;
revoke all on function public.email_new_report() from public, anon, authenticated;
drop trigger if exists project_reports_email on public.project_reports;
create trigger project_reports_email after insert on public.project_reports for each row execute function public.email_new_report();
