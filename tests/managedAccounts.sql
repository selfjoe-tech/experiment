-- Run against an isolated test database with the console migrations installed.
begin;
do $$
declare
  actor uuid:=public.console_create_account('test_console_a');
  other_actor uuid:=public.console_create_account('test_console_b');
  peer uuid:=gen_random_uuid();
  rid uuid;
  packet text:=encode(convert_to('GG2.'||repeat('x',64),'UTF8'),'base64');
  batch jsonb;
  seq_no bigint;
begin
  assert exists(select from public.profiles p join auth.users u using(id)
    join public.console_publishers a on a.owner_id=p.id and a.enabled
    where p.id=actor and p.email is null and u.email is null and u.encrypted_password is null and u.banned_until>now());
  begin
    perform public.console_create_account('test_console_a');
    raise exception 'Duplicate handle allowed';
  exception when unique_violation then null; end;
  insert into auth.users(id,email,raw_user_meta_data,is_anonymous) values(peer,'test@example.invalid','{"username":"test_peer"}',false);
  insert into public.console_publishers(owner_id) values(peer);
  insert into dm_private.conversations(account_a,account_b,requester)
    values(least(actor,peer),greatest(actor,peer),peer) returning id into rid;
  insert into dm_private.messages(id,conversation_id,sender,envelope) values(gen_random_uuid(),rid,peer,decode(packet,'base64')) returning seq into seq_no;
  assert (public.console_inbox(0)->0->>'unread')::boolean;
  assert jsonb_array_length(public.console_thread(actor,rid,'fetch','{}')->'items')=1;
  begin
    perform public.console_thread(peer,rid,'fetch','{}');
    raise exception 'Publishing permission alone must never grant inbox access';
  exception when insufficient_privilege then null; end;
  begin
    perform public.console_thread(other_actor,rid,'key','{}');
    raise exception 'Wrong managed profile admitted';
  exception when insufficient_privilege then null; end;
  perform public.console_thread(actor,rid,'read',jsonb_build_object('seq',seq_no));
  assert not (public.console_inbox(0)->0->>'unread')::boolean;
  perform public.console_thread(actor,rid,'reply',jsonb_build_object('id',gen_random_uuid(),'envelope',replace(packet,E'\n','')));
  assert exists(select from dm_private.conversations where id=rid and status='accepted');
  insert into dm_private.blocks values(peer,actor);
  begin
    perform public.console_thread(actor,rid,'fetch','{}');
    raise exception 'Blocked conversation admitted';
  exception when insufficient_privilege then null; end;
  assert not has_function_privilege('authenticated','public.console_thread(uuid,uuid,text,jsonb)','execute');
  assert not has_function_privilege('anon','public.console_create_account(text)','execute');
  batch:=jsonb_build_array(jsonb_build_object('owner_id',actor,'id',gen_random_uuid(),'kind','text','body','Test'));
  assert public.console_stories(batch)=1;
  assert public.console_stories(batch)=1;
  assert (select count(*) from public.stories where owner_id=actor and published)=1;
  update public.console_publishers set enabled=false where owner_id=actor;
  begin
    perform public.console_stories(batch);
    raise exception 'Disabled publisher admitted';
  exception when raise_exception then
    if sqlerrm <> 'Publisher unavailable' then raise; end if;
  end;
end $$;
rollback;
