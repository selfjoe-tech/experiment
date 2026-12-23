-- The root stays in Vault. Only authenticated participants can fetch a room key.
-- Never regenerate this secret during retries, rollbacks or client releases.
do $$
begin
 if not exists(select from vault.secrets where name='dm_conversations_v2') then
  perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'dm_conversations_v2');
 end if;
end $$;

create function dm_private.account_keys(viewer uuid, rooms uuid[]) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=dm_private.enabled_actor(); root bytea;
begin
 if actor is null or viewer is distinct from actor or cardinality(rooms) not between 1 and 100
 then raise exception 'Unavailable' using errcode='42501'; end if;
 select decode(decrypted_secret,'hex') into strict root from vault.decrypted_secrets where name='dm_conversations_v2';
 if octet_length(root) is distinct from 32 then raise exception 'Service unavailable'; end if;
 return coalesce((
  select jsonb_object_agg(c.id,encode(extensions.hmac(
   convert_to('goongram-dm-v2:'||c.id::text,'UTF8'),root,'sha256'),'base64'))
  from dm_private.conversations c
  where c.id=any(rooms) and actor in (c.account_a,c.account_b)
  and c.status in ('pending','accepted')
  and not exists(select from dm_private.blocks b where
   (b.blocker=c.account_a and b.blocked=c.account_b) or (b.blocker=c.account_b and b.blocked=c.account_a))
 ),'{}'::jsonb);
end $$;

create function public.dm_account_keys_v2(viewer uuid,rooms uuid[]) returns jsonb
language sql security invoker set search_path='' as $$select dm_private.account_keys(viewer,rooms)$$;

-- Preserve the original signed envelope and revision for old clients. A sender
-- can restore both sides. A recipient can only restore their own view.
create table dm_private.account_history(
 message_id uuid references dm_private.messages(id) on delete cascade,
 owner_id uuid references auth.users(id) on delete cascade,
 revision integer not null,
 packet bytea not null check(octet_length(packet) between 32 and 65536),
 primary key(message_id,owner_id)
);
alter table dm_private.account_history enable row level security;
revoke all on dm_private.account_history from public,anon,authenticated,service_role;
create function dm_private.clear_account_history() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 delete from dm_private.account_history where message_id=old.id;
 return new;
end $$;
revoke all on function dm_private.clear_account_history() from public,anon,authenticated,service_role;
create trigger clear_account_history after update of version,unsent_at on dm_private.messages
 for each row when (old.version is distinct from new.version or old.unsent_at is distinct from new.unsent_at)
 execute function dm_private.clear_account_history();

create function dm_private.account_history_v2(viewer uuid,rid uuid,ids uuid[],copies jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=dm_private.enabled_actor(); peer uuid; affected integer; delivered integer;
begin
 if actor is null or viewer is distinct from actor then raise exception 'Unavailable' using errcode='42501'; end if;
 select case when c.account_a=actor then c.account_b else c.account_a end into peer
 from dm_private.conversations c where c.id=rid and actor in (c.account_a,c.account_b)
 and c.status in ('accepted','pending') for share;
 if peer is null or exists(select from dm_private.blocks where
   (blocker=actor and blocked=peer) or (blocker=peer and blocked=actor))
 then raise exception 'Unavailable' using errcode='42501'; end if;
 if copies is null then
  if cardinality(ids)>100 then raise exception 'Batch too large'; end if;
  return coalesce((select jsonb_object_agg(q.id,replace(encode(q.packet,'base64'),E'\n',''))
   from (select distinct on (m.id) m.id,h.packet
    from dm_private.account_history h join dm_private.messages m on m.id=h.message_id and m.version=h.revision
    where m.conversation_id=rid and m.id=any(ids) and m.unsent_at is null
    and h.owner_id in (actor,m.sender) and not m.delivery_pending
    and not exists(select from dm_private.hidden_messages where user_id=actor and message_id=m.id)
    order by m.id,(h.owner_id=actor) desc) q),'{}'::jsonb);
 end if;
 if jsonb_array_length(copies)>20 or pg_column_size(copies)>1800000 then raise exception 'Batch too large'; end if;
 -- Serialize against edits, unsends and simultaneous recoveries.
 perform 1 from dm_private.messages m where m.conversation_id=rid and m.id in
  (select x.id from jsonb_to_recordset(copies) x(id uuid)) order by m.id for update;
 insert into dm_private.account_history(message_id,owner_id,revision,packet)
 select m.id,actor,m.version,dm_private.decode_envelope(x.packet)
 from jsonb_to_recordset(copies) x(id uuid,revision int,packet text,pending boolean)
 join dm_private.messages m on m.id=x.id and m.conversation_id=rid and m.version=x.revision
 where not x.pending and not m.delivery_pending and m.unsent_at is null
 and substring(m.envelope from 1 for 4)<>convert_to('GG2.','UTF8')
 and substring(dm_private.decode_envelope(x.packet) from 1 for 4)=convert_to('GG2.','UTF8')
 and not exists(select from dm_private.hidden_messages where user_id=actor and message_id=m.id)
 on conflict do nothing;
 get diagnostics affected=row_count;
 -- Old first contacts were encrypted only to the sender. Replace that outbox
 -- envelope on the same row, once, without requiring recipient enrollment.
 update dm_private.messages m set delivery_pending=false,version=m.version+1,
  envelope=dm_private.decode_envelope(x.packet),updated_at=clock_timestamp()
 from jsonb_to_recordset(copies) x(id uuid,revision int,packet text,pending boolean)
 where x.pending and m.id=x.id and m.conversation_id=rid and m.sender=actor
 and m.delivery_pending and m.unsent_at is null and m.version=x.revision
 and substring(dm_private.decode_envelope(x.packet) from 1 for 4)=convert_to('GG2.','UTF8')
 and exists(select from dm_private.enabled_accounts where user_id=peer)
 and not exists(select from dm_private.hidden_messages where user_id=actor and message_id=m.id);
 get diagnostics delivered=row_count;
 return to_jsonb(affected+delivered);
end $$;

create function public.dm_account_history_v2(viewer uuid,rid uuid,ids uuid[] default null,copies jsonb default null) returns jsonb
language sql security invoker set search_path='' as $$select dm_private.account_history_v2(viewer,rid,ids,copies)$$;
revoke all on function dm_private.account_keys(uuid,uuid[]),public.dm_account_keys_v2(uuid,uuid[]),
 dm_private.account_history_v2(uuid,uuid,uuid[],jsonb),public.dm_account_history_v2(uuid,uuid,uuid[],jsonb)
 from public,anon,service_role;
grant execute on function dm_private.account_keys(uuid,uuid[]),public.dm_account_keys_v2(uuid,uuid[]),
 dm_private.account_history_v2(uuid,uuid,uuid[],jsonb),public.dm_account_history_v2(uuid,uuid,uuid[],jsonb)
 to authenticated;
notify pgrst,'reload schema';
