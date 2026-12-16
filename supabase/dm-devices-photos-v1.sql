begin;
-- Closed beta only. Public keys are directory entries, not trust decisions.
create table dm_private.devices (
 account_id uuid not null references auth.users(id) on delete cascade,
 device_id uuid not null,
 fingerprint text not null check(fingerprint~'^[A-Za-z0-9_-]{43}$'),
 public_device jsonb not null,
 link_proof text check(link_proof is null or length(link_proof)<=4096),
 created_at timestamptz not null default clock_timestamp(),
 revoked_at timestamptz,
 primary key(account_id,device_id),
 unique(account_id,fingerprint)
);
create table dm_private.photo_reservations (
 id uuid primary key,
 conversation_id uuid not null references dm_private.conversations(id) on delete cascade,
 uploader uuid not null references auth.users(id) on delete cascade,
 message_id uuid not null,
 object_name text generated always as (conversation_id::text||'/'||uploader::text||'/'||id::text||'.enc') stored unique,
 created_at timestamptz not null default clock_timestamp()
);
create index dm_photo_uploader_time on dm_private.photo_reservations(uploader,created_at desc);
create index dm_photo_room_message on dm_private.photo_reservations(conversation_id,message_id);
alter table dm_private.devices enable row level security;
alter table dm_private.photo_reservations enable row level security;
revoke all on dm_private.devices,dm_private.photo_reservations from public,anon,authenticated,service_role;

create function dm_private.enabled_actor() returns uuid
language plpgsql stable security definer set search_path='' as $$
declare a uuid:=auth.uid();
begin
 if a is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
 or not exists(select 1 from dm_private.enabled_accounts where user_id=a)
 then return null; end if;
 return a;
end;$$;

create function dm_private.device_dispatch(action text,args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a uuid:=dm_private.enabled_actor(); p uuid; d uuid; rid uuid; f text; doc jsonb; ek jsonb; sk jsonb; proof text; res jsonb; old dm_private.devices%rowtype;
begin
 if a is null then raise exception 'Private messaging disabled' using errcode='42501'; end if;
 if args is null or jsonb_typeof(args)<>'object' then raise exception 'Invalid arguments' using errcode='22023'; end if;
 if action='list' then
  p:=coalesce((args->>'account')::uuid,a);
  if p<>a and not exists(select 1 from dm_private.conversations c where c.status='accepted' and c.account_a=least(a,p) and c.account_b=greatest(a,p))
   then raise exception 'Directory unavailable' using errcode='42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('device',public_device,'link_proof',link_proof,'created_at',created_at,'revoked_at',revoked_at) order by created_at),'[]'::jsonb) into res
  from dm_private.devices where account_id=p;
  return res;
 end if;
 perform pg_advisory_xact_lock(hashtextextended('dm-devices:'||a::text,0));
 if action='revoke' then
  d:=(args->>'device_id')::uuid;
  update dm_private.devices set revoked_at=coalesce(revoked_at,clock_timestamp()) where account_id=a and device_id=d;
  if not found then raise exception 'Device unavailable' using errcode='42501'; end if;
  return jsonb_build_object('revoked',true);
 end if;
 if action<>'register' then raise exception 'Unknown action' using errcode='22023'; end if;
 doc:=args->'device'; ek:=doc->'encryption'; sk:=doc->'signing'; f:=doc->>'fingerprint'; proof:=args->>'link_proof'; d:=(doc->>'device')::uuid;
 -- Reconstruct an allowlisted public-only document. Reject extra key fields, including private JWK parameters.
 if doc is null or jsonb_typeof(doc)<>'object' or doc->>'v' is distinct from '1' or doc->>'account' is distinct from a::text
 or d is null or f is null or f!~'^[A-Za-z0-9_-]{43}$'
 or ek->>'kty' is distinct from 'RSA' or ek->>'e' is distinct from 'AQAB'
 or coalesce(ek->>'n','')!~'^[A-Za-z0-9_-]{512}$'
 or sk->>'kty' is distinct from 'EC' or sk->>'crv' is distinct from 'P-256'
 or coalesce(sk->>'x','')!~'^[A-Za-z0-9_-]{43}$' or coalesce(sk->>'y','')!~'^[A-Za-z0-9_-]{43}$'
 or doc is distinct from jsonb_build_object('v',1,'account',a::text,'device',d::text,'fingerprint',f,'encryption',jsonb_build_object('kty','RSA','e','AQAB','n',ek->>'n'),'signing',jsonb_build_object('kty','EC','crv','P-256','x',sk->>'x','y',sk->>'y'))
 or (proof is not null and (length(proof)>4096 or proof!~'^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'))
 then raise exception 'Invalid public device' using errcode='22023'; end if;
 select * into old from dm_private.devices where account_id=a and device_id=d;
 if found then
  if old.public_device is distinct from doc or old.link_proof is distinct from proof or old.revoked_at is not null then raise exception 'Device identity cannot be replaced' using errcode='42501'; end if;
  return jsonb_build_object('registered',true);
 end if;
 -- Bound directory size; revocation does not erase history.
 if (select count(*) from dm_private.devices where account_id=a)>=32 or (select count(*) from dm_private.devices where account_id=a and revoked_at is null)>=4 then
  raise exception 'Device limit reached' using errcode='P0001'; end if;
 insert into dm_private.devices(account_id,device_id,fingerprint,public_device,link_proof) values(a,d,f,doc,proof);
 return jsonb_build_object('registered',true);
end;$$;
create function public.dm_devices_v1(action text,args jsonb default '{}'::jsonb) returns jsonb
language sql security invoker set search_path='' as $$select dm_private.device_dispatch(action,args);$$;

create function dm_private.reserve_photo(args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a uuid:=dm_private.enabled_actor(); rid uuid:=(args->>'conversation_id')::uuid; mid uuid:=(args->>'message_id')::uuid; pid uuid:=(args->>'id')::uuid; room dm_private.conversations%rowtype; old dm_private.photo_reservations%rowtype;
begin
 if a is null then raise exception 'Private messaging disabled' using errcode='42501'; end if;
 if rid is null or mid is null or pid is null then raise exception 'Invalid attachment reservation' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('dm-user:'||a::text,0));
 select * into room from dm_private.conversations where id=rid and a in(account_a,account_b) for update;
 if not found or room.status<>'accepted' or not exists(select 1 from dm_private.enabled_accounts e where e.user_id=case when room.account_a=a then room.account_b else room.account_a end) then raise exception 'Conversation unavailable' using errcode='42501'; end if;
 if exists(select 1 from dm_private.messages where id=mid) then raise exception 'Reserve photos before sending' using errcode='22023'; end if;
 select * into old from dm_private.photo_reservations where id=pid;
 if found then
  if old.uploader=a and old.conversation_id=rid and old.message_id=mid and old.created_at>clock_timestamp()-interval '15 minutes' then return jsonb_build_object('path',old.object_name); end if;
  raise exception 'Attachment unavailable' using errcode='42501';
 end if;
 if (select count(*) from dm_private.photo_reservations where uploader=a and created_at>clock_timestamp()-interval '1 day')>=12 or
 (select count(*) from dm_private.photo_reservations where uploader=a and conversation_id=rid and message_id=mid)>=4
 then raise exception 'Photo limit reached' using errcode='P0001'; end if;
 insert into dm_private.photo_reservations(id,conversation_id,uploader,message_id) values(pid,rid,a,mid) returning * into old;
 return jsonb_build_object('path',old.object_name);
end;$$;
create function public.dm_reserve_photo_v1(args jsonb) returns jsonb
language sql security invoker set search_path='' as $$select dm_private.reserve_photo(args);$$;

-- Storage authorization returns a boolean, no data or keys. Never allow overwrites.
create function dm_private.photo_allowed(object_path text,operation text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists (
  select 1 from dm_private.photo_reservations r
  join dm_private.conversations c on c.id=r.conversation_id
  left join dm_private.messages m on m.id=r.message_id and m.conversation_id=r.conversation_id and m.sender=r.uploader
  cross join (select dm_private.enabled_actor() as actor) x
  where r.object_name=object_path and x.actor in(c.account_a,c.account_b)
    and case operation
      when 'upload' then r.uploader=x.actor and c.status='accepted' and m.id is null
        and r.created_at>statement_timestamp()-interval '15 minutes'
        and exists(select 1 from dm_private.enabled_accounts e where e.user_id=case when c.account_a=x.actor then c.account_b else c.account_a end)
      when 'read' then (m.id is not null and m.unsent_at is null and not exists(select 1 from dm_private.hidden_messages h where h.user_id=x.actor and h.message_id=m.id))
        or (m.id is null and r.uploader=x.actor and r.created_at>statement_timestamp()-interval '15 minutes')
      else false end
 );
$$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('dm-encrypted-photos','dm-encrypted-photos',false,8388608,array['application/octet-stream']);
create policy dm_photo_read on storage.objects for select to authenticated
using(bucket_id='dm-encrypted-photos' and dm_private.photo_allowed(name,'read'));
create policy dm_photo_insert on storage.objects for insert to authenticated
with check(bucket_id='dm-encrypted-photos' and dm_private.photo_allowed(name,'upload'));
-- Defense in depth: unrelated future permissive policies cannot bypass the bucket rules.
create policy dm_photo_read_guard on storage.objects as restrictive for select to authenticated
using(bucket_id<>'dm-encrypted-photos' or dm_private.photo_allowed(name,'read'));
create policy dm_photo_insert_guard on storage.objects as restrictive for insert to authenticated
with check(bucket_id<>'dm-encrypted-photos' or dm_private.photo_allowed(name,'upload'));
create policy dm_photo_no_update on storage.objects as restrictive for update to anon,authenticated
using(bucket_id<>'dm-encrypted-photos') with check(bucket_id<>'dm-encrypted-photos');
create policy dm_photo_no_delete on storage.objects as restrictive for delete to anon,authenticated
using(bucket_id<>'dm-encrypted-photos');
create policy dm_photo_no_anon_read on storage.objects as restrictive for select to anon
using(bucket_id<>'dm-encrypted-photos');
create policy dm_photo_no_anon_insert on storage.objects as restrictive for insert to anon
with check(bucket_id<>'dm-encrypted-photos');

revoke all on function dm_private.enabled_actor(),dm_private.device_dispatch(text,jsonb),dm_private.reserve_photo(jsonb),dm_private.photo_allowed(text,text),public.dm_devices_v1(text,jsonb),public.dm_reserve_photo_v1(jsonb) from public,anon,authenticated,service_role;
grant execute on function dm_private.device_dispatch(text,jsonb),dm_private.reserve_photo(jsonb),dm_private.photo_allowed(text,text),public.dm_devices_v1(text,jsonb),public.dm_reserve_photo_v1(jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
