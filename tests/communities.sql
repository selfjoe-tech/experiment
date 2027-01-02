-- Run on a disposable database after the Goongram migrations.
begin;
select set_config('test.owner',public.console_create_account('room_owner')::text,true),
       set_config('test.member',public.console_create_account('room_member')::text,true),
       set_config('test.other',public.console_create_account('room_other')::text,true);
set local role authenticated;
select set_config('request.jwt.claim.sub',current_setting('test.owner'),true);
select public.community_action('test_room','create','{"name":"Test","rules":"","description":"","flairs":["Art"],"restricted":false}');
select public.community_action('test_room','send','{"channel":"general","body":"Hello"}');
insert into public.media(id,owner_id,media_type,storage_path,audience,community_slug,community_flair)
  overriding system value values
  (901,auth.uid(),'video','a','straight','test_room','Art'),
  (902,auth.uid(),'image','b','straight','test_room',null);
select set_config('request.jwt.claim.sub',current_setting('test.member'),true);
do $$ begin
  assert not exists(select from public.community_messages);
  begin
    insert into public.media(id,owner_id,media_type,storage_path,audience,community_slug)
    overriding system value values(903,auth.uid(),'video','c','straight','test_room');
    assert false;
  exception when raise_exception then null; end;
  perform public.community_action('test_room','join');
  assert (select member_count=2 from public.communities where slug='test_room');
  assert (select count(*)=1 from public.community_messages);
  assert (select count(*)=2 from public.random_feed_v1('{}',true,false,'{}',8));
  assert (select count(*)=1 from public.random_feed_v1('{}',true,true,'{}',8) r
    where r->>'media_type'='video' and r->'community'->>'flair'='Art');
  perform public.community_action('test_room','vote','{"id":901,"value":1}');
  perform public.community_action('test_room','vote','{"id":901,"value":-1}');
  assert (select community_score=-1 from public.media where id=901);
  perform public.community_action('test_room','report_post','{"id":901,"body":"Off topic"}');
  assert not exists(select from public.community_reports);
  begin
    perform public.community_action('test_room','pin','{"id":901}');
    assert false;
  exception when raise_exception then null; end;
  begin
    perform public.community_action('test_room','delete_message',jsonb_build_object('id',(select min(id) from public.community_messages)));
    assert false;
  exception when raise_exception then null; end;
end $$;
select set_config('request.jwt.claim.sub',current_setting('test.owner'),true);
do $$ begin
  assert (select count(*)=1 from public.community_reports);
  begin
    update public.media set community_pinned=true where id=901;
    assert false;
  exception when raise_exception or insufficient_privilege then null; end;
  perform public.community_action('test_room','pin','{"id":901}');
  assert (select community_pinned from public.media where id=901);
  perform public.community_action('test_room','remove','{"id":901}');
  assert (select community_slug is null and community_score=0 from public.media where id=901);
  assert not exists(select from public.community_reports);
  perform public.community_action('test_room','ban',jsonb_build_object('user',current_setting('test.member')));
  assert (select member_count=1 from public.communities where slug='test_room');
end $$;
select set_config('request.jwt.claim.sub',current_setting('test.member'),true);
do $$ begin
  assert not exists(select from public.community_messages);
  begin
    perform public.community_action('test_room','join');
    assert false;
  exception when raise_exception then null; end;
end $$;
select set_config('request.jwt.claim.sub','',true);
set local role anon;
do $$ begin
  assert not exists(select from public.community_members);
  assert exists(select from public.random_feed_v1('{straight}',false,false,'{}',8) r where r->'community'->>'slug'='test_room');
  assert not exists(select from public.random_feed_v1('{}',true,false,'{}',8));
end $$;
rollback;
