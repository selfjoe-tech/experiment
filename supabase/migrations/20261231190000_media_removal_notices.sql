-- Keep the notice independent of the deleted post. Only the service role manages cleanup.
create table public.media_removal_notices (
  media_id bigint primary key,
  owner_id uuid not null,
  media_type text not null,
  posted_at timestamptz,
  reason text not null check (length(btrim(reason)) between 1 and 500),
  created_at timestamptz not null default now(),
  pending_paths text[] not null
);
alter table public.media_removal_notices enable row level security;
revoke all on public.media_removal_notices from public,anon,authenticated;
grant select,update,insert on public.media_removal_notices to service_role;
create index removal_inbox on public.media_removal_notices(owner_id,created_at desc);

create function public.remove_reported_media_v1(p_report bigint,p_media bigint,p_reason text)
returns void language plpgsql security invoker set search_path='' as $$
declare m public.media%rowtype;
begin
  select * into strict m from public.media where id=p_media for update;
  perform 1 from public.reports where id=p_report and media_id=m.id for update;
  if not found then raise exception 'Report no longer matches this post'; end if;
  insert into public.media_removal_notices(media_id,owner_id,media_type,posted_at,reason,pending_paths)
  values(m.id,m.owner_id,m.media_type,m.created_at,btrim(p_reason),array(
    select distinct path from (
      select m.storage_path as path union all select m.thumbnail_path
      union all select item->>'src' from jsonb_array_elements(
        case when jsonb_typeof(m.carousel_items)='array' then m.carousel_items else '[]'::jsonb end
      ) item
    ) files where path is not null and path<>''
  ));
  update public.reports set status='media removed' where media_id=m.id;
  delete from public.media where id=m.id;
  if not found then raise exception 'Media deletion failed'; end if;
end $$;
revoke all on function public.remove_reported_media_v1(bigint,bigint,text) from public,anon,authenticated;
grant execute on function public.remove_reported_media_v1(bigint,bigint,text) to service_role;

create function public.load_activity_v2()
returns jsonb language sql stable security definer set search_path='' as $$
  with inbox as (select public.load_activity_v1() payload)
  select payload || jsonb_build_object('removals',coalesce((
    select jsonb_agg(to_jsonb(n) order by n.created_at desc) from (
      select m.media_id,m.media_type,m.posted_at,m.created_at,m.reason,
        m.created_at>coalesce(r.read_through,'-infinity'::timestamptz) unread
      from public.media_removal_notices m
      left join public.activity_read_state r on r.user_id=m.owner_id
      where m.owner_id=auth.uid() and m.owner_id=(payload->>'viewer')::uuid
        and m.created_at>now()-interval '30 days'
      order by m.created_at desc limit 60
    ) n
  ),'[]'::jsonb)) from inbox;
$$;
revoke all on function public.load_activity_v2() from public,anon;
grant execute on function public.load_activity_v2() to authenticated;
notify pgrst,'reload schema';
