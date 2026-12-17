-- Activity is computed from existing relations; no follower fan-out, polling or cron.
create index if not exists activity_follows_inbox_idx on public.follows(followee_id,created_at desc);
create index if not exists activity_media_owner_idx on public.media(owner_id,created_at desc);
create index if not exists activity_media_likes_idx on public.media_likes(media_id,created_at desc);
create table if not exists public.activity_read_state (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 read_through timestamptz not null default '-infinity'
);
alter table public.activity_read_state enable row level security;
revoke all on public.activity_read_state from public,anon,authenticated;
grant select,insert,update on public.activity_read_state to authenticated;
drop policy if exists activity_read_self on public.activity_read_state;
create policy activity_read_self on public.activity_read_state for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
create or replace function public.load_activity_v1()
returns jsonb language sql stable security definer set search_path='' as $$
 with me as (select auth.uid() id where auth.uid() is not null and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false)),
 cutoff as (select coalesce((select read_through from public.activity_read_state where user_id=(select id from me)),'-infinity'::timestamptz) read_through),
 events as (
  (select 'follow:'||f.id event_id,'follow' kind,f.follower_id actor_id,null::bigint media_id,null::text media_type,null::text preview,f.created_at
   from public.follows f where f.followee_id=(select id from me) and f.created_at>now()-interval '30 days' order by f.created_at desc limit 40)
  union all
  (select 'like:'||l.id,'like',l.user_id,m.id,m.media_type,m.thumbnail_path,l.created_at from public.media m join public.media_likes l on l.media_id=m.id
   where m.owner_id=(select id from me) and l.user_id<>m.owner_id and l.created_at>now()-interval '30 days' order by l.created_at desc limit 40)
  union all
  (select 'post:'||m.id,'post',m.owner_id,m.id,m.media_type,m.thumbnail_path,m.created_at from public.follows f join public.media m on m.owner_id=f.followee_id
   where f.follower_id=(select id from me) and m.created_at>=f.created_at and m.created_at>now()-interval '30 days' and m.media_type in('video','image','carousel') and m.storage_path is not null order by m.created_at desc limit 40)
 ), recent as (select e.*,p.username,p.avatar_url,(e.created_at>cutoff.read_through) unread from events e join public.profiles p on p.id=e.actor_id cross join cutoff order by e.created_at desc,e.event_id limit 60),
 suggestions as (select p.id,p.username,p.avatar_url,p.verified from public.profiles p,me
 where p.id<>me.id and not exists(select 1 from public.follows f where f.follower_id=me.id and f.followee_id=p.id)
 and exists(select 1 from public.media m where m.owner_id=p.id and m.storage_path is not null)
 order by (select count(*) from public.follows f join public.follows g on g.follower_id=f.followee_id where f.follower_id=me.id and g.followee_id=p.id) desc,p.follower_count desc nulls last,p.id limit 6)
 select jsonb_build_object('events',coalesce((select jsonb_agg(to_jsonb(recent) order by created_at desc,event_id) from recent),'[]'::jsonb),'suggestions',coalesce((select jsonb_agg(to_jsonb(suggestions)) from suggestions),'[]'::jsonb),'checkedAt',now(),'viewer',(select id from me));
$$;
revoke all on function public.load_activity_v1() from public,anon;
grant execute on function public.load_activity_v1() to authenticated;
notify pgrst,'reload schema';
