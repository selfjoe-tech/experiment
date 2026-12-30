-- Use a disposable database. Include posts older than the former candidate windows.
begin;
do $$
declare
  owner uuid:=public.console_create_account('feed_test');
  previous bigint[]:='{}';
  picked bigint[];
  first_ids bigint[]:='{}';
begin
  insert into public.media(owner_id,id,storage_path,media_type,audience,created_at,like_count,view_count)
  overriding system value
  select owner,n,'test/'||n,case when n=51 then 'image' else 'video' end,
    case when n=52 then 'gay' else 'straight' end, now()-n*interval '7 days',n*10,n*100 from generate_series(1,52) n;
  for page in 1..8 loop
    select array_agg((entry->>'id')::bigint) into picked
      from public.random_feed_v1('{straight}',false,false,previous,7) entry;
    assert not picked && previous;
    previous:=previous||picked;
  end loop;
  assert cardinality(previous)=51 and 51=any(previous) and not 52=any(previous);
  assert not exists(select from public.random_feed_v1('{straight}',false,false,previous,7));
  assert not exists(select from public.random_feed_v1('{straight}',true,false,'{}',7));
  for i in 1..20 loop
    select array_agg((entry->>'id')::bigint) into picked from public.random_feed_v1('{straight}',false,true,'{}',3) entry;
    assert cardinality(picked)=3 and not picked && array[51,52]::bigint[];
    first_ids:=array_append(first_ids,picked[1]);
  end loop;
  assert (select count(distinct x) from unnest(first_ids) x)>1;
end $$;
rollback;
