-- Run after dm_account_access on a test database. Only synthetic users and messages.
begin;
do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); z uuid:=gen_random_uuid();
 sa uuid:=gen_random_uuid(); sb uuid:=gen_random_uuid(); sz uuid:=gen_random_uuid();
 rid uuid:=gen_random_uuid(); mid uuid:=gen_random_uuid(); outbox uuid:=gen_random_uuid();
 k jsonb; payload text:=encode(convert_to('GG2.'||repeat('a',42),'UTF8'),'base64');
begin
 insert into auth.users(id,email,raw_user_meta_data) select u,u::text||'@example.invalid',jsonb_build_object('username','test'||left(replace(u::text,'-',''),15)) from unnest(array[a,b,z]) u;
 insert into auth.sessions(id,user_id) values(sa,a),(sb,b),(sz,z);
 insert into dm_private.enabled_accounts(user_id) values(a),(b),(z) on conflict do nothing;
 insert into dm_private.conversations(id,account_a,account_b,requester,status) values(rid,least(a,b),greatest(a,b),a,'accepted');
 insert into dm_private.messages(id,conversation_id,sender,envelope,delivery_pending) values(mid,rid,a,convert_to(repeat('a',64),'UTF8'),false),(outbox,rid,a,convert_to(repeat('a',64),'UTF8'),true);
 set local role authenticated;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'session_id',sa)::text,true);
 k:=public.dm_account_keys_v2(a,array[rid]);
 assert length(k->>rid::text)=44 and k ? rid::text;
 begin
  perform public.dm_account_keys_v2(b,array[rid]);
  raise exception 'viewer mismatch';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',z,'session_id',sz)::text,true);
 assert public.dm_account_keys_v2(z,array[rid])='{}'::jsonb;
 begin
  perform public.dm_account_history_v2(z,rid,array[mid]);
  raise exception 'history access';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'session_id',sb)::text,true);
 assert k=public.dm_account_keys_v2(b,array[rid]);
 assert public.dm_account_history_v2(b,rid,null,jsonb_build_array(jsonb_build_object('id',mid,'packet',payload,'revision',1,'pending',false),jsonb_build_object('id',outbox,'packet',payload,'revision',1,'pending',true)))='1'::jsonb;
 assert public.dm_account_history_v2(b,rid,array[mid]) ? mid::text;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'session_id',sa)::text,true);
 assert public.dm_account_history_v2(a,rid,array[mid])='{}'::jsonb;
 assert public.dm_account_history_v2(a,rid,null,jsonb_build_array(jsonb_build_object('id',mid,'packet',payload,'revision',1,'pending',false),jsonb_build_object('id',outbox,'packet',payload,'revision',1,'pending',true)))='2'::jsonb;
 assert public.dm_account_history_v2(a,rid,null,jsonb_build_array(jsonb_build_object('id',outbox,'packet',payload,'revision',1,'pending',true)))='0'::jsonb;
 reset role;
 assert exists(select from dm_private.messages where id=outbox and version=2 and not delivery_pending);
 update dm_private.messages set version=2 where id=mid;
 assert not exists(select from dm_private.account_history where message_id=mid);
 update dm_private.conversations set status='blocked' where id=rid;
 assert public.dm_account_keys_v2(a,array[rid])='{}'::jsonb;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'session_id',sz)::text,true);
 begin
  perform public.dm_account_keys_v2(a,array[rid]);
  raise exception 'bad session';
 exception when insufficient_privilege then null;end;
end $$;
select 'passed' as checks; rollback;
