begin;
create table dm_private.typing (
 conversation_id uuid not null references dm_private.conversations(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 expires_at timestamptz not null,
 primary key(conversation_id,user_id)
);
alter table dm_private.typing enable row level security;
revoke all on dm_private.typing from public,anon,authenticated,service_role;
create function dm_private.ui_dispatch(action text,args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a uuid:=dm_private.enabled_actor(); rid uuid; peer uuid; room dm_private.conversations%rowtype; u text; res jsonb;
begin
 if a is null then raise exception 'Messaging disabled' using errcode='42501'; end if;
 if args is null or jsonb_typeof(args)<>'object' then raise exception 'Invalid arguments' using errcode='22023'; end if;
 if action='account' then return jsonb_build_object('id',a,'enabled',true);end if;
 if action='search' then
  u:=lower(btrim(args->>'username'));
  if u is null or u!~'^[a-z0-9._]{1,30}$' then raise exception 'Invalid username' using errcode='22023';end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'username',p.username)),'[]'::jsonb) into res
   from public.profiles p join dm_private.enabled_accounts e on e.user_id=p.id
   where lower(p.username)=u and p.id<>a and not exists(select 1 from dm_private.blocks b where (b.blocker=a and b.blocked=p.id) or (b.blocker=p.id and b.blocked=a));
  return res;
 end if;
 if action='names' then
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'username',p.username)),'[]'::jsonb) into res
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
create function public.dm_ui_v1(action text,args jsonb default '{}'::jsonb) returns jsonb
language sql security invoker set search_path='' as $$select dm_private.ui_dispatch(action,args);$$;
revoke all on function dm_private.ui_dispatch(text,jsonb),public.dm_ui_v1(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function dm_private.ui_dispatch(text,jsonb),public.dm_ui_v1(text,jsonb) to authenticated;
notify pgrst,'reload schema';
commit;
