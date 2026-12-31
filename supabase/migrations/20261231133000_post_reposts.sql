-- A repost is a public reference, never a copy of the creator's media.
create table public.media_reposts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  media_id bigint not null references public.media(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(user_id,media_id)
);
create index media_repost_feed_idx on public.media_reposts(media_id,created_at desc);
create index media_repost_profile_idx on public.media_reposts(user_id,created_at desc,media_id desc);
-- Count distinct signed-in accounts that copied a link or chose an external share destination.
create table public.media_shares (
  user_id uuid not null references public.profiles(id) on delete cascade,
  media_id bigint not null references public.media(id) on delete cascade,
  primary key(user_id,media_id)
);
create index media_share_count_idx on public.media_shares(media_id);
alter table public.media_reposts enable row level security;
alter table public.media_shares enable row level security;
revoke all on public.media_reposts,public.media_shares from public,anon,authenticated;
grant select on public.media_reposts to anon,authenticated;
grant delete,insert(user_id,media_id) on public.media_reposts to authenticated;
grant select(media_id) on public.media_shares to anon,authenticated;
grant insert(user_id,media_id) on public.media_shares to authenticated;
grant all on public.media_shares,public.media_reposts to service_role;
create policy visible_reposts on public.media_reposts for select to anon,authenticated
  using (exists (select from public.media m where m.id=media_id));
create policy own_reposts on public.media_reposts for insert to authenticated
  with check(user_id=(select auth.uid()) and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
    and exists (select from public.media m where m.id=media_id));
create policy undo_reposts on public.media_reposts for delete to authenticated using(user_id=(select auth.uid()));
create policy visible_share_counts on public.media_shares for select to anon,authenticated
  using (exists (select from public.media m where m.id=media_id));
create policy own_shares on public.media_shares for insert to authenticated
  with check(user_id=(select auth.uid()) and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
    and exists (select from public.media m where m.id=media_id));

create function public.post_stats_v1(post_id bigint) returns jsonb
language sql stable security invoker set search_path='' as $$
  select jsonb_build_object(
    'comments',coalesce(jsonb_array_length(jsonb_path_query_array(m.comments,
      'strict $.** ? (@.type() == "object" && exists (@.id))')),0),
    'reposts',(select count(*) from public.media_reposts r where r.media_id=m.id),
    'reposted',exists(select from public.media_reposts r where r.media_id=m.id and r.user_id=(select auth.uid())),
    'shares',(select count(s.media_id) from public.media_shares s where s.media_id=m.id)
  ) from public.media m where m.id=post_id
$$;
revoke all on function public.post_stats_v1(bigint) from public;
grant execute on function public.post_stats_v1(bigint) to authenticated,anon;

-- Draw without replacement within a scroll. Both tables retain the caller's RLS.
create or replace function public.random_feed_v1(audiences text[], following_only boolean,
  videos_only boolean, seen bigint[], batch_size integer)
returns setof jsonb language sql volatile security invoker set search_path='' as $$
  with sampled as materialized (
    select m.id, random() as position
    from public.media m
    where m.storage_path <> ''
      and (m.media_type = 'video' or (not videos_only and
        (m.media_type = 'image' or (m.media_type = 'carousel' and
          case when jsonb_typeof(m.carousel_items)='array' then jsonb_array_length(m.carousel_items) between 2 and 10 else false end))))
      and (case when following_only then exists (
        select 1 from public.follows f where f.follower_id=(select auth.uid()) and f.followee_id=m.owner_id
      ) or (not videos_only and exists (
        select 1 from public.media_reposts r join public.follows f on f.followee_id=r.user_id
        where f.follower_id=(select auth.uid()) and r.media_id=m.id
      )) else m.audience = any(audiences) end)
      and not exists (select from unnest(seen) s(id) where s.id=m.id)
    order by position limit greatest(1,least(batch_size,20))
  )
  select jsonb_build_object('id',m.id,'media_type',m.media_type,'storage_path',m.storage_path,
    'thumbnail_path',m.thumbnail_path,'carousel_items',m.carousel_items,'title',m.title,
    'description',m.description,'created_at',m.created_at,'width',m.width,'height',m.height,
    'duration_seconds',m.duration_seconds,'like_count',m.like_count,'view_count',m.view_count,
    'stats',case when not videos_only then public.post_stats_v1(m.id) end,
    'reposted_by',case when following_only and not videos_only then (
      select rep.username from public.media_reposts r join public.follows f on f.followee_id=r.user_id
        join public.profiles rep on rep.id=r.user_id
        where f.follower_id=(select auth.uid()) and r.media_id=m.id and rep.id<>m.owner_id
        order by r.created_at desc limit 1) end,
    'tags',m.tags,'owner',case when p.id is not null then
      jsonb_build_object('id',p.id,'username',p.username,'avatar_url',p.avatar_url,'verified',p.verified) end)
  from sampled s join public.media m on m.id=s.id left join public.profiles p on p.id=m.owner_id
  order by s.position
$$;
revoke all on function public.random_feed_v1(text[],boolean,boolean,bigint[],integer) from public;
grant execute on function public.random_feed_v1(text[],boolean,boolean,bigint[],integer) to anon,authenticated;
notify pgrst,'reload schema';
