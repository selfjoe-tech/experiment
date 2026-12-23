-- One asynchronous request per incoming message and registered recipient device.
-- Neither plaintext nor any private key enters this queue.
create table dm_private.redeliveries (
  job bigint generated always as identity primary key,
  message_id uuid not null references dm_private.messages(id) on delete cascade,
  revision integer not null,
  sender_id uuid not null,
  source_id uuid not null,
  recipient_id uuid not null,
  target_id uuid not null,
  packet bytea check (octet_length(packet) between 32 and 65536),
  unique (message_id,recipient_id,target_id),
  foreign key (sender_id,source_id) references dm_private.devices(account_id,device_id) on delete cascade,
  foreign key (recipient_id,target_id) references dm_private.devices(account_id,device_id) on delete cascade
);
alter table dm_private.redeliveries enable row level security;
revoke all on dm_private.redeliveries from public,anon,authenticated;
create index redeliveries_pending on dm_private.redeliveries(sender_id,source_id,job) where packet is null;
create index redeliveries_recipient on dm_private.redeliveries(recipient_id,target_id);

create function dm_private.clear_redeliveries() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 delete from dm_private.redeliveries where message_id=old.id;
 return new;
end $$;
revoke all on function dm_private.clear_redeliveries() from public,anon,authenticated;
create trigger invalidate_redeliveries after update of version,unsent_at,envelope on dm_private.messages
for each row execute function dm_private.clear_redeliveries();

-- Recheck access at request, supply and retrieval, even after a block or revocation.
create function dm_private.can_redeliver(mid uuid, rev integer, author uuid, src uuid, recipient uuid, dest uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select exists (
  select 1 from dm_private.messages m
  join dm_private.conversations c on c.id=m.conversation_id
  join dm_private.devices s on s.account_id=author and s.device_id=src and s.revoked_at is null
  join dm_private.devices t on t.account_id=recipient and t.device_id=dest and t.revoked_at is null
  where m.id=mid and m.sender=author and m.version=rev and m.unsent_at is null and not m.delivery_pending
   and author<>recipient and c.account_a=least(author,recipient) and c.account_b=greatest(author,recipient)
   and c.status in ('accepted','pending')
   and exists(select from dm_private.enabled_accounts where user_id=author)
   and exists(select from dm_private.enabled_accounts where user_id=recipient)
   and not exists(select from dm_private.blocks b where (b.blocker=author and b.blocked=recipient) or (b.blocker=recipient and b.blocked=author))
   and not exists(select from dm_private.hidden_messages h where h.message_id=mid and h.user_id in (author,recipient))
 )
$$;
revoke all on function dm_private.can_redeliver(uuid,integer,uuid,uuid,uuid,uuid) from public,anon,authenticated;

create function dm_private.redelivery(action text,args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=dm_private.enabled_actor(); device uuid:=(args->>'device')::uuid; result jsonb;
begin
 if actor is null or device is null or not exists(
  select from dm_private.devices d where d.account_id=actor and d.device_id=device and d.revoked_at is null
 ) then raise exception 'Device unavailable' using errcode='42501'; end if;

 if action='request' then
  if jsonb_typeof(args->'items') is distinct from 'array' or jsonb_array_length(args->'items')>100 then
   raise exception 'Invalid request'; end if;
  insert into dm_private.redeliveries(message_id,revision,sender_id,source_id,recipient_id,target_id)
   select m.id,m.version,m.sender,x.source,actor,device
   from jsonb_to_recordset(args->'items') x(id uuid,version integer,source uuid)
   join dm_private.messages m on m.id=x.id and m.version=x.version
   where dm_private.can_redeliver(m.id,m.version,m.sender,x.source,actor,device)
   on conflict(message_id,recipient_id,target_id) do nothing;
  select coalesce(jsonb_agg(jsonb_build_object('id',q.message_id,'envelope',replace(encode(q.packet,'base64'),E'\n',''))),'[]'::jsonb)
  into result from dm_private.redeliveries q
  join jsonb_to_recordset(args->'items') x(id uuid,version integer,source uuid)
    on x.id=q.message_id and x.version=q.revision and x.source=q.source_id
  where q.recipient_id=actor and q.target_id=device and q.packet is not null
   and dm_private.can_redeliver(q.message_id,q.revision,q.sender_id,q.source_id,actor,device);
  return result;
 elsif action='pending' then
  select coalesce(jsonb_agg(r.item order by r.job),'[]'::jsonb) into result from (
   select q.job,jsonb_build_object('job',q.job::text,'peer',q.recipient_id,'target',q.target_id,'row',dm_private.message_json(m)) item
   from dm_private.redeliveries q join dm_private.messages m on m.id=q.message_id
   where q.sender_id=actor and q.source_id=device and q.packet is null and q.job>coalesce((args->>'after')::bigint,0)
    and dm_private.can_redeliver(q.message_id,q.revision,actor,device,q.recipient_id,q.target_id)
   order by q.job limit 12
  ) r;
  return result;
 elsif action='supply' then
  update dm_private.redeliveries q set packet=dm_private.decode_envelope(args->>'envelope')
   where q.job=(args->>'job')::bigint and q.sender_id=actor and q.source_id=device and q.packet is null
    and q.target_id=(args->>'target')::uuid and q.message_id=(args->>'id')::uuid and q.revision=(args->>'version')::integer
    and dm_private.can_redeliver(q.message_id,q.revision,actor,device,q.recipient_id,q.target_id);
  return to_jsonb(found);
 end if;
 raise exception 'Invalid action';
end $$;
create function public.dm_redelivery_v1(action text,args jsonb) returns jsonb
language sql security invoker set search_path='' as $$
 select dm_private.redelivery(action,args)
$$;
revoke all on function dm_private.redelivery(text,jsonb),public.dm_redelivery_v1(text,jsonb) from public,anon,authenticated;
grant execute on function dm_private.redelivery(text,jsonb),public.dm_redelivery_v1(text,jsonb) to authenticated;
