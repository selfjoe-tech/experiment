-- Stories: explicit authorization, short-lived private object URLs, bounded lazy cleanup.
create table if not exists public.stories (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references public.profiles(id) on delete cascade,
 kind text not null check(kind in ('text','image','video')),
 body text check(char_length(body)<=500),
 background text not null default '#202124' check(background ~ '^#[0-9a-fA-F]{6}$'),
 object_key text unique,
 content_type text,
 size_bytes bigint constraint stories_size_bytes_check check(size_bytes >= 1 and (kind = 'video' or size_bytes <= 20971520)),
 published boolean not null default false,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '24 hours',
 check((kind='text' and body is not null and object_key is null) or (kind in ('image','video') and object_key is not null and content_type is not null and size_bytes is not null))
);
create index if not exists stories_active_owner_idx on public.stories(owner_id,expires_at) where published;
create index if not exists stories_expiry_idx on public.stories(expires_at);
create table if not exists public.story_views (
 story_id uuid not null references public.stories(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(story_id,user_id)
);
create table if not exists public.story_likes (
 story_id uuid not null references public.stories(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 created_at timestamptz not null default now(),
 primary key(story_id,user_id)
);
alter table public.stories enable row level security;
alter table public.story_views enable row level security;
alter table public.story_likes enable row level security;
revoke all on public.stories,public.story_views,public.story_likes from public,anon,authenticated;
grant select on public.stories to authenticated;
grant select,insert,delete on public.story_views,public.story_likes to authenticated;
grant all on public.stories,public.story_views,public.story_likes to service_role;
drop policy if exists story_active_read on public.stories;
create policy story_active_read on public.stories for select to authenticated using(published and expires_at>now() and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false));
drop policy if exists story_view_self on public.story_views;
create policy story_view_self on public.story_views for select to authenticated using(user_id=auth.uid() or exists(select 1 from public.stories s where s.id=story_id and s.owner_id=auth.uid()));
drop policy if exists story_view_insert on public.story_views;
create policy story_view_insert on public.story_views for insert to authenticated with check(user_id=auth.uid() and exists(select 1 from public.stories s where s.id=story_id and s.published and s.expires_at>now()));
drop policy if exists story_like_read on public.story_likes;
create policy story_like_read on public.story_likes for select to authenticated using(user_id=auth.uid() or exists(select 1 from public.stories s where s.id=story_id and s.owner_id=auth.uid()));
drop policy if exists story_like_insert on public.story_likes;
create policy story_like_insert on public.story_likes for insert to authenticated with check(user_id=auth.uid() and exists(select 1 from public.stories s where s.id=story_id and s.published and s.expires_at>now()));
drop policy if exists story_like_delete on public.story_likes;
create policy story_like_delete on public.story_likes for delete to authenticated using(user_id=auth.uid());
create or replace function public.story_rings_v1()
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(x) order by x.latest desc),'[]'::jsonb) from (
 select s.owner_id,p.username,p.avatar_url,max(s.created_at) latest,
 bool_or(v.story_id is null and s.owner_id<>auth.uid()) unseen,
 (s.owner_id=auth.uid() or exists(select 1 from public.follows f where f.follower_id=auth.uid() and f.followee_id=s.owner_id)) following
 from public.stories s join public.profiles p on p.id=s.owner_id
 left join public.story_views v on v.story_id=s.id and v.user_id=auth.uid()
 where s.published and s.expires_at>now()
 group by s.owner_id,p.username,p.avatar_url
 order by max(s.created_at) desc limit 500) x;
$$;
revoke all on function public.story_rings_v1() from public,anon;
grant execute on function public.story_rings_v1() to authenticated;
notify pgrst,'reload schema';
