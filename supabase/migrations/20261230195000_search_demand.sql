-- Store daily totals by public tag ID only. Zero represents an unknown topic.
create table public.gg_search_demand (
  day date not null default (now() at time zone 'utc')::date,
  first_id bigint not null check (first_id >= 0),
  second_id bigint not null check (second_id = 0 or second_id > first_id),
  searches integer not null default 1 check (searches > 0),
  misses integer not null check (misses between 0 and searches),
  primary key (day,first_id,second_id)
);
alter table public.gg_search_demand enable row level security;
revoke all on public.gg_search_demand from public,anon,authenticated;
grant select,insert,update,delete on public.gg_search_demand to service_role;

create function public.gg_count_search(p_first bigint, p_second bigint, p_missing boolean)
returns void language plpgsql security invoker set search_path='' as $$
declare today date := (now() at time zone 'utc')::date;
begin
  if (p_first=0 and p_second<>0) or
     (p_first<>0 and not exists(select from public.public_seo_tags where id=p_first)) or
     (p_second<>0 and not exists(select from public.public_seo_tags where id=p_second)) then
    return;
  end if;
  delete from public.gg_search_demand where day < today-29;
  insert into public.gg_search_demand as d(day,first_id,second_id,misses)
    values(today,p_first,p_second,p_missing::int)
  on conflict(day,first_id,second_id) do update
    set searches=d.searches+1, misses=d.misses+excluded.misses;
end;
$$;
create function public.gg_search_totals()
returns table(first_id bigint,second_id bigint,searches bigint,misses bigint)
language sql stable security invoker set search_path='' as $$
  select first_id, second_id, sum(searches), sum(misses)
  from public.gg_search_demand
  where day >= (now() at time zone 'utc')::date-29
  group by first_id,second_id order by sum(misses) desc,sum(searches) desc,first_id,second_id limit 500;
$$;
revoke all on function public.gg_count_search(bigint,bigint,boolean),public.gg_search_totals() from public,anon,authenticated;
grant execute on function public.gg_count_search(bigint,bigint,boolean),public.gg_search_totals() to service_role;
notify pgrst,'reload schema';
