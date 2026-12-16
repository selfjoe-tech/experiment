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
  return jsonb_build_object('id',room.id,'status',room.status);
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
  if room.status<>'pending' or actor=room.requester then raise exception 'Request unavailable' using errcode='42501'; end if;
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
  if room.status<>'accepted' or not exists(select 1 from dm_private.enabled_accounts where user_id=peer)
   then raise exception 'Conversation not accepting messages' using errcode='42501'; end if;
  body_bytes:=dm_private.decode_envelope(args->>'envelope');
  select * into msg from dm_private.messages where id=mid;
  if found then
   if msg.conversation_id=rid and msg.sender=actor and msg.envelope=body_bytes then return dm_private.message_json(msg); end if;
   raise exception 'Message ID unavailable' using errcode='23505';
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