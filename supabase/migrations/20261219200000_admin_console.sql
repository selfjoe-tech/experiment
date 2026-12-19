-- First-run secret is visible only to database owners through the SQL editor.
create schema if not exists goongram_console;
revoke all on schema goongram_console from public, anon, authenticated;
create table goongram_console.bootstrap (
  singleton boolean primary key default true check (singleton),
  setup_code text not null default replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','')
);
insert into goongram_console.bootstrap default values;
create table goongram_console.limits (
  bucket text primary key, started timestamptz not null, attempts int not null
);
revoke all on all tables in schema goongram_console from public, anon, authenticated;
alter table public.admin_users enable row level security;
revoke all on public.admin_users from public, anon, authenticated;
grant select on public.admin_users to service_role;

create function public.console_attempt(bucket_key text) returns boolean
language plpgsql security definer set search_path='' as $$
declare hits integer;
begin
  if length(bucket_key) <> 64 then return false; end if;
  delete from goongram_console.limits where started < now()-interval '15 minutes';
  insert into goongram_console.limits as l values(bucket_key,now(),1)
  on conflict(bucket) do update set attempts=l.attempts+1 returning attempts into hits;
  return hits<=10;
end $$;

create function public.console_bootstrap(code_input text,email_input text,hash_input text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  lock table public.admin_users in share row exclusive mode;
  if exists(select 1 from public.admin_users) then return false; end if;
  delete from goongram_console.bootstrap where setup_code=code_input;
  if not found then return false; end if;
  insert into public.admin_users(email,password_hash) values(email_input,hash_input);
  return true;
end $$;
revoke all on function public.console_bootstrap(text,text,text),public.console_attempt(text) from public,anon,authenticated;
grant execute on function public.console_bootstrap(text,text,text),public.console_attempt(text) to service_role;

create table public.console_publishers (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  enabled boolean not null default true
);
alter table public.console_publishers enable row level security;
revoke all on public.console_publishers from public,anon,authenticated;
grant select,update(enabled) on public.console_publishers to service_role;
insert into public.console_publishers(owner_id)
select id from public.profiles where lower(username) in ('ibegooning','doctornut','coomer67','cumrag','tommy','nomomimnotgay');
do $$ begin
 if (select count(*) from public.console_publishers)<>6 then raise exception 'Check creator list'; end if;
end $$;
create unique index console_single_media_path on public.media(owner_id,storage_path)
 where storage_path like '%/studio-%';

