-- Only the creation function can register a new identity. The publishing
-- allowlist is independent and can never grant access to a creator's inbox.
create table public.console_accounts (
  owner_id uuid primary key references public.profiles(id) on delete cascade deferrable initially deferred,
  created_at timestamptz not null default now()
);
alter table public.console_accounts enable row level security;
revoke all on public.console_accounts from public,anon,authenticated,service_role;
grant select on public.console_accounts to service_role;

alter table public.profiles alter column email drop not null;
create function goongram_console.guard_email() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if exists(select from public.console_accounts where owner_id=new.id) then
    if new.email is not null or new.hash is not null then
      raise exception 'Managed profiles cannot have credentials';
    end if;
  elsif new.email is null then
    raise exception 'An email address is required to create a profile.';
  end if;
  return new;
end $$;
create trigger enforce_profile_email before insert or update of email,hash,id on public.profiles
for each row execute function goongram_console.guard_email();

-- Keep normal registration intact. No user metadata or caller-supplied ID
-- can opt into the console-only path.
create or replace function private.handle_new_auth_user()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  v_username text := lower(trim(coalesce(new.raw_user_meta_data ->> 'username', '')));
  v_email text := lower(trim(coalesce(new.email, '')));
begin
  if v_username !~ '^[a-z0-9._]{1,30}$' then
    raise exception 'A valid username is required to create a profile.';
  end if;
  if exists(select from public.console_accounts where owner_id=new.id) then
    if new.email is not null or new.phone is not null or new.encrypted_password is not null
       or new.banned_until is distinct from '9999-12-31 00:00:00+00'::timestamptz then
      raise exception 'Invalid console identity';
    end if;
    insert into public.profiles(id,username,email) values(new.id,v_username,null);
  else
    if v_email = '' then
      raise exception 'An email address is required to create a profile.';
    end if;
    insert into public.profiles (id,username,email) values(new.id,v_username,v_email)
    on conflict (id) do update set username=excluded.username,email=excluded.email;
  end if;
  insert into public.user_preferences(user_id) values(new.id) on conflict(user_id) do nothing;
  return new;
end $$;

create function public.console_create_account(handle text) returns uuid
language plpgsql security definer set search_path='' as $$
declare account uuid := gen_random_uuid();
begin
  if handle is null or handle !~ '^[a-z0-9._]{1,30}$' or handle ~ '^[.]+$' then
    raise exception 'Invalid username';
  end if;
  insert into public.console_accounts(owner_id) values(account);
  -- Messages require auth.users foreign keys. No identity provider, address,
  -- phone, password or login session is created for this permanently banned ID.
  insert into auth.users(id,instance_id,aud,role,raw_user_meta_data,raw_app_meta_data,
    banned_until,is_anonymous,created_at,updated_at)
  values(account,'00000000-0000-0000-0000-000000000000','authenticated','authenticated',
    jsonb_build_object('username',handle),'{}','9999-12-31 00:00:00+00',false,now(),now());
  insert into public.console_publishers(owner_id) values(account);
  return account;
end $$;

create function public.console_inbox(skip_count integer) returns jsonb
language sql security definer set search_path='' as $$
  select coalesce(jsonb_agg(q order by q.updated_at desc,q.id,q.owner_id),'[]') from (
    select a.owner_id, c.id, c.updated_at, c.status, p.username,
      exists(select from dm_private.messages m where m.conversation_id=c.id and m.sender<>a.owner_id
        and m.seq>coalesce(r.last_read_seq,0) and m.unsent_at is null and not m.delivery_pending) as unread
    from public.console_accounts a
    join dm_private.conversations c on a.owner_id in(c.account_a,c.account_b)
    join public.profiles p on p.id=case when c.account_a=a.owner_id then c.account_b else c.account_a end
    left join dm_private.read_positions r on r.user_id=a.owner_id and r.conversation_id=c.id
    where c.status in ('pending','accepted')
      and exists(select from dm_private.messages m where m.conversation_id=c.id and not m.delivery_pending)
      and not exists(select from dm_private.blocks b where (b.blocker=a.owner_id and b.blocked=p.id)
        or (b.blocker=p.id and b.blocked=a.owner_id))
    order by c.updated_at desc,c.id,a.owner_id limit 50 offset greatest(0,skip_count)
  ) q
$$;

-- Server-only bridge for existing conversations. Verify membership, blocks
-- and enrollment again on every operation, including the final send.
create function public.console_thread(actor uuid, rid uuid, operation text, args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  room dm_private.conversations%rowtype;
  peer uuid;
  root bytea;
  packet bytea;
  items jsonb;
  cursor_seq bigint;
begin
  if not exists(select from public.console_accounts where owner_id=actor) then
    raise exception 'Unavailable' using errcode='42501';
  end if;
  select * into room from dm_private.conversations c
    where c.id=rid and actor in(c.account_a,c.account_b) and c.status in ('pending','accepted') for update;
  if not found then raise exception 'Unavailable' using errcode='42501'; end if;
  peer:=case when room.account_a=actor then room.account_b else room.account_a end;
  if (select count(*) from dm_private.enabled_accounts where user_id in(actor,peer))<>2
    or exists(select from dm_private.blocks where (blocker=actor and blocked=peer) or (blocker=peer and blocked=actor))
  then raise exception 'Unavailable' using errcode='42501'; end if;

  if operation='read' then
    cursor_seq:=(args->>'seq')::bigint;
    if not exists(select from dm_private.messages where conversation_id=rid and seq=cursor_seq and not delivery_pending)
    then raise exception 'Invalid read position'; end if;
    insert into dm_private.read_positions(conversation_id,user_id,last_read_seq) values(rid,actor,cursor_seq)
      on conflict(conversation_id,user_id) do update set last_read_seq=greatest(dm_private.read_positions.last_read_seq,excluded.last_read_seq);
    return 'true';
  elsif operation='reply' then
    if room.status='pending' and (room.requester<>peer or not exists(
      select from dm_private.messages where conversation_id=rid and sender=peer and not delivery_pending and unsent_at is null))
    then raise exception 'Request unavailable'; end if;
    perform pg_advisory_xact_lock(hashtextextended('console-reply:'||actor::text,0));
    if (select count(*) from dm_private.messages where sender=actor and created_at>clock_timestamp()-interval '1 minute')>=30
    then raise exception 'Send rate limit'; end if;
    packet:=dm_private.decode_envelope(args->>'envelope');
    if substring(packet from 1 for 4) is distinct from convert_to('GG2.','UTF8') then raise exception 'Invalid reply'; end if;
    insert into dm_private.messages(id,conversation_id,sender,envelope,delivery_pending)
      values((args->>'id')::uuid,rid,actor,packet,false);
    update dm_private.conversations set status='accepted',updated_at=clock_timestamp() where id=rid;
    return 'true';
  elsif operation='fetch' then
    select coalesce(jsonb_agg(dm_private.message_json(q.msg) order by q.seq),'[]') into items from (
      select m as msg,m.seq from dm_private.messages m where m.conversation_id=rid and not m.delivery_pending
      and (args->>'before' is null or m.seq<(args->>'before')::bigint)
      and not exists(select from dm_private.hidden_messages h where h.message_id=m.id and h.user_id=actor)
      order by m.seq desc limit 40
    ) q;
  elsif operation is distinct from 'key' then raise exception 'Unknown operation';
  end if;
  -- Same per-conversation key as dm_private.account_keys. Never return this
  -- response directly to the browser.
  select decode(decrypted_secret,'hex') into strict root from vault.decrypted_secrets where name='dm_conversations_v2';
  if octet_length(root) is distinct from 32 then raise exception 'Service unavailable'; end if;
  return jsonb_build_object('items',items,'peer',peer,'key',encode(extensions.hmac(
    convert_to('goongram-dm-v2:'||rid::text,'UTF8'),root,'sha256'),'base64'));
end $$;

revoke all on function public.console_create_account(text),public.console_inbox(integer),
  public.console_thread(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.console_create_account(text),public.console_inbox(integer),
  public.console_thread(uuid,uuid,text,jsonb) to service_role;
notify pgrst,'reload schema';
