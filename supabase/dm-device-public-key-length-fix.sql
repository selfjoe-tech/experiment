create or replace function dm_private.device_dispatch(action text,args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a uuid:=dm_private.enabled_actor(); p uuid; d uuid; rid uuid; f text; doc jsonb; ek jsonb; sk jsonb; proof text; res jsonb; old dm_private.devices%rowtype;
begin
 if a is null then raise exception 'Private messaging disabled' using errcode='42501'; end if;
 if args is null or jsonb_typeof(args)<>'object' then raise exception 'Invalid arguments' using errcode='22023'; end if;
 if action='list' then
  p:=coalesce((args->>'account')::uuid,a);
  if p<>a and not exists(select 1 from dm_private.conversations c where c.status='accepted' and c.account_a=least(a,p) and c.account_b=greatest(a,p))
   then raise exception 'Directory unavailable' using errcode='42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('device',public_device,'link_proof',link_proof,'created_at',created_at,'revoked_at',revoked_at) order by created_at),'[]'::jsonb) into res
  from dm_private.devices where account_id=p;
  return res;
 end if;
 perform pg_advisory_xact_lock(hashtextextended('dm-devices:'||a::text,0));
 if action='revoke' then
  d:=(args->>'device_id')::uuid;
  update dm_private.devices set revoked_at=coalesce(revoked_at,clock_timestamp()) where account_id=a and device_id=d;
  if not found then raise exception 'Device unavailable' using errcode='42501'; end if;
  return jsonb_build_object('revoked',true);
 end if;
 if action<>'register' then raise exception 'Unknown action' using errcode='22023'; end if;
 doc:=args->'device'; ek:=doc->'encryption'; sk:=doc->'signing'; f:=doc->>'fingerprint'; proof:=args->>'link_proof'; d:=(doc->>'device')::uuid;
 -- Reconstruct an allowlisted public-only document. Reject extra key fields, including private JWK parameters.
 if doc is null or jsonb_typeof(doc)<>'object' or doc->>'v' is distinct from '1' or doc->>'account' is distinct from a::text
 or d is null or f is null or f!~'^[A-Za-z0-9_-]{43}$'
 or ek->>'kty' is distinct from 'RSA' or ek->>'e' is distinct from 'AQAB'
 or length(coalesce(ek->>'n',''))<>512 or coalesce(ek->>'n','')!~'^[A-Za-z0-9_-]+$'
 or sk->>'kty' is distinct from 'EC' or sk->>'crv' is distinct from 'P-256'
 or coalesce(sk->>'x','')!~'^[A-Za-z0-9_-]{43}$' or coalesce(sk->>'y','')!~'^[A-Za-z0-9_-]{43}$'
 or doc is distinct from jsonb_build_object('v',1,'account',a::text,'device',d::text,'fingerprint',f,'encryption',jsonb_build_object('kty','RSA','e','AQAB','n',ek->>'n'),'signing',jsonb_build_object('kty','EC','crv','P-256','x',sk->>'x','y',sk->>'y'))
 or (proof is not null and (length(proof)>4096 or proof!~'^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$'))
 then raise exception 'Invalid public device' using errcode='22023'; end if;
 select * into old from dm_private.devices where account_id=a and device_id=d;
 if found then
  if old.public_device is distinct from doc or old.link_proof is distinct from proof or old.revoked_at is not null then raise exception 'Device identity cannot be replaced' using errcode='42501'; end if;
  return jsonb_build_object('registered',true);
 end if;
 -- Bound directory size; revocation does not erase history.
 if (select count(*) from dm_private.devices where account_id=a)>=32 or (select count(*) from dm_private.devices where account_id=a and revoked_at is null)>=4 then
  raise exception 'Device limit reached' using errcode='P0001'; end if;
 insert into dm_private.devices(account_id,device_id,fingerprint,public_device,link_proof) values(a,d,f,doc,proof);
 return jsonb_build_object('registered',true);
end;$$;
