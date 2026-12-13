-- A page-load credit is a creator-program expense, not an ad impression.
alter table public.watch_monetization_sessions
  add column if not exists credit_basis text not null default 'ad_load';
alter table public.watch_monetization_sessions
  drop constraint if exists watch_monetization_amount_check;
alter table public.watch_monetization_sessions
  add constraint watch_monetization_amount_check check (
    credit_basis in ('ad_load','watch_page')
    and (status <> 'credited' or (
      credited_at is not null and rate_per_1000 is not null
      and amount_usd is not null
      and rate_per_1000 in (0.200,0.300,0.250,0.370)
      and amount_usd = rate_per_1000 / 1000
      and ((credit_basis='ad_load' and ad_zone_id is not null)
        or (credit_basis='watch_page' and ad_zone_id is null))
    ))
  );

create or replace function public.credit_watch_page_load(
  p_media_id bigint, p_viewer_id uuid, p_visitor_hash text, p_network_hash text
) returns boolean
language plpgsql security invoker set search_path = ''
as $$
declare
  v_creator uuid;
  v_verified boolean;
  v_rate numeric;
  v_day date := (now() at time zone 'Africa/Johannesburg')::date;
begin
  if p_media_id is null or p_media_id < 1
    or p_visitor_hash is null or p_visitor_hash !~ '^[0-9a-f]{64}$'
    or p_network_hash is null or p_network_hash !~ '^[0-9a-f]{64}$' then
    return false;
  end if;

  -- Serialize competing credits across videos as well as across repeat visits.
  perform pg_catalog.pg_advisory_xact_lock(7101, pg_catalog.hashtext(p_network_hash));
  perform pg_catalog.pg_advisory_xact_lock(7102, pg_catalog.hashtext(p_visitor_hash));

  select m.owner_id, p.verified into v_creator, v_verified
    from public.media m join public.profiles p on p.id=m.owner_id
    where m.id=p_media_id and m.media_type='video' and m.duration_seconds>=30
    for update of p;
  if not found or v_creator is null or v_creator=p_viewer_id then return false; end if;

  if exists(select 1 from public.watch_monetization_sessions s
    where s.media_id=p_media_id and s.visit_day=v_day and s.status='credited'
      and (s.visitor_hash=p_visitor_hash or s.network_hash=p_network_hash
           or (p_viewer_id is not null and s.viewer_id=p_viewer_id))) then
    return false;
  end if;

  -- Preserve existing rolling limits and reject rapid traffic.
  if (select count(*) from public.watch_monetization_sessions
      where visitor_hash=p_visitor_hash and status='credited' and created_at>=now()-interval '24 hours')>=20
    or (select count(*) from public.watch_monetization_sessions
      where network_hash=p_network_hash and status='credited' and created_at>=now()-interval '24 hours')>=60
    or (select count(*) from public.watch_monetization_sessions
      where visitor_hash=p_visitor_hash and created_at>=now()-interval '10 minutes')>=12
    or (select count(*) from public.watch_monetization_sessions
      where network_hash=p_network_hash and created_at>=now()-interval '10 minutes')>=40 then
    return false;
  end if;

  v_rate := case when v_verified then 0.300 else 0.200 end;
  insert into public.watch_monetization_sessions
    (media_id,creator_id,viewer_id,visitor_hash,network_hash,visit_day,status,
     credited_at,credit_basis,ad_zone_id,rate_per_1000,amount_usd)
    values (p_media_id,v_creator,p_viewer_id,p_visitor_hash,p_network_hash,v_day,'credited',
     now(),'watch_page',null,v_rate,v_rate/1000);
  return true;
exception when unique_violation then return false;
end;
$$;
revoke all on function public.credit_watch_page_load(bigint,uuid,text,text) from public, anon, authenticated;
grant execute on function public.credit_watch_page_load(bigint,uuid,text,text) to service_role;
