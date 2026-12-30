-- Keep the existing photo limit and require a positive byte count for all media.
alter table public.stories
  drop constraint if exists stories_size_bytes_check,
  add constraint stories_size_bytes_check
    check(size_bytes >= 1 and (kind = 'video' or size_bytes <= 20971520));
