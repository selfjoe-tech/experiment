-- Publish each batch in selection order, once, including on a lost HTTP response.
create function public.console_stories(batch jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare account uuid; total int; saved int; stamp timestamptz:=clock_timestamp();
begin
  total:=jsonb_array_length(batch);
  if total is null or total not between 1 and 20 then raise exception 'Invalid batch'; end if;
  for account in select distinct (item->>'owner_id')::uuid from jsonb_array_elements(batch) item order by 1 loop
    perform from public.console_publishers where owner_id=account and enabled for update;
    if not found then raise exception 'Publisher unavailable'; end if;
    if (select count(*) from public.stories where owner_id=account and expires_at>now()) +
      (select count(*) from jsonb_array_elements(batch) item where (item->>'owner_id')::uuid=account
       and not exists(select from public.stories s where s.id=(item->>'id')::uuid))>20
    then raise exception 'Story limit' using errcode='P0020'; end if;
  end loop;
  insert into public.stories(id,owner_id,kind,body,background,object_key,content_type,size_bytes,published,created_at,expires_at)
  select (item->>'id')::uuid,(item->>'owner_id')::uuid,item->>'kind',item->>'body',
    coalesce(item->>'background','#202124'),item->>'object_key',item->>'content_type',(item->>'size_bytes')::bigint,
    true,stamp+ord*interval '1 microsecond',stamp+interval '24 hours'
    from jsonb_array_elements(batch) with ordinality as entries(item,ord)
    on conflict(id) do nothing;
  select count(*) into saved from jsonb_array_elements(batch) item join public.stories s
    on s.id=(item->>'id')::uuid and s.owner_id=(item->>'owner_id')::uuid and s.published
      and s.object_key is not distinct from (item->>'object_key');
  if saved<>total then raise exception 'Batch mismatch'; end if;
  return total;
end $$;
revoke all on function public.console_stories(jsonb) from public,anon,authenticated;
grant execute on function public.console_stories(jsonb) to service_role;
notify pgrst,'reload schema';
