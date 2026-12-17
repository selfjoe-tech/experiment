-- Public beta enrollment. Apply only after the beta warning has been deployed.
begin;
create or replace function dm_private.enroll_profile_for_messaging()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into dm_private.enabled_accounts(user_id)
 select u.id from auth.users u where u.id=new.id and not coalesce(u.is_anonymous,false)
 on conflict(user_id) do nothing;
 return new;
end;
$$;
revoke all on function dm_private.enroll_profile_for_messaging() from public,anon,authenticated,service_role;
drop trigger if exists enroll_profile_for_messaging on public.profiles;
create trigger enroll_profile_for_messaging after insert on public.profiles
for each row execute function dm_private.enroll_profile_for_messaging();
insert into dm_private.enabled_accounts(user_id)
select p.id from public.profiles p join auth.users u on u.id=p.id
where not coalesce(u.is_anonymous,false)
on conflict(user_id) do nothing;
notify pgrst,'reload schema';
commit;
