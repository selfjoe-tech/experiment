-- Empty private wake-ups only. Use transition tables so a page of requests
-- produces one event per account. Offline devices still use the durable queue.
create function dm_private.wake_delivery() returns trigger
language plpgsql security definer set search_path='' as $$
declare person uuid;
begin
 if tg_table_name='devices' then
  -- A new device needs history from its own browsers. It can also receive
  -- first contacts that were still in the original sender's outbox.
  for person in
   select account_id from changed_rows
   union
   select m.sender from dm_private.messages m
   join dm_private.conversations c on c.id=m.conversation_id
   join changed_rows d on d.account_id=case when c.account_a=m.sender then c.account_b else c.account_a end
   where m.delivery_pending and m.unsent_at is null and c.status in ('accepted','pending')
    and not exists(select from dm_private.blocks b where
     (b.blocker=m.sender and b.blocked=d.account_id) or (b.blocker=d.account_id and b.blocked=m.sender))
  loop
   perform realtime.send('{}'::jsonb,'delivery-needed','dm-account:'||person::text,true);
  end loop;
 elsif tg_table_name='redeliveries' and tg_op='INSERT' then
  for person in select recipient_id from changed_rows union select sender_id from changed_rows loop
   perform realtime.send('{}'::jsonb,'delivery-needed','dm-account:'||person::text,true);
  end loop;
 elsif tg_table_name='redeliveries' then
  for person in select distinct recipient_id from changed_rows where packet is not null loop
   perform realtime.send('{}'::jsonb,'refresh','dm-account:'||person::text,true);
  end loop;
 else
  for person in select distinct account_id from changed_rows loop
   perform realtime.send('{}'::jsonb,'refresh','dm-account:'||person::text,true);
  end loop;
 end if;
 return null;
exception when others then
 -- Realtime outages must never roll back registration or a stored packet.
 raise warning 'Encrypted delivery notification unavailable (%)',sqlstate;
 return null;
end $$;

revoke all on function dm_private.wake_delivery() from public,anon,authenticated;
create trigger dm_device_ready after insert on dm_private.devices
 referencing new table as changed_rows for each statement execute function dm_private.wake_delivery();
create trigger dm_copy_requested after insert on dm_private.redeliveries
 referencing new table as changed_rows for each statement execute function dm_private.wake_delivery();
create trigger dm_copy_supplied after update on dm_private.redeliveries
 referencing new table as changed_rows for each statement execute function dm_private.wake_delivery();
create trigger dm_history_received after insert on dm_private.history_copies
 referencing new table as changed_rows for each statement execute function dm_private.wake_delivery();
create trigger dm_history_replaced after update on dm_private.history_copies
 referencing new table as changed_rows for each statement execute function dm_private.wake_delivery();
