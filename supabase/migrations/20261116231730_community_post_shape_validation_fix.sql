-- Fix: validate_community_post_shape ran on every UPDATE and checked rules_image_paths
-- against auth.uid(). A moderator approving / rejecting a post with a rules flyer failed
-- with "Invalid rules image path for author" because the paths belong to the author.
--
-- Now:
--   * On UPDATE, shape rules only run when a column they read actually changed, so status
--     changes (moderation, archive, bump) never trip over legacy rows.
--   * Rules image paths are checked against the post author, and only when they change.

create or replace function public.validate_community_post_shape()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_owner uuid;
  v_path text;
  v_prefix text;
begin
  if tg_op = 'UPDATE'
     and (
       new.type, new.subtype, new.subtype_note, new.event_start, new.scoring_format,
       new.golden_point, new.guaranteed_matches, new.rules_note, new.rules_image_paths
     ) is not distinct from (
       old.type, old.subtype, old.subtype_note, old.event_start, old.scoring_format,
       old.golden_point, old.guaranteed_matches, old.rules_note, old.rules_image_paths
     ) then
    return new;
  end if;

  if new.subtype is null then
    raise exception 'Event format (subtype) is required';
  end if;

  if not public.community_post_subtype_allowed(new.type, new.subtype) then
    raise exception 'Invalid subtype % for post type %', new.subtype, new.type;
  end if;

  if new.subtype = 'other' then
    if new.subtype_note is null or btrim(new.subtype_note) = '' then
      raise exception 'Describe the format when using Other';
    end if;
  elsif new.subtype_note is not null and btrim(new.subtype_note) <> '' then
    raise exception 'Format note is only allowed when subtype is other';
  end if;

  if new.type <> 'training' and new.event_start is null then
    raise exception 'Event start is required for this post type';
  end if;

  if new.type in ('training', 'special_event') then
    if new.scoring_format is not null
       or new.golden_point is not null
       or new.guaranteed_matches is not null then
      raise exception 'Scoring fields are not allowed for this post type';
    end if;
  end if;

  if new.scoring_format = 'other'
     and (new.rules_note is null or btrim(new.rules_note) = '') then
    raise exception 'Rules note is required when scoring format is other';
  end if;

  -- On INSERT, trg_enforce_community_post_limits (runs first, alphabetical) has already
  -- forced author_id to auth.uid().
  v_owner := coalesce(new.author_id, auth.uid());
  if v_owner is not null
     and cardinality(new.rules_image_paths) > 0
     and (tg_op = 'INSERT' or new.rules_image_paths is distinct from old.rules_image_paths) then
    v_prefix := v_owner::text || '/';
    foreach v_path in array new.rules_image_paths loop
      if v_path is null or v_path !~ ('^' || v_prefix) then
        raise exception 'Invalid rules image path for author';
      end if;
    end loop;
  end if;

  return new;
end;
$$;
