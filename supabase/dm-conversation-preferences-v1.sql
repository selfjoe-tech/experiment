begin;
create table dm_private.conversation_preferences (
 conversation_id uuid not null references dm_private.conversations(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 muted boolean not null default false,
 archived boolean not null default false,
 deleted_through bigint,
 primary key(conversation_id,user_id)
);
alter table dm_private.conversation_preferences enable row level security;
revoke all on dm_private.conversation_preferences from public,anon,authenticated,service_role;
create function dm_private.conversation_preferences_v1(action text,args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a uuid:=dm_private.enabled_actor(); rid uuid; c dm_private.conversations%rowtype; cutoff bigint; res jsonb;
begin
 if a is null then raise exception 'Messaging unavailable' using errcode='42501';end if;
 if action='list' then
  select coalesce(jsonb_agg(jsonb_build_object('conversation_id',p.conversation_id,'muted',p.muted,'archived',p.archived,'deleted_through',p.deleted_through)),'[]'::jsonb) into res
  from dm_private.conversation_preferences p where p.user_id=a;
  return res;
 end if;
 rid:=(args->>'conversation_id')::uuid;
 select * into c from dm_private.conversations where id=rid and a in(account_a,account_b) for update;
 if not found then raise exception 'Conversation unavailable' using errcode='42501';end if;
 insert into dm_private.conversation_preferences(conversation_id,user_id) values(rid,a) on conflict do nothing;
 if action='mute' then
  if jsonb_typeof(args->'value') is distinct from 'boolean' then raise exception 'Invalid value' using errcode='22023';end if;
  update dm_private.conversation_preferences set muted=(args->>'value')::boolean where conversation_id=rid and user_id=a;
 elsif action='archive' then
  if jsonb_typeof(args->'value') is distinct from 'boolean' then raise exception 'Invalid value' using errcode='22023';end if;
  update dm_private.conversation_preferences set archived=(args->>'value')::boolean,deleted_through=null where conversation_id=rid and user_id=a;
 elsif action in ('clear','delete') then
  select coalesce(max(seq),0) into cutoff from dm_private.messages where conversation_id=rid;
  insert into dm_private.hidden_messages(user_id,message_id) select a,id from dm_private.messages where conversation_id=rid and seq<=cutoff on conflict do nothing;
  if cutoff>0 then
   insert into dm_private.read_positions(conversation_id,user_id,last_read_seq) values(rid,a,cutoff)
   on conflict(conversation_id,user_id) do update set last_read_seq=greatest(dm_private.read_positions.last_read_seq,excluded.last_read_seq);
  end if;
  update dm_private.conversation_preferences set archived=false,deleted_through=case when action='delete' then cutoff else null end where conversation_id=rid and user_id=a;
 else raise exception 'Unknown action' using errcode='22023';end if;
 return jsonb_build_object('ok',true);
end;$$;
create function public.dm_conversation_preferences_v1(action text,args jsonb default '{}'::jsonb) returns jsonb
language sql security invoker set search_path='' as $$select dm_private.conversation_preferences_v1(action,args);$$;
revoke all on function dm_private.conversation_preferences_v1(text,jsonb),public.dm_conversation_preferences_v1(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function dm_private.conversation_preferences_v1(text,jsonb),public.dm_conversation_preferences_v1(text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
