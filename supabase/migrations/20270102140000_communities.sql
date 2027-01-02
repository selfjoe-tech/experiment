-- A community is a public destination for existing media. Chat and reports
-- have their own read boundaries. All writes use the authenticated identity.
create schema if not exists community_internal;
revoke all on schema community_internal from public, anon, authenticated;
grant usage on schema community_internal to authenticated;

create table public.communities (
  slug text primary key check(slug ~ '^[a-z0-9][a-z0-9_]{2,29}$'),
  name text not null check(length(btrim(name)) between 1 and 50),
  description text not null check(length(description)<=500),
  rules text not null check(length(rules)<=2000),
  flairs text[] not null check(cardinality(flairs)<=12 and length(array_to_string(flairs,','))<=300),
  restricted boolean not null default false,
  member_count integer not null default 0,
  created_at timestamptz not null default now()
);
create table public.community_members (
  slug text references public.communities on delete cascade,
  user_id uuid references public.profiles on delete cascade,
  role text not null check(role in ('owner','moderator','member','banned')),
  joined_at timestamptz not null default now(),
  primary key(slug,user_id)
);
create unique index community_owner on public.community_members(slug) where role='owner';
create index community_members_by_user on public.community_members(user_id,role);
create index community_members_list on public.community_members(slug,joined_at desc);
create table public.community_messages (
  id bigint generated always as identity primary key,
  slug text not null references public.communities on delete cascade,
  author_id uuid not null references public.profiles on delete cascade,
  channel text not null check(channel in ('general','media','off-topic')),
  body text check(length(btrim(body)) between 1 and 1500),
  created_at timestamptz not null default now()
);
create index community_chat_history on public.community_messages(slug,channel,id desc);
create index community_chat_rate on public.community_messages(author_id,created_at desc);
create table public.community_reports (
  id bigint generated always as identity primary key,
  slug text not null references public.communities on delete cascade,
  reporter uuid not null references public.profiles on delete cascade,
  post_id bigint references public.media on delete cascade,
  message_id bigint references public.community_messages on delete cascade,
  reason text not null check(length(btrim(reason)) between 1 and 300),
  created_at timestamptz not null default now(),
  check(num_nonnulls(post_id,message_id)=1),
  unique(reporter,post_id), unique(reporter,message_id)
);
create index community_queue on public.community_reports(slug,created_at);
create index community_report_post on public.community_reports(post_id);
create index community_report_message on public.community_reports(message_id);
alter table public.media
  add column community_slug text references public.communities,
  add column community_flair text,
  add column community_score integer not null default 0,
  add column community_pinned boolean not null default false;
create index community_timeline on public.media(community_slug,community_pinned desc,id desc)
  where community_slug is not null;

alter table public.communities enable row level security;
alter table public.community_members enable row level security;
alter table public.community_messages enable row level security;
alter table public.community_reports enable row level security;
revoke all on public.communities,public.community_members,public.community_messages,public.community_reports
  from public,anon,authenticated;
grant select on public.communities to anon,authenticated;
grant select on public.community_members,public.community_messages,public.community_reports to authenticated;
grant all on public.communities,public.community_members,public.community_messages,public.community_reports to service_role;
grant insert(community_slug,community_flair) on public.media to authenticated;

create function community_internal.my_role(room text) returns text
language sql stable security definer set search_path='' as $$
  select role from public.community_members
    where slug=room and user_id=(select auth.uid())
$$;
revoke all on function community_internal.my_role from public,anon;
grant execute on function community_internal.my_role to authenticated;
create policy public_directory on public.communities for select using (true);
create policy own_or_staff on public.community_members for select to authenticated
  using(user_id=(select auth.uid()) or community_internal.my_role(slug) in ('owner','moderator'));
create policy active_members on public.community_messages for select to authenticated
  using(community_internal.my_role(slug) in ('owner','moderator','member'));
create policy staff_queue on public.community_reports for select to authenticated
  using(community_internal.my_role(slug) in ('owner','moderator'));

create function community_internal.count_members() returns trigger
language plpgsql security definer set search_path='' as $$
declare change_count integer:=0;
begin
  if tg_op<>'DELETE' and new.role<>'banned' then change_count:=1; end if;
  if tg_op<>'INSERT' and old.role<>'banned' then change_count:=change_count-1; end if;
  if change_count<>0 then
    update public.communities set member_count=member_count+change_count where slug=coalesce(new.slug,old.slug);
  end if;
  return null;
end $$;
create trigger update_member_count after insert or update or delete on public.community_members
  for each row execute function community_internal.count_members();

-- Validate the destination in the same transaction as the media insert.
-- Existing owner UPDATE permissions must never allow self-pinning or retargeting.
create function community_internal.guard_post() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if tg_op='UPDATE' then
    if current_user in ('authenticated','anon') and
       (old.community_slug,old.community_flair,old.community_pinned,old.community_score) is distinct from
       (new.community_slug,new.community_flair,new.community_pinned,new.community_score) then
      raise exception 'Community details cannot be changed here.';
    end if;
    return new;
  end if;
  if new.community_score<>0 or new.community_pinned or (new.community_slug is null and new.community_flair is not null)
    then raise exception 'Invalid community details.'; end if;
  if new.community_slug is null then return new; end if;
  if new.owner_id is distinct from auth.uid() or coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
     or not exists(
      select from public.communities c join public.community_members m on m.slug=c.slug
      where c.slug=new.community_slug and m.user_id=auth.uid()
        and (m.role in ('owner','moderator') or (m.role='member' and not c.restricted))
        and (new.community_flair is null or new.community_flair=any(c.flairs))
     ) then raise exception 'Check your membership, posting access and flair before publishing.'; end if;
  return new;
end $$;
create trigger guard_community_post before insert or update of community_slug,community_flair,community_pinned,community_score on public.media
  for each row execute function community_internal.guard_post();

-- Scores are public, individual votes are visible only to their voter.
create table public.community_votes (
  post_id bigint references public.media on delete cascade,
  voter uuid references public.profiles on delete cascade,
  value smallint not null check(value in (-1,1)),
  primary key(post_id,voter)
);
alter table public.community_votes enable row level security;
revoke all on public.community_votes from public,anon,authenticated;
grant select on public.community_votes to authenticated;
create policy own_votes on public.community_votes for select to authenticated using(voter=(select auth.uid()));
create index community_voter on public.community_votes(voter);
create function community_internal.score_vote() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  update public.media set community_score=community_score+coalesce(new.value,0)-coalesce(old.value,0)
    where id=coalesce(new.post_id,old.post_id) and community_slug is not null;
  return null;
end $$;
create trigger count_vote after insert or update or delete on public.community_votes
  for each row execute function community_internal.score_vote();

create function community_internal.act(room text, action text, payload jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  privilege text;
  staff boolean;
  target uuid;
  item bigint;
  labels text[];
  label text;
  msg text:=btrim(payload->>'body');
begin
  if actor is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'Sign in first.'; end if;
  if action in ('create','settings') then
    labels:='{}';
    for label in select distinct btrim(value) from jsonb_array_elements_text(payload->'flairs') where btrim(value)<>'' loop
      if length(label)>24 then raise exception 'Keep each flair under 25 characters.'; end if;
      labels:=array_append(labels,label);
    end loop;
    if cardinality(labels)>12 then raise exception 'Choose up to 12 flairs.'; end if;
    if action='create' then
      if exists(select from public.community_members where user_id=actor and role='owner' and joined_at>now()-interval '1 day' offset 4)
        then raise exception 'You can start up to five communities per day.'; end if;
      insert into public.communities(slug,name,description,rules,flairs,restricted)
        values(room,btrim(payload->>'name'),btrim(payload->>'description'),btrim(payload->>'rules'),labels,(payload->>'restricted')::boolean);
      insert into public.community_members(slug,user_id,role) values(room,actor,'owner');
      return;
    end if;
  end if;
  -- Serialize role changes, including simultaneous join and ban requests.
  if action in ('join','leave','ban','unban','promote','demote') then
    perform from public.communities where slug=room for update;
  end if;
  select role into privilege from public.community_members where slug=room and user_id=actor for share;
  staff:=coalesce(privilege in ('owner','moderator'),false);
  if privilege='banned' then raise exception 'You are banned from this community.'; end if;
  if action='join' then
    insert into public.community_members(slug,user_id,role) values(room,actor,'member') on conflict do nothing;
    return;
  end if;
  if privilege is null then raise exception 'Join this community first.'; end if;
  if action='leave' and privilege<>'owner' then
    delete from public.community_members where slug=room and user_id=actor;
  elsif action='vote' then
    item:=(payload->>'id')::bigint;
    perform from public.media where id=item and community_slug=room for update;
    if not found then raise exception 'Post unavailable.'; end if;
    if payload->>'value'='0' then
      delete from public.community_votes where post_id=item and voter=actor;
    else
      insert into public.community_votes(post_id,voter,value) values(item,actor,(payload->>'value')::smallint)
        on conflict(post_id,voter) do update set value=excluded.value;
    end if;
  elsif action='send' then
    perform pg_advisory_xact_lock(hashtextextended(actor::text,10));
    if exists(select from public.community_messages where author_id=actor and created_at>clock_timestamp()-interval '10 seconds' offset 7)
      then raise exception 'Slow down and try again in a few seconds.'; end if;
    if msg is null or msg !~ '[^[:space:]]' then raise exception 'Write a message.'; end if;
    insert into public.community_messages(slug,author_id,channel,body) values(room,actor,payload->>'channel',msg);
  elsif action='delete_message' then
    item:=(payload->>'id')::bigint;
    update public.community_messages set body=null where id=item and slug=room and (author_id=actor or staff);
    if not found then raise exception 'Cannot remove this message.'; end if;
    delete from public.community_reports where message_id=item;
  elsif action in ('report_post','report_message') then
    item:=(payload->>'id')::bigint;
    if action='report_post' then
      perform from public.media where id=item and community_slug=room for share;
      if not found then raise exception 'Post unavailable.'; end if;
      insert into public.community_reports(slug,reporter,post_id,reason) values(room,actor,item,msg);
    else
      perform from public.community_messages where id=item and slug=room and body is not null for share;
      if not found then raise exception 'Message unavailable.'; end if;
      insert into public.community_reports(slug,reporter,message_id,reason) values(room,actor,item,msg);
    end if;
  elsif not staff then raise exception 'Moderator access required.';
  elsif action='dismiss' then
    delete from public.community_reports where slug=room and id=(payload->>'id')::bigint;
  elsif action='settings' then
    update public.communities set name=btrim(payload->>'name'),description=btrim(payload->>'description'),
      rules=btrim(payload->>'rules'),flairs=labels,restricted=(payload->>'restricted')::boolean where slug=room;
  elsif action in ('pin','unpin','remove') then
    item:=(payload->>'id')::bigint;
    if action='remove' then
      -- Community moderators can unlist, never delete a creator's original.
      update public.media set community_slug=null,community_flair=null,community_pinned=false,community_score=0 where id=item and community_slug=room;
      if not found then raise exception 'Post unavailable.'; end if;
      delete from public.community_votes where post_id=item;
      delete from public.community_reports where post_id=item and slug=room;
    else
      update public.media set community_pinned=(action='pin') where id=item and community_slug=room;
    end if;
  elsif action in ('promote','demote','ban','unban') then
    target:=(payload->>'user')::uuid;
    if actor=target or (action in ('promote','demote') and privilege<>'owner') then raise exception 'Owner access required.'; end if;
    update public.community_members set role=case action when 'promote' then 'moderator' when 'ban' then 'banned' else 'member' end
      where slug=room and user_id=target and role=case action when 'unban' then 'banned' when 'demote' then 'moderator' else 'member' end;
    if not found then raise exception 'This member role cannot be changed.'; end if;
  else raise exception 'Action unavailable.';
  end if;
end $$;
revoke all on function community_internal.act from public,anon;
grant execute on function community_internal.act to authenticated;
create function public.community_action(room text, action text, payload jsonb default '{}')
returns void language sql security invoker set search_path='' as $$
  select community_internal.act(room,action,payload)
$$;
revoke all on function public.community_action from public,anon;
grant execute on function public.community_action to authenticated;

do $$ begin
  if exists(select from pg_publication where pubname='supabase_realtime') then
    alter publication supabase_realtime add table public.community_messages;
  end if;
end $$;

-- Signed-out users see zero memberships through RLS.
grant select(slug,user_id,role) on public.community_members to anon;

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
      'slug',c.slug,'name',c.name,'flair',m.community_flair,'pinned',m.community_pinned) end,
    'tags',m.tags,'owner',case when p.id is not null then
      jsonb_build_object('id',p.id,'username',p.username,'avatar_url',p.avatar_url,'verified',p.verified) end)
  from sampled s join public.media m on m.id=s.id left join public.profiles p on p.id=m.owner_id
  left join public.communities c on c.slug=m.community_slug
  order by s.position
$$;
revoke all on function public.random_feed_v1(text[],boolean,boolean,bigint[],integer) from public;
grant execute on function public.random_feed_v1(text[],boolean,boolean,bigint[],integer) to anon,authenticated;
notify pgrst,'reload schema';
