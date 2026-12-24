-- Run inside a disposable transaction with the migration already loaded.
do $$
declare
 u uuid; t uuid; name text; w jsonb; c text; k uuid:=gen_random_uuid(); buy jsonb;
begin
 select id into u from public.profiles limit 1;
 select id,username into t,name from public.profiles where id<>u and not gc.blocked_pair(id,u) limit 1;
 assert t is not null;
 c:=public.gg_rewards_v1('session',u)->>'code';
 perform public.gg_rewards_v1('begin',null,jsonb_build_object('code',c,'network',repeat('a',64),'token',k));
 perform public.gg_rewards_v1('visit',null,jsonb_build_object('token',k));
 assert (public.gg_rewards_v1('wallet',u)->>'balance')::int=0;
 update gc.visits set started=now()-interval '31 seconds' where token=k;
 perform public.gg_rewards_v1('visit',null,jsonb_build_object('token',k));
 perform public.gg_rewards_v1('visit',null,jsonb_build_object('token',k));
 perform public.gg_rewards_v1('session',t,jsonb_build_object('token',k,'created',now(),'verified',true));
 for i in 1..3 loop
  update gc.visits set last_day=current_date-1,joined=now()-interval '31 days' where token=k;
  perform public.gg_rewards_v1('session',t);
 end loop;
 assert (public.gg_rewards_v1('wallet',u)->>'balance')::int=86;
 perform public.gg_rewards_v1('forget',t);
 assert (select revoked from gc.visits where token=k);
 assert not (public.gg_rewards_v1('begin',null,jsonb_build_object('code',c,'owner',c,'network',repeat('b',64),'token',gen_random_uuid()))?'started');
 assert jsonb_array_length(public.gg_rewards_v1('board',u))=0;
 perform public.gg_rewards_v1('settings',u,'{"listed":true}');
 update gc.entries set at_time=now()-interval '10 seconds' where uid=u;
 assert jsonb_array_length(public.gg_rewards_v1('board',u))=1;
 buy:=jsonb_build_object('sku','hour','request',gen_random_uuid());
 begin perform public.gg_rewards_v1('buy',u,buy); raise exception 'Overspent';
 exception when others then if sqlerrm<>'Insufficient coins' then raise; end if; end;
 insert into gc.entries(uid,kind,delta,ref) values(u,'Test',500,'test');
 perform public.gg_rewards_v1('buy',u,buy);
 perform public.gg_rewards_v1('buy',u,buy);
 assert (public.gg_rewards_v1('session',u)->>'until')::timestamptz=now()+interval '1 hour';
 perform public.gg_rewards_v1('buy',u,jsonb_build_object('sku','pulse','to',name,'request',gen_random_uuid()));
 perform public.gg_rewards_v1('equip',t,'{"sku":"pulse"}');
 w:=public.gg_rewards_v1('wallet',t);
 assert w->'equipped'->>'Avatar'='pulse';
 assert (public.gg_rewards_v1('wallet',u)->>'balance')::int=286;
 perform public.gg_rewards_v1('open',t,jsonb_build_object('id',w->'gifts'->0->>'id'));
 update gc.entries set at_time=now()-interval '1 month' where uid=u;
 perform public.gg_rewards_v1('settle',null);
 perform public.gg_rewards_v1('settle',null);
 assert (public.gg_rewards_v1('session',u)->>'until')::timestamptz=now()+interval '721 hours';
 assert not has_function_privilege('authenticated','public.gg_rewards_v1(text,uuid,jsonb)','execute');
end $$;
