-- Apply to the existing project before deploying the carousel feature.
-- Additive only: existing image/video rows and RLS policies are unchanged.
begin;
alter table public.media add column if not exists carousel_items jsonb;
alter table public.media add constraint media_carousel_shape check (
 case when media_type = 'carousel' then
   case when jsonb_typeof(carousel_items) = 'array' then
     jsonb_array_length(carousel_items) between 2 and 10
     and carousel_items->0->>'src' = storage_path
     and duration_seconds is null
   else false end
 else carousel_items is null end
) not valid;
alter table public.media validate constraint media_carousel_shape;
create unique index if not exists media_carousel_cover_unique
 on public.media(owner_id,storage_path) where media_type='carousel';
notify pgrst,'reload schema';
commit;
