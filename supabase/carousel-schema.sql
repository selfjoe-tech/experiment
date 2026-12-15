-- Additive schema; no existing posts or policies are removed.
begin;
alter table public.media add column if not exists carousel_items jsonb;
create or replace function public.valid_carousel_items(items jsonb, owner uuid)
returns boolean language sql immutable security invoker set search_path = ''
as $$
  select case when jsonb_typeof(items) = 'array' then
    jsonb_array_length(items) between 2 and 10
    and (select count(distinct item->>'src') = count(*) and coalesce(bool_and(coalesce(
      case item->>'type'
        when 'image' then (item->>'src') ~ ('^https://media[.]goongram[.]com/images/' || owner::text || '/carousel-[0-9a-f-]+[.](jpg|png|gif|webp|avif)$')
        when 'video' then (item->>'src') ~ ('^https://media[.]goongram[.]com/videos/' || owner::text || '/carousel-[0-9a-f-]+[.](mp4|webm|mov)$')
        else false end, false)), false)
        from jsonb_array_elements(items) as item)
    else false end;
$$;
alter table public.media add constraint media_carousel_shape check (
 case when media_type = 'carousel' then
   coalesce(public.valid_carousel_items(carousel_items, owner_id),false)
   and coalesce(carousel_items->0->>'src' = storage_path,false)
   and duration_seconds is null
 else carousel_items is null end
) not valid;
alter table public.media validate constraint media_carousel_shape;
create unique index if not exists media_carousel_cover_unique
 on public.media(owner_id,storage_path) where media_type='carousel';
notify pgrst,'reload schema';
commit;
