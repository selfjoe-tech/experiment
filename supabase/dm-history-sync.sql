create table dm_private.history_copies (
 account_id uuid not null, target uuid not null, source uuid not null,
 message_id uuid not null references dm_private.messages(id) on delete cascade,
 revision integer not null, packet text not null check(octet_length(packet) between 100 and 65536),
 primary key(account_id,target,message_id),
 foreign key(account_id,target) references dm_private.devices(account_id,device_id) on delete cascade,
 foreign key(account_id,source) references dm_private.devices(account_id,device_id) on delete cascade
);
alter table dm_private.history_copies enable row level security;
revoke all on dm_private.history_copies from public,anon,authenticated;

create function dm_private.history_sync(target_id uuid, ids uuid[], copies jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=dm_private.enabled_actor(); result jsonb; affected bigint;
begin
 if actor is null or not exists(select from dm_private.devices where account_id=actor and device_id=target_id and revoked_at is null)
 then raise exception 'Device unavailable'; end if;
 if copies is not null then
  if jsonb_array_length(copies)>50 then raise exception 'Batch too large'; end if;
  insert into dm_private.history_copies(account_id,target,source,message_id,revision,packet)
  select actor,target_id,x.source,m.id,m.version,x.packet
  from jsonb_to_recordset(copies) x(source uuid,message_id uuid,revision integer,packet text)
  join dm_private.messages m on m.id=x.message_id and m.version=x.revision and m.unsent_at is null
  join dm_private.conversations c on c.id=m.conversation_id and actor in (c.account_a,c.account_b)
  join dm_private.devices d on d.account_id=actor and d.device_id=x.source and d.revoked_at is null and d.device_id<>target_id
  on conflict(account_id,target,message_id) do update set source=excluded.source,revision=excluded.revision,packet=excluded.packet;
  get diagnostics affected = row_count;
  return to_jsonb(affected);
 end if;
 if cardinality(ids)>100 then raise exception 'Batch too large'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',h.message_id,'source',h.source,'packet',h.packet)),'[]'::jsonb) into result
 from dm_private.history_copies h join dm_private.messages m on m.id=h.message_id and m.version=h.revision and m.unsent_at is null
 join dm_private.devices d on d.account_id=actor and d.device_id=h.source and d.revoked_at is null
 where h.account_id=actor and h.target=target_id and h.message_id=any(ids);
 return result;
end $$;
create function public.dm_history_sync_v1(target_id uuid,ids uuid[] default null,copies jsonb default null) returns jsonb
language sql security invoker set search_path='' as $$select dm_private.history_sync(target_id,ids,copies)$$;
revoke all on function dm_private.history_sync(uuid,uuid[],jsonb),public.dm_history_sync_v1(uuid,uuid[],jsonb) from public,anon;
grant execute on function dm_private.history_sync(uuid,uuid[],jsonb),public.dm_history_sync_v1(uuid,uuid[],jsonb) to authenticated;

create function dm_private.clear_history_copies() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 delete from dm_private.history_copies where message_id=old.id;
 return new;
end $$;
revoke all on function dm_private.clear_history_copies() from public,anon,authenticated;
create trigger clear_old_history after update of version,unsent_at on dm_private.messages
 for each row when (old.version is distinct from new.version or old.unsent_at is distinct from new.unsent_at)
 execute function dm_private.clear_history_copies();
