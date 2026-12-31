-- Only server actions access these tables. No changes to Story visibility or expiry.
create table public.story_highlights (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 40),
  revision uuid not null default gen_random_uuid(),
  items jsonb not null check (jsonb_typeof(items)='array' and jsonb_array_length(items) between 1 and 20),
  created_at timestamptz not null default now()
);
create index story_highlights_owner_idx on public.story_highlights(owner_id,created_at desc);
create table public.highlight_likes (
  highlight_id uuid not null references public.story_highlights(id) on delete cascade,
  item_id uuid not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key(highlight_id,item_id,user_id)
);
create index highlight_likes_viewer_idx on public.highlight_likes(user_id,highlight_id);
-- Reserve private keys before copying. Failed or abandoned saves remain retryable for cleanup.
create table public.highlight_cleanup (
  object_key text primary key check (object_key ~ '^highlights/[0-9a-f-]{36}/[0-9a-f-]{36}[.](jpg|png|webp|gif|avif|mp4|webm|mov)$'),
  remove_after timestamptz not null default now()+interval '1 hour'
);
create index highlight_cleanup_expiry_idx on public.highlight_cleanup(remove_after);
alter table public.story_highlights enable row level security;
alter table public.highlight_likes enable row level security;
alter table public.highlight_cleanup enable row level security;
revoke all on public.story_highlights, public.highlight_likes, public.highlight_cleanup from public,anon,authenticated;
grant select,insert,update,delete on public.story_highlights, public.highlight_likes, public.highlight_cleanup to service_role;

-- Atomically promote new copies and retire only the removed items, including on account deletion.
create function public.manage_highlight_files() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  prior jsonb := case when tg_op='INSERT' then '[]'::jsonb else old.items end;
  kept jsonb := case when tg_op='DELETE' then '[]'::jsonb else new.items end;
  item jsonb;
begin
  for item in select value from jsonb_array_elements(kept) loop
    if item->>'object_key' is not null and not prior @> jsonb_build_array(item) then
      delete from public.highlight_cleanup where object_key=item->>'object_key'
        and starts_with(object_key,'highlights/'||new.owner_id||'/') and remove_after>now();
      if not found then raise exception 'Invalid or expired highlight copy'; end if;
    end if;
  end loop;
  for item in select value from jsonb_array_elements(prior) loop
    if not kept @> jsonb_build_array(item) then
      if item->>'object_key' is not null then
        insert into public.highlight_cleanup(object_key,remove_after) values(item->>'object_key',now());
      end if;
      delete from public.highlight_likes where highlight_id=old.id and item_id=(item->>'id')::uuid;
    end if;
  end loop;
  return null;
end $$;
revoke all on function public.manage_highlight_files() from public,anon,authenticated;
create trigger manage_highlight_files after insert or update or delete on public.story_highlights
  for each row execute function public.manage_highlight_files();
notify pgrst,'reload schema';
