begin;
create or replace function dm_private.dispatch(action text, args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=dm_private.enabled_actor();
 peer uuid;
 room dm_private.conversations%rowtype;
 msg dm_private.messages%rowtype;
 rid uuid;
 mid uuid;
 now_at timestamptz;
 body_bytes bytea;
 cursor_seq bigint;
 result jsonb;
begin
 if actor is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
 or not exists(select 1 from dm_private.enabled_accounts e where e.user_id=actor)
 then raise exception 'Private messaging is not enabled for this account' using errcode='42501'; end if;
 if args is null or jsonb_typeof(args)<>'object' then raise exception 'Invalid arguments' using errcode='22023'; end if;
 if action='inbox' then
  select coalesce(jsonb_agg(row_to_json(r) order by r.updated_at desc),'[]'::jsonb) into result from (
   select c.id,c.status,c.requester,c.updated_at,case when c.account_a=actor then c.account_b else c.account_a end as peer,
    coalesce((select max(m.seq) from dm_private.messages m where m.conversation_id=c.id),0) as last_seq,
    coalesce((select p.last_read_seq from dm_private.read_positions p where p.conversation_id=c.id and p.user_id=actor),0) as last_read_seq,
    (select dm_private.message_json(m) from dm_private.messages m where m.conversation_id=c.id and not exists(select 1 from dm_private.hidden_messages h where h.user_id=actor and h.message_id=m.id) order by m.seq desc limit 1) as preview_message
   from dm_private.conversations c where actor in(c.account_a,c.account_b)
    and (c.status<>'pending' or exists(select 1 from dm_private.messages m where m.conversation_id=c.id))
   order by c.updated_at desc,c.id limit 100
  ) r;
  return result;
 end if;
 if action in ('request','block') then
  peer:=(args->>'peer')::uuid;
  if peer is null or peer=actor then raise exception 'Invalid recipient' using errcode='22023'; end if;
  -- Serialize requests/blocks for the same pair and rate-limit room creation per actor.
  perform pg_advisory_xact_lock(hashtextextended('dm-user:'||actor::text,0));
  perform pg_advisory_xact_lock(hashtextextended('dm-pair:'||least(actor,peer)::text||':'||greatest(actor,peer)::text,0));
  if action='block' then
   if not exists(select 1 from dm_private.enabled_accounts where user_id=peer) then raise exception 'Recipient unavailable' using errcode='42501'; end if;
   insert into dm_private.blocks(blocker,blocked) values(actor,peer) on conflict do nothing;
   update dm_private.conversations set status='blocked',updated_at=clock_timestamp() where account_a=least(actor,peer) and account_b=greatest(actor,peer);
   return jsonb_build_object('blocked',true);
  end if;
  if not exists(select 1 from dm_private.enabled_accounts where user_id=peer)
    or exists(select 1 from dm_private.blocks where (blocker=actor and blocked=peer) or (blocker=peer and blocked=actor))
  then raise exception 'Recipient unavailable' using errcode='42501'; end if;
  select * into room from dm_private.conversations where account_a=least(actor,peer) and account_b=greatest(actor,peer);
  if not found then
   if (select count(*) from dm_private.conversations where requester=actor and created_at>clock_timestamp()-interval '1 day')>=20
    then raise exception 'Request rate limit' using errcode='P0001'; end if;
   insert into dm_private.conversations(account_a,account_b,requester) values(least(actor,peer),greatest(actor,peer),actor) returning * into room;
  end if;
  return jsonb_build_object('id',room.id,'status',room.status,'requester',room.requester,'peer',peer,'last_seq',coalesce((select max(m.seq) from dm_private.messages m where m.conversation_id=room.id),0),'last_read_seq',coalesce((select p.last_read_seq from dm_private.read_positions p where p.conversation_id=room.id and p.user_id=actor),0));
 end if;
 if action not in ('accept','decline','fetch','send','edit','unsend','hide','read') then raise exception 'Unknown action' using errcode='22023'; end if;
 rid:=(args->>'conversation_id')::uuid;
 if rid is null then raise exception 'Missing conversation' using errcode='22023'; end if;
 -- Send/edit/unsend and request state changes serialize on the conversation row.
 -- A per-sender lock limits aggregate sends across conversations.
 if action in ('send','edit') then perform pg_advisory_xact_lock(hashtextextended('dm-user:'||actor::text,0)); end if;
 select * into room from dm_private.conversations where id=rid and actor in(account_a,account_b) for update;
 if not found then raise exception 'Conversation unavailable' using errcode='42501'; end if;
 peer:=case when room.account_a=actor then room.account_b else room.account_a end;
 now_at:=clock_timestamp();
 if action='fetch' then
  cursor_seq:=coalesce((args->>'before_seq')::bigint,9223372036854775807);
  select coalesce(jsonb_agg(dm_private.message_json(m) order by m.seq desc),'[]'::jsonb) into result
  from (select m.* from dm_private.messages m where m.conversation_id=rid and m.seq<cursor_seq and not exists
    (select 1 from dm_private.hidden_messages h where h.user_id=actor and h.message_id=m.id)
    order by m.seq desc limit 100) m;
  return result;
 end if;
 if action in ('accept','decline') then
  if room.status<>'pending' or actor=room.requester or not exists(select 1 from dm_private.messages where conversation_id=rid) then raise exception 'Request unavailable' using errcode='42501'; end if;
  update dm_private.conversations set status=case when action='accept' then 'accepted' else 'declined' end,updated_at=now_at where id=rid;
  return jsonb_build_object('status',case when action='accept' then 'accepted' else 'declined' end);
 end if;
 if action='read' then
  cursor_seq:=(args->>'seq')::bigint;
  if cursor_seq is null or not exists(select 1 from dm_private.messages where conversation_id=rid and seq=cursor_seq) then raise exception 'Invalid read position' using errcode='22023'; end if;
  insert into dm_private.read_positions(conversation_id,user_id,last_read_seq) values(rid,actor,cursor_seq)
  on conflict(conversation_id,user_id) do update set last_read_seq=greatest(dm_private.read_positions.last_read_seq,excluded.last_read_seq);
  return jsonb_build_object('read',true);
 end if;
 mid:=(args->>'id')::uuid;
 if mid is null then raise exception 'Missing message ID' using errcode='22023'; end if;
 if action='send' then
  if room.status not in ('accepted','pending') or not exists(select 1 from dm_private.enabled_accounts where user_id=peer)
   then raise exception 'Conversation not accepting messages' using errcode='42501'; end if;
  body_bytes:=dm_private.decode_envelope(args->>'envelope');
  select * into msg from dm_private.messages where id=mid;
  if found then
   if msg.conversation_id=rid and msg.sender=actor and msg.envelope=body_bytes then return dm_private.message_json(msg); end if;
   raise exception 'Message ID unavailable' using errcode='23505';
  end if;
  if room.status='pending' then
   if exists(select 1 from dm_private.messages where conversation_id=rid) then raise exception 'Wait for the recipient to accept' using errcode='42501'; end if;
   if exists(select 1 from dm_private.photo_reservations where message_id=mid and conversation_id=rid) then raise exception 'First message must not use attachments' using errcode='42501';end if;
   update dm_private.conversations set requester=actor where id=rid;
  end if;
  if exists(select 1 from dm_private.photo_reservations r where r.message_id=mid and r.uploader=actor and r.conversation_id=rid and r.created_at<=now_at-interval '15 minutes') then raise exception 'Photo reservation expired' using errcode='42501'; end if;
  if (select count(*) from dm_private.messages where sender=actor and created_at>now_at-interval '1 minute')>=30 then raise exception 'Send rate limit' using errcode='P0001'; end if;
  insert into dm_private.messages(id,conversation_id,sender,envelope) values(mid,rid,actor,body_bytes) returning * into msg;
  update dm_private.conversations set updated_at=msg.updated_at where id=rid;
  return dm_private.message_json(msg);
 end if;
 select * into msg from dm_private.messages where id=mid and conversation_id=rid for update;
 if not found then raise exception 'Message unavailable' using errcode='42501'; end if;
 if action='hide' then
  insert into dm_private.hidden_messages(user_id,message_id) values(actor,mid) on conflict do nothing;
  return jsonb_build_object('hidden',true);
 end if;
 if msg.sender<>actor then raise exception 'Only sender can change this message' using errcode='42501'; end if;
 if action='unsend' then
  if msg.unsent_at is not null then return dm_private.message_json(msg); end if;
  if not dm_private.within_window(msg.created_at,now_at,30) then raise exception 'Unsend window expired' using errcode='42501'; end if;
  update dm_private.messages set envelope=null,unsent_at=now_at,updated_at=now_at,version=version+1 where id=mid returning * into msg;
  return dm_private.message_json(msg);
 end if;
 if room.status<>'accepted' or msg.unsent_at is not null or not dm_private.within_window(msg.created_at,now_at,15)
 then raise exception 'Edit window expired or message unavailable' using errcode='42501'; end if;
 if (args->>'version')::integer is distinct from msg.version then raise exception 'Message version changed' using errcode='40001'; end if;
 body_bytes:=dm_private.decode_envelope(args->>'envelope');
 update dm_private.messages set envelope=body_bytes,edited_at=now_at,updated_at=now_at,version=version+1 where id=mid returning * into msg;
 return dm_private.message_json(msg);
end;
$$;
create or replace function dm_private.device_dispatch(action text,args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a uuid:=dm_private.enabled_actor(); p uuid; d uuid; rid uuid; f text; doc jsonb; ek jsonb; sk jsonb; proof text; res jsonb; old dm_private.devices%rowtype;
begin
 if a is null then raise exception 'Private messaging disabled' using errcode='42501'; end if;
 if args is null or jsonb_typeof(args)<>'object' then raise exception 'Invalid arguments' using errcode='22023'; end if;
 if action='list' then
  p:=coalesce((args->>'account')::uuid,a);
  if p<>a and not exists(select 1 from dm_private.conversations c where c.status in ('accepted','pending') and c.account_a=least(a,p) and c.account_b=greatest(a,p))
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
 or length(coalesce(ek->>'n',''))<>512 or coalesce(ek->>'n','')!~'^[A-Za-z0-9_-]+$'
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

create or replace function dm_private.ui_dispatch(action text,args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a uuid:=dm_private.enabled_actor(); rid uuid; peer uuid; room dm_private.conversations%rowtype; u text; res jsonb;
begin
 if a is null then raise exception 'Messaging disabled' using errcode='42501'; end if;
 if args is null or jsonb_typeof(args)<>'object' then raise exception 'Invalid arguments' using errcode='22023'; end if;
 if action='account' then return jsonb_build_object('id',a,'enabled',true);end if;
 if action='search' then
  u:=lower(btrim(args->>'username'));
  if u is null or u!~'^[a-z0-9._]{1,30}$' then raise exception 'Invalid username' using errcode='22023';end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'username',p.username,'avatar_url',p.avatar_url)),'[]'::jsonb) into res
   from public.profiles p join dm_private.enabled_accounts e on e.user_id=p.id
   where lower(p.username)=u and p.id<>a and not exists(select 1 from dm_private.blocks b where (b.blocker=a and b.blocked=p.id) or (b.blocker=p.id and b.blocked=a));
  return res;
 end if;
 if action='directory' then
  u:=lower(btrim(coalesce(args->>'query','')));
  if length(u)>30 or u!~'^[a-z0-9._]*$' then return '[]'::jsonb;end if;
  select coalesce(jsonb_agg(to_jsonb(r) order by r.username),'[]'::jsonb) into res from (
   select p.id,p.username,p.avatar_url from public.profiles p
   join dm_private.enabled_accounts e on e.user_id=p.id
   where p.id<>a and left(lower(p.username),length(u))=u
    and not exists(select 1 from dm_private.blocks b where (b.blocker=a and b.blocked=p.id) or (b.blocker=p.id and b.blocked=a))
   order by p.username limit 30
  )r;
  return res;
 end if;
 if action='names' then
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'username',p.username,'avatar_url',p.avatar_url)),'[]'::jsonb) into res
  from public.profiles p where p.id=a or exists(select 1 from dm_private.conversations c where a in(c.account_a,c.account_b) and p.id in(c.account_a,c.account_b));
  return res;
 end if;
 rid:=(args->>'conversation_id')::uuid;
 select * into room from dm_private.conversations where id=rid and a in(account_a,account_b);
 if not found then raise exception 'Conversation unavailable' using errcode='42501';end if;
 peer:=case when room.account_a=a then room.account_b else room.account_a end;
 if action='state' then
  return jsonb_build_object('status',room.status,'peer_read_seq',coalesce((select last_read_seq from dm_private.read_positions where conversation_id=rid and user_id=peer),0),
    'typing',room.status='accepted' and exists(select 1 from dm_private.typing where conversation_id=rid and user_id=peer and expires_at>clock_timestamp()));
 end if;
 if action='typing' then
  if room.status<>'accepted' or not exists(select 1 from dm_private.enabled_accounts where user_id=peer) then raise exception 'Conversation unavailable' using errcode='42501';end if;
  insert into dm_private.typing(conversation_id,user_id,expires_at) values(rid,a,clock_timestamp()+interval '7 seconds')
  on conflict(conversation_id,user_id) do update set expires_at=excluded.expires_at;
  return jsonb_build_object('ok',true);
 end if;
 raise exception 'Unknown action' using errcode='22023';
end;$$;

create or replace function dm_private.notify_inbox_change() returns trigger language plpgsql security definer set search_path='' as $$
declare a uuid;b uuid;
begin
 if TG_TABLE_NAME='conversations' then
  if new.status='pending' and not exists(select 1 from dm_private.messages where conversation_id=new.id) then return new; end if;
  a:=new.account_a;b:=new.account_b;
 else select account_a,account_b into a,b from dm_private.conversations where id=new.conversation_id;end if;
 -- Broadcast is best-effort; successful message commits must not depend on realtime.
 begin
  if a is not null then perform realtime.send('{}'::jsonb,'refresh','dm-account:'||a::text,true);end if;
  if b is not null then perform realtime.send('{}'::jsonb,'refresh','dm-account:'||b::text,true);end if;
 exception when others then null;
 end;
 return new;
end;$$;

notify pgrst,'reload schema';
commit;
