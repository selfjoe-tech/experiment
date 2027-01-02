-- Store only version IDs. The application builds public R2 paths scoped to the
-- community and image type. External URLs and arbitrary object keys are invalid.
alter table public.communities add column icon_id uuid, add column banner_id uuid;

create function community_internal.save_settings(room text, creating boolean, details jsonb, artwork jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  previous jsonb;
begin
  if creating is null or jsonb_typeof(artwork) is distinct from 'object' then
    raise exception 'Invalid community settings.';
  end if;
  -- Reuse the regular ownership, moderator and input checks. A failure rolls back
  -- both the settings and the image changes, including first-time creation.
  perform community_internal.act(room,case when creating then 'create' else 'settings' end,details);
  select jsonb_build_object('icon',icon_id,'banner',banner_id) into previous
    from public.communities where slug=room for update;
  if previous is null then raise exception 'Community unavailable.'; end if;
  update public.communities set
    icon_id=case when artwork ? 'icon' then (artwork->>'icon')::uuid else icon_id end,
    banner_id=case when artwork ? 'banner' then (artwork->>'banner')::uuid else banner_id end
    where slug=room;
  return previous;
end $$;
revoke all on function community_internal.save_settings from public, anon;
grant execute on function community_internal.save_settings to authenticated;

create function public.save_community_settings(room text, creating boolean, details jsonb, artwork jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select community_internal.save_settings(room,creating,details,artwork)
$$;
revoke all on function public.save_community_settings from public,anon;
grant execute on function public.save_community_settings to authenticated;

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
      ) or m.community_slug in (
        select cm.slug from public.community_members cm where cm.user_id=(select auth.uid()) and cm.role<>'banned'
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
    'community',case when c.slug is not null then jsonb_build_object(
      'slug',c.slug,'icon_id',c.icon_id,'name',c.name,'flair',m.community_flair,'pinned',m.community_pinned) end,
    'tags',m.tags,'owner',case when p.id is not null then
      jsonb_build_object('id',p.id,'username',p.username,'avatar_url',p.avatar_url,'verified',p.verified) end)
  from sampled s join public.media m on m.id=s.id left join public.profiles p on p.id=m.owner_id
  left join public.communities c on c.slug=m.community_slug
  order by s.position
$$;
revoke all on function public.random_feed_v1(text[],boolean,boolean,bigint[],integer) from public;
grant execute on function public.random_feed_v1(text[],boolean,boolean,bigint[],integer) to anon,authenticated;
notify pgrst,'reload schema';
