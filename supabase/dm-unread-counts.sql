-- Return only unread metadata. Sequence numbers are global, so subtracting them overcounts.
create function dm_private.unread_counts_v1() returns jsonb
language sql stable security definer set search_path='' as $$
 with me as materialized (select dm_private.enabled_actor() as uid),
 unread as (
 select c.id,count(*) as n,max(m.seq) as latest,coalesce(p.muted,false) as muted
 from me join dm_private.conversations c on me.uid in (c.account_a,c.account_b)
 join dm_private.messages m on m.conversation_id=c.id and m.sender<>me.uid and m.unsent_at is null
 left join dm_private.read_positions r on r.user_id=me.uid and r.conversation_id=c.id
 left join dm_private.conversation_preferences p on p.user_id=me.uid and p.conversation_id=c.id
 where c.status in ('pending','accepted')
 and m.seq>greatest(coalesce(r.last_read_seq,0),coalesce(p.deleted_through,0))
 and not exists(select from dm_private.hidden_messages h where h.user_id=me.uid and h.message_id=m.id)
 and not exists(select from dm_private.blocks b where (b.blocker=me.uid and b.blocked=m.sender) or (b.blocker=m.sender and b.blocked=me.uid))
 group by c.id,p.muted
 )
 select jsonb_build_object('total',coalesce(sum(n),0),'alerts',coalesce(sum(n) filter(where not muted),0),
 'latest',coalesce(max(latest) filter(where not muted),0)::text,
 'rooms',coalesce(jsonb_object_agg(id,jsonb_build_object('count',n,'latest',latest::text)),'{}'::jsonb)) from unread
$$;
create function public.dm_unread_counts_v1(include_rooms boolean default false) returns jsonb
language sql stable security invoker set search_path='' as $$select dm_private.unread_counts_v1() - (case when include_rooms then array[]::text[] else array['rooms'] end)$$;
revoke all on function dm_private.unread_counts_v1(),public.dm_unread_counts_v1(boolean) from public,anon;
grant execute on function dm_private.unread_counts_v1(),public.dm_unread_counts_v1(boolean) to authenticated;