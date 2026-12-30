-- Draw without replacement within a scroll. Both tables retain the caller's RLS.
create function public.random_feed_v1(audiences text[], following_only boolean,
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
      ) else m.audience = any(audiences) end)
      and not exists (select from unnest(seen) s(id) where s.id=m.id)
    order by position limit greatest(1,least(batch_size,20))
  )
  select jsonb_build_object('id',m.id,'media_type',m.media_type,'storage_path',m.storage_path,
    'thumbnail_path',m.thumbnail_path,'carousel_items',m.carousel_items,'title',m.title,
    'description',m.description,'created_at',m.created_at,'width',m.width,'height',m.height,
    'duration_seconds',m.duration_seconds,'like_count',m.like_count,'view_count',m.view_count,
    'tags',m.tags,'owner',case when p.id is not null then
      jsonb_build_object('id',p.id,'username',p.username,'avatar_url',p.avatar_url,'verified',p.verified) end)
  from sampled s join public.media m on m.id=s.id left join public.profiles p on p.id=m.owner_id
  order by s.position
$$;
revoke all on function public.random_feed_v1(text[],boolean,boolean,bigint[],integer) from public;
grant execute on function public.random_feed_v1(text[],boolean,boolean,bigint[],integer) to anon,authenticated;
notify pgrst,'reload schema';
