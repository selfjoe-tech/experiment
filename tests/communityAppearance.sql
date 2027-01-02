-- Disposable database with migrations applied.
begin;
select set_config('test.owner',public.console_create_account('picture_owner')::text,true),
       set_config('test.member',public.console_create_account('picture_member')::text,true);
set local role authenticated;
do $$
declare
 info jsonb:='{"name":"Night Owls","description":"Late nights","rules":"","restricted":false,"flairs":[]}';
 picture uuid:=gen_random_uuid();
 cover uuid:=gen_random_uuid();
 previous jsonb;
begin
 perform set_config('request.jwt.claim.sub',current_setting('test.owner'),true);
 perform public.save_community_settings('night_owls',true,info,jsonb_build_object('icon',picture,'banner',cover));
 assert (select icon_id=picture and banner_id=cover from public.communities where slug='night_owls');
 insert into public.media(id,owner_id,media_type,storage_path,audience,community_slug)
 overriding system value values(920,auth.uid(),'video','video.mp4','straight','night_owls');
 perform set_config('request.jwt.claim.sub',current_setting('test.member'),true);
 perform public.community_action('night_owls','join');
 assert exists(select from public.random_feed_v1('{}',true,true,'{}',8) r where r->'community'->>'icon_id'=picture::text);
 assert exists(select from public.random_feed_v1('{}',true,false,'{}',8) r where r->'community'->>'icon_id'=picture::text);
 begin
 perform public.save_community_settings('night_owls',false,info,'{"icon":null}');
 assert false;
 exception when raise_exception then null; end;
 perform set_config('request.jwt.claim.sub',current_setting('test.owner'),true);
 perform public.community_action('night_owls','promote',jsonb_build_object('user',current_setting('test.member')));
 perform set_config('request.jwt.claim.sub',current_setting('test.member'),true);
 begin
 perform public.save_community_settings('night_owls',false,info,'{"icon":"bad-url"}');
 assert false;
 exception when invalid_text_representation then null; end;
 previous:=public.save_community_settings('night_owls',false,info,'{"icon":null}');
 assert previous->>'icon'=picture::text;
 assert (select icon_id is null and banner_id=cover from public.communities where slug='night_owls');
end $$;
rollback;
