-- Only the trusted application server can call the public RPC. No client table grants.
create schema gc;
revoke all on schema gc from public,anon,authenticated;
grant usage on schema gc to service_role;
create table gc.accounts(
 uid uuid primary key references public.profiles(id) on delete cascade,
 code text unique not null default left(replace(gen_random_uuid()::text,'-',''),16),
 sharing boolean not null default false, listed boolean not null default false,
 until_at timestamptz, equipped jsonb not null default '{}'
);
create table gc.visits(
 token uuid primary key, sponsor uuid not null references gc.accounts on delete cascade,
 network text not null, started timestamptz not null default now(), qualified timestamptz,
 revoked boolean not null default false, guest uuid unique references public.profiles(id) on delete set null,
 joined timestamptz, last_day date, days int default 0, check(guest<>sponsor)
);
create index on gc.visits(network,started);
create index on gc.visits(sponsor,started);
create table gc.entries(
 id bigint generated always as identity primary key, uid uuid not null references gc.accounts on delete cascade,
 at_time timestamptz default clock_timestamp(), kind text not null, delta int not null,
 ref text not null unique, state text not null default 'posted' check(state in ('posted','held','rejected')),
 item text, peer uuid references public.profiles(id) on delete set null
);
create index on gc.entries(uid,at_time desc);
create index on gc.entries(at_time);
create table gc.goods(
 sku text primary key, label text not null, category text not null, cost integer check(cost>0), hours int,
 season int check(season between 1 and 12)
);
insert into gc.goods(sku,label,category,cost,hours) values
 ('hour','1 hour','Pass',100,1),('day','24 hours','Pass',500,24),('week','7 days','Pass',2500,168),('month','30 days','Pass',8000,720),
 ('pulse','Neon Pulse','Avatar',200,null),('love','Heartbeat','Avatar',300,null),('fire','Inferno','Avatar',500,null),
 ('bolt','Electric Storm','Avatar',750,null),('crown','Royalty','Avatar',1000,null),('void','Black Hole','Avatar',1500,null),
 ('god','Goon God','Avatar',5000,null),('night','Midnight','Nameplate',250,null),('cherry','Cherry Blossom','Nameplate',350,null),
 ('dark','After Dark','Nameplate',500,null),('neon','Neon Nights','Nameplate',750,null),('gold','Liquid Gold','Nameplate',1500,null),
 ('ice','Diamond Dynasty','Nameplate',3000,null),('roses','Falling Roses','Effect',500,null),('kisses','Floating Kisses','Effect',750,null),
 ('rain','Neon Rain','Effect',1000,null),('hearts','Heart Explosion','Effect',1250,null),('galaxy','Galaxy','Effect',2000,null),
 ('entrance','Golden Entrance','Effect',3000,null),('first','Champion Gold','Avatar',null,null),
 ('second','Champion Silver','Avatar',null,null),('third','Champion Bronze','Avatar',null,null);
insert into gc.goods values ('frost','December Frost','Avatar',650,null,12),('nova','New Year Nova','Effect',800,null,1);
create table gc.owned(uid uuid references gc.accounts on delete cascade,sku text references gc.goods,primary key(uid,sku));
create table gc.gifts(
 id uuid primary key default gen_random_uuid(),sender uuid references gc.accounts on delete set null,
 recipient uuid not null references gc.accounts on delete cascade, sku text references gc.goods,
 note text check(length(note)<=200), sent timestamptz default now(), opened boolean default false
);
create index on gc.gifts(recipient,sent desc);
create table gc.months(period date primary key);
grant select,insert,update,delete on all tables in schema gc to service_role;
grant usage on all sequences in schema gc to service_role;

create function gc.blocked_pair(actor uuid,target uuid) returns boolean
language sql stable security definer set search_path='' as $$select exists(select 1 from dm_private.blocks where (blocker=actor and blocked=target) or (blocker=target and blocked=actor))$$;
create function gc.scoreboard(since_at timestamptz,end_at timestamptz,metric text)
returns table(person uuid,score bigint,standing bigint)
language sql stable set search_path='' as $$
 with scores as (
 select e.uid,sum(case metric when 'gifts' then 1 when 'visitors' then 1 else e.delta end) points,max(e.at_time) reached
 from gc.entries e join gc.accounts a on a.uid=e.uid
 where a.listed and e.state='posted' and e.at_time>=since_at and e.at_time<end_at
 and case metric when 'gifts' then e.kind='Gift sent' when 'visitors' then e.kind='Visit'
 else e.kind in ('Visit','Signup','Three days','Thirty days') end
 group by e.uid)
 select uid,points,row_number() over(order by points desc,reached,uid) from scores
$$;
create function gc.credit(v gc.visits, reason text, amount int)
returns void language plpgsql set search_path='' as $$
declare suspected boolean;
begin
 select count(*)>100 into suspected from gc.visits where sponsor=v.sponsor and started>now()-interval '1 hour';
 suspected:=suspected or exists(select 1 from gc.entries where ref='Visit/'||v.token and state<>'posted');
 insert into gc.entries(uid,kind,delta,ref,state) values(v.sponsor,reason,amount,reason||'/'||v.token,
 case when suspected then 'held' else 'posted' end) on conflict(ref) do nothing;
end $$;

create function public.gg_rewards_v1(op text, actor uuid, args jsonb default '{}')
returns jsonb language plpgsql security invoker set search_path='' set timezone='UTC' as $$
declare
 a gc.accounts; v gc.visits; product gc.goods; target uuid;
 start_at timestamptz; cutoff timestamptz; score_row record; prize text; bonus int;
 result jsonb; action_id text;  total bigint;
begin
 if op='settle' then
  cutoff:=date_trunc('month',now()); start_at:=cutoff-interval '1 month';
  delete from gc.visits where guest is null and started<now()-interval '31 days';
  update gc.visits set network='' where network<>'' and started<now()-interval '31 days';
  insert into gc.months values(start_at::date) on conflict do nothing;
  if not found then return '{}'::jsonb; end if;
  for score_row in select * from gc.scoreboard(start_at,cutoff,'earned') where standing<=100 order by person loop
   target:=score_row.person;
   bonus:=case when score_row.standing<=10 then 0 when score_row.standing<=50 then 500 else 100 end;
   prize:=(array['first','second','third'])[score_row.standing::int];
   if bonus=0 then
    update gc.accounts set until_at=greatest(now(),until_at)+make_interval(days=>case score_row.standing when 1 then 30 when 2 then 14 when 3 then 7 else 3 end) where uid=target;
    if prize is not null then insert into gc.owned values(target,prize) on conflict do nothing; end if;
   end if;
   insert into gc.entries(uid,kind,delta,ref,item) values(target,'Monthly rank #'||score_row.standing,bonus,start_at::date||'/'||target,prize);
  end loop;
  return '{}'::jsonb;
 elsif op='forget' then
  update gc.visits set revoked=true where (guest=actor or token=(args->>'token')::uuid);
  return '{}'::jsonb;
 elsif op='review' then
  update gc.entries set state=case when args->>'decision'='approve' then 'posted' else 'rejected' end, at_time=now()
    where id=(args->>'id')::bigint and state='held';
  return '{}'::jsonb;
 elsif op='queue' then
  return coalesce((select jsonb_agg(x) from (select e.id,p.username,e.kind,e.delta,e.at_time from gc.entries e join public.profiles p on p.id=e.uid where state='held' order by e.id limit 100)x),'[]');
 elsif op='styles' then
  return coalesce((select jsonb_object_agg(p.username,a1.equipped) from gc.accounts a1 join public.profiles p on a1.uid=p.id
   where p.username in(select jsonb_array_elements_text(args->'users')) and a1.equipped<>'{}'),'{}');
 elsif op='board' then
  start_at:=case args->>'period' when 'week' then date_trunc('week',now()) when 'month' then date_trunc('month',now()) else '-infinity'::timestamptz end;
  return coalesce((select jsonb_agg(jsonb_build_object('username',p.username,'avatar',p.avatar_url,'score',s.score,'rank',s.standing,'mine',s.person=actor,'style',b.equipped) order by s.standing)
   from gc.scoreboard(start_at,now(),args->>'metric') s join public.profiles p on p.id=s.person join gc.accounts b on b.uid=p.id
   where s.standing<=100 or s.person=actor),'[]');
 elsif op='begin' then
  if actor is not null then return '{}'::jsonb; end if;
  select uid into target from gc.accounts where code=args->>'code';
  if target is null or target in (select uid from gc.accounts where code=args->>'owner') or coalesce(length(args->>'network'),0)<>64 then return '{}'::jsonb; end if;
  perform pg_advisory_xact_lock(hashtextextended(args->>'network',0));
  if exists(select 1 from gc.visits where network=args->>'network' and started>now()-interval '24 hours') then return '{}'::jsonb; end if;
  insert into gc.visits(token,sponsor,network) values((args->>'token')::uuid,target,args->>'network');
  return '{"started":true}'::jsonb;
 end if;
 if op in ('visit','session') then
  if actor is not null then
   select * into v from gc.visits where guest=actor for update;
  end if;
  if v.token is null and args->>'token' is not null then
   select * into v from gc.visits where token=(args->>'token')::uuid and started>now()-interval '30 days' and guest is null for update;
  end if;
  if v.token is not null and not v.revoked and v.sponsor is distinct from actor then
   if op='visit' and (actor is null or v.guest=actor or (args->>'created')::timestamptz>=v.started) and v.qualified is null and v.started<=now()-interval '30 seconds' and v.started>now()-interval '24 hours' then
    update gc.visits set qualified=now() where token=v.token;
    perform gc.credit(v,'Visit',1);
   end if;
   if actor is not null and (v.guest=actor or (args->>'verified')::boolean and (args->>'created')::timestamptz>=v.started) then
    if v.guest is null then
     update gc.visits set guest=actor,joined=now(),last_day=current_date where token=v.token returning * into v;
     perform gc.credit(v,'Signup',10);
    elsif v.last_day<current_date then
     update gc.visits set last_day=current_date,days=days+1 where token=v.token returning * into v;
     if v.days=3 then perform gc.credit(v,'Three days',25); end if;
     if v.days>=3 and v.joined<=now()-interval '30 days' then perform gc.credit(v,'Thirty days',50); end if;
    end if;
   end if;
  end if;
  if actor is null then return '{}'::jsonb; end if;
 end if;
 if actor is null then raise exception 'Sign in required'; end if;
 insert into gc.accounts(uid) values(actor) on conflict do nothing;
 if op='session' or op='visit' then
  return (select jsonb_build_object('code',code,'sharing',sharing,'until',until_at,'unopened',(select count(*) from gc.gifts where recipient=actor and not opened)) from gc.accounts where uid=actor);
 end if;
 if op='buy' then
  select * into product from gc.goods where sku=args->>'sku' and cost is not null and (season is null or season=extract(month from now()));
  if not found then raise exception 'Item unavailable'; end if;
  target:=actor;
  if coalesce(args->>'to','')<>'' then
   select id into target from public.profiles where lower(username)=lower(args->>'to');
   if target is null or target=actor or gc.blocked_pair(actor,target) then raise exception 'Recipient unavailable'; end if;
   insert into gc.accounts(uid) values(target) on conflict do nothing;
  end if;
  perform 1 from gc.accounts where uid in(actor,target) order by uid for update;
  action_id:='purchase/'||actor||'/'||(args->>'request')::uuid;
  if exists(select 1 from gc.entries where ref=action_id) then return '{}'::jsonb; end if;
  select coalesce(sum(delta),0) into total from gc.entries where uid=actor and state='posted';
  if total<product.cost then raise exception 'Insufficient coins'; end if;
  if product.hours is null then
   insert into gc.owned values(target,product.sku) on conflict do nothing;
   if not found then raise exception 'Already owned'; end if;
  else
   update gc.accounts set until_at=greatest(now(),until_at)+make_interval(hours=>product.hours) where uid=target;
  end if;
  insert into gc.entries(uid,kind,delta,ref,item,peer) values(actor,case when target=actor then 'Purchase' else 'Gift sent' end,-product.cost,action_id,product.sku,target);
  if actor<>target then
   insert into gc.gifts(sender,recipient,sku,note) values(actor,target,product.sku,args->>'note');
   insert into gc.entries(uid,kind,delta,ref,item,peer) values(target,'Gift received',0,'gift/'||action_id,product.sku,actor);
  end if;
 elsif op='equip' then
  select * into product from gc.goods where sku=args->>'sku';
  if not exists(select 1 from gc.owned where uid=actor and sku=product.sku) then raise exception 'Not owned'; end if;
  update gc.accounts set equipped=case when equipped->>product.category=product.sku then equipped-product.category else equipped||jsonb_build_object(product.category,product.sku) end where uid=actor;
 elsif op='settings' then
  update gc.accounts set listed=coalesce((args->>'listed')::boolean,listed),sharing=coalesce((args->>'sharing')::boolean,sharing) where uid=actor;
 elsif op='open' then
  update gc.gifts set opened=true where id=(args->>'id')::uuid and recipient=actor;
 elsif op='wallet' then
  select * into a from gc.accounts where uid=actor;
  return jsonb_build_object('code',a.code,'listed',a.listed,'sharing',a.sharing,'until',a.until_at,'equipped',a.equipped,
   'balance',(select coalesce(sum(delta),0) from gc.entries where uid=actor and state='posted'),
   'pending',(select coalesce(sum(delta),0) from gc.entries where uid=actor and state='held'),
   'visits',(select count(*) from gc.entries where uid=actor and kind='Visit' and state='posted'),
   'signups',(select count(*) from gc.entries where uid=actor and kind='Signup' and state='posted'),
   'owned',coalesce((select jsonb_agg(sku) from gc.owned where uid=actor),'[]'),
   'catalog',(select jsonb_agg(g order by g.category,g.cost) from gc.goods g where season is null or season=extract(month from now()) or sku in(select sku from gc.owned where uid=actor) or sku in(select item from gc.entries where uid=actor and item is not null)),
   'gifts',coalesce((select jsonb_agg(x) from (select g.id,g.sku,g.sent,g.opened,p.username,case when g.opened then g.note end note from gc.gifts g left join public.profiles p on p.id=g.sender where recipient=actor order by opened,sent desc limit 50)x),'[]'),
   'history',coalesce((select jsonb_agg(x) from (select e.id,e.kind,e.delta,e.state,e.item,e.at_time,p.username from gc.entries e left join public.profiles p on p.id=e.peer where e.uid=actor order by e.id desc limit 50 offset greatest(0,coalesce((args->>'offset')::int,0)))x),'[]'));
 else raise exception 'Invalid action'; end if;
 return '{}'::jsonb;
end $$;
revoke all on function public.gg_rewards_v1(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.gg_rewards_v1(text,uuid,jsonb) to service_role;
revoke all on all functions in schema gc from public,anon,authenticated;
grant execute on all functions in schema gc to service_role;
