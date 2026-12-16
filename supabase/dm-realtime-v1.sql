begin;
-- Only private per-account invalidations, never contents, ciphertext, IDs or keys.
create function dm_private.own_realtime_topic() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce(realtime.topic() = 'dm-account:'||dm_private.enabled_actor()::text,false);
$$;
revoke all on function dm_private.own_realtime_topic() from public,anon,authenticated,service_role;
grant execute on function dm_private.own_realtime_topic() to authenticated;
create policy dm_realtime_receive on realtime.messages for select to authenticated
 using(extension='broadcast' and dm_private.own_realtime_topic());
create policy dm_realtime_receive_guard on realtime.messages as restrictive for select to authenticated
 using(coalesce(realtime.topic(),'') not like 'dm-account:%' or (extension='broadcast' and dm_private.own_realtime_topic()));
create policy dm_realtime_anon_guard on realtime.messages as restrictive for select to anon
 using(coalesce(realtime.topic(),'') not like 'dm-account:%');
create policy dm_realtime_no_client_send on realtime.messages as restrictive for insert to anon,authenticated
 with check(coalesce(realtime.topic(),'') not like 'dm-account:%');
create function dm_private.notify_inbox_change() returns trigger language plpgsql security definer set search_path='' as $$
declare a uuid;b uuid;
begin
 if TG_TABLE_NAME='conversations' then a:=new.account_a;b:=new.account_b;
 else select account_a,account_b into a,b from dm_private.conversations where id=new.conversation_id;end if;
 -- Broadcast is best-effort; successful message commits must not depend on realtime.
 begin
  if a is not null then perform realtime.send('{}'::jsonb,'refresh','dm-account:'||a::text,true);end if;
  if b is not null then perform realtime.send('{}'::jsonb,'refresh','dm-account:'||b::text,true);end if;
 exception when others then null;
 end;
 return new;
end;$$;
revoke all on function dm_private.notify_inbox_change() from public,anon,authenticated,service_role;
create trigger dm_notify_conversation after insert or update on dm_private.conversations for each row execute function dm_private.notify_inbox_change();
create trigger dm_notify_message after insert or update on dm_private.messages for each row execute function dm_private.notify_inbox_change();
create trigger dm_notify_receipt after insert or update on dm_private.read_positions for each row execute function dm_private.notify_inbox_change();
create trigger dm_notify_typing after insert or update on dm_private.typing for each row execute function dm_private.notify_inbox_change();
commit;