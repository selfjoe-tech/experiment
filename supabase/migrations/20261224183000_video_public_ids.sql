-- Numeric media keys keep all existing references. The stored public ID is
-- generated for every video, including future uploads and subsequent edits.
set local lock_timeout='4s';
create function public.gg_video_public_id(description text,tags text[],media_id bigint)
returns text language sql immutable parallel safe set search_path='' as $$
 with parts as (
  select trim(both '-' from left(regexp_replace(lower(regexp_replace(coalesce(description,''),'(https?://|www\.)[^[:space:]]+','','gi') collate "C"),'[^a-z0-9]+','-','g'),56)) as caption,
         trim(both '-' from left(regexp_replace(lower(regexp_replace(array_to_string(coalesce(tags,'{}'::text[]),' '),'(https?://|www\.)[^[:space:]]+','','gi') collate "C"),'[^a-z0-9]+','-','g'),72)) as topics
 )
 select coalesce(nullif(trim(both '-' from caption||'-'||topics),''),'video')||'-'||media_id::text from parts
$$;
alter table public.media add column public_video_id text generated always as (
 case when media_type='video' then public.gg_video_public_id(description,tags,id) end
) stored;
create unique index media_public_video_id_key on public.media(public_video_id) where public_video_id is not null;

-- Keep the live view's eligibility predicate and existing column order.
do $$
declare definition text;
begin
 select rtrim(pg_get_viewdef('public.public_seo_media'::regclass), E'; \n') into definition;
 if definition not like '%p.verified%' or definition not like '%m.id%' then
  raise exception 'Unexpected public media view';
 end if;
 execute 'create or replace view public.public_seo_media with (security_invoker=true) as '||
  replace(definition,'p.verified','p.verified, m.public_video_id');
end $$;
notify pgrst, 'reload schema';
