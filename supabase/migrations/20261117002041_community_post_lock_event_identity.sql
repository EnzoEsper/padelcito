-- Editing keeps the event's identity: an author cannot change the event type or format of an
-- existing post (they create a new event instead). Enforced on the trusted-write path used by
-- update_community_post (bump and report updates never touch these columns). Moderator
-- updates are not affected.

create or replace function public.lock_community_post_identity()
returns trigger
language plpgsql
-- Definer rights: also fires on direct client updates, and the flag helper is not granted
-- to authenticated.
security definer
set search_path = public
as $$
begin
  if public.community_post_trusted_write()
     and (new.type, new.subtype, new.subtype_note)
         is distinct from (old.type, old.subtype, old.subtype_note) then
    raise exception 'The event type and format cannot be changed. Create a new event instead.';
  end if;
  return new;
end;
$$;

revoke all on function public.lock_community_post_identity() from public, anon, authenticated;

create trigger trg_lock_community_post_identity
  before update on public.community_posts
  for each row execute function public.lock_community_post_identity();
