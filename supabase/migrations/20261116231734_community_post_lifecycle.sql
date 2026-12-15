-- Community post lifecycle (specs/community-post-lifecycle):
--   1. Lifecycle bookkeeping columns (edited_at, bumped_at, bump_count, review_reason,
--      resubmission rate-limit window).
--   2. Trusted-write flag: server functions that validate a change themselves mark their
--      UPDATE so protect_community_post_fields does not second-guess it.
--   3. protect_community_post_fields rewrite:
--        * moderator reject / unpublish requires a reason
--        * archived is terminal (admins excepted)
--        * authors edit content only through update_community_post(); direct author
--          UPDATEs may only archive, or set the cover on a pending post (create flow)
--        * lifecycle columns are writable only through the RPCs
--   4. Fix: apply_community_post_report ran as the reporter and was blocked by
--      protect_community_post_fields, so reports could not be filed.
--   5. Notification payloads carry previous_status / review_reason.
--   6. Divisions / contacts logic split into internal helpers; contacts editable on
--      approved posts as long as one confirmed number remains.
--   7. update_community_post(): atomic author edit that classifies safe vs critical changes.

-- ---------------------------------------------------------------------------
-- 1. Columns
-- ---------------------------------------------------------------------------

alter table public.community_posts
  add column edited_at timestamptz,
  add column bumped_at timestamptz,
  add column bump_count smallint not null default 0,
  add column review_reason text not null default 'new',
  add column review_requests_window_start timestamptz,
  add column review_requests_in_window smallint not null default 0;

alter table public.community_posts
  add constraint community_posts_bump_count_range check (bump_count between 0 and 3),
  add constraint community_posts_review_reason_check
    check (review_reason in ('new', 'resubmitted', 'edited', 'reported')),
  add constraint community_posts_review_requests_range
    check (review_requests_in_window between 0 and 3);

comment on column public.community_posts.edited_at is
  'Last author edit that kept the post published. Shown to players as "Edited".';
comment on column public.community_posts.bumped_at is
  'Last time the author bumped the post (bump_community_post). Feed recency key with published_at.';
comment on column public.community_posts.bump_count is
  'Bumps used (max 3). Never reset, including on takedown and re-approval.';
comment on column public.community_posts.review_reason is
  'Why the post is (or last was) in the review queue: new | resubmitted | edited | reported.';

-- Clients cannot seed lifecycle columns on insert.
create or replace function public.reset_community_post_lifecycle_on_insert()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.edited_at := null;
  new.bumped_at := null;
  new.bump_count := 0;
  new.review_reason := 'new';
  new.review_requests_window_start := null;
  new.review_requests_in_window := 0;
  return new;
end;
$$;

create trigger trg_reset_community_post_lifecycle_on_insert
  before insert on public.community_posts
  for each row execute function public.reset_community_post_lifecycle_on_insert();

-- ---------------------------------------------------------------------------
-- 2. Trusted-write flag
-- ---------------------------------------------------------------------------
-- Transaction-local GUC set by SECURITY DEFINER functions around their own UPDATE.
-- PostgREST runs each request in one transaction and does not expose set_config, so a
-- client cannot set it before a direct table UPDATE.

create or replace function public.community_post_trusted_write()
returns boolean
language sql
stable
set search_path = public
as $$
  select coalesce(current_setting('app.community_post_trusted_write', true), '') = 'on';
$$;

create or replace function public.set_community_post_trusted_write(p_on boolean)
returns void
language sql
set search_path = public
as $$
  select set_config('app.community_post_trusted_write', case when p_on then 'on' else 'off' end, true);
$$;

revoke all on function public.community_post_trusted_write() from public, anon, authenticated;
revoke all on function public.set_community_post_trusted_write(boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. protect_community_post_fields
-- ---------------------------------------------------------------------------

create or replace function public.protect_community_post_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  -- Columns that never count as a client change (maintained by triggers / generated).
  c_ignored constant text[] := array['updated_at', 'feed_ranked_at'];
  v_uid uuid := auth.uid();
  v_is_moderator boolean;
begin
  if public.community_post_trusted_write() then
    new.author_id := old.author_id;
    new.contact_phone := old.contact_phone;
    new.contact_verified_at := old.contact_verified_at;
    new.created_at := old.created_at;
    return new;
  end if;

  v_is_moderator := public.is_moderator();

  if not v_is_moderator and public.is_banned() then
    raise exception 'Suspended accounts cannot update community posts';
  end if;

  if v_is_moderator then
    if new.status is distinct from old.status then
      if old.status = 'archived' and not public.is_admin() then
        raise exception 'Archived community posts cannot be reopened';
      end if;

      if new.status = 'rejected' then
        new.rejection_reason := nullif(btrim(coalesce(new.rejection_reason, '')), '');
        if new.rejection_reason is null then
          raise exception 'A reason is required to reject or unpublish a community post';
        end if;
        if char_length(new.rejection_reason) > 500 then
          raise exception 'Rejection reason cannot exceed 500 characters';
        end if;
      end if;

      if new.status in ('approved', 'rejected') then
        new.reviewed_by := v_uid;
        new.reviewed_at := now();
        if new.status = 'approved' then
          new.published_at := coalesce(old.published_at, now());
          new.rejection_reason := null;
        end if;
      end if;
    end if;
  elsif old.author_id is distinct from v_uid then
    raise exception 'Only the author or a moderator can update this community post';
  elsif new.status is distinct from old.status then
    if new.status <> 'archived' or old.status = 'archived' then
      raise exception 'Edit the event to send it for review';
    end if;
    if (to_jsonb(new) - c_ignored - 'status') is distinct from (to_jsonb(old) - c_ignored - 'status') then
      raise exception 'Archiving cannot change other fields';
    end if;
  elsif old.status = 'pending_review' then
    -- Create flow attaches the cover after insert (useAttachPostImage).
    if (to_jsonb(new) - c_ignored - 'image_path') is distinct from (to_jsonb(old) - c_ignored - 'image_path') then
      raise exception 'Use update_community_post to edit a community post';
    end if;
    if new.image_path is not null and new.image_path !~ ('^' || old.author_id::text || '/') then
      raise exception 'Invalid cover image path for author';
    end if;
  else
    raise exception 'Use update_community_post to edit a community post';
  end if;

  new.author_id := old.author_id;
  new.contact_phone := old.contact_phone;
  new.contact_verified_at := old.contact_verified_at;
  new.report_count := old.report_count;
  new.created_at := old.created_at;

  new.edited_at := old.edited_at;
  new.bumped_at := old.bumped_at;
  new.bump_count := old.bump_count;
  new.review_reason := old.review_reason;
  new.review_requests_window_start := old.review_requests_window_start;
  new.review_requests_in_window := old.review_requests_in_window;

  if not v_is_moderator then
    new.reviewed_by := old.reviewed_by;
    new.reviewed_at := old.reviewed_at;
    new.published_at := old.published_at;
    new.rejection_reason := old.rejection_reason;
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Reports: trusted write + review_reason
-- ---------------------------------------------------------------------------

create or replace function public.apply_community_post_report()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_author_id uuid;
begin
  select f.author_id into v_author_id
  from public.community_posts f
  where f.id = new.community_post_id;

  if v_author_id = new.reporter_id then
    raise exception 'Authors cannot report their own community_posts';
  end if;

  perform public.set_community_post_trusted_write(true);

  update public.community_posts f
  set report_count = f.report_count + 1,
      status = case
        when f.status = 'approved' and f.report_count + 1 >= 3 then 'pending_review'::public.community_post_status
        else f.status
      end,
      review_reason = case
        when f.status = 'approved' and f.report_count + 1 >= 3 then 'reported'
        else f.review_reason
      end
  where f.id = new.community_post_id;

  perform public.set_community_post_trusted_write(false);

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Notification payloads
-- ---------------------------------------------------------------------------

create or replace function public.notify_community_post_status_change()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if old.status is not distinct from new.status then
    return new;
  end if;

  if not public.is_moderator() then
    return new;
  end if;

  if new.status = 'approved' then
    perform public.emit_community_post_notification(
      new.author_id,
      auth.uid(),
      'community_post_approved'::public.notification_type,
      new.id,
      jsonb_build_object('previous_status', old.status)
    );
  elsif new.status = 'rejected' then
    perform public.emit_community_post_notification(
      new.author_id,
      auth.uid(),
      'community_post_rejected'::public.notification_type,
      new.id,
      jsonb_build_object('previous_status', old.status)
    );
  end if;

  return new;
end;
$$;

create or replace function public.notify_moderators_community_post_submitted()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_author_name text;
  v_moderator_id uuid;
begin
  if new.status <> 'pending_review' then
    return new;
  end if;

  select coalesce(pp.display_name, 'Player') into v_author_name
  from public.public_profiles pp
  where pp.id = new.author_id;

  for v_moderator_id in
    select p.id
    from public.profiles p
    where p.role in ('moderator', 'admin')
      and p.id is distinct from new.author_id
  loop
    insert into public.notifications (
      recipient_id,
      actor_id,
      type,
      community_post_id,
      data
    )
    values (
      v_moderator_id,
      new.author_id,
      'community_post_submitted'::public.notification_type,
      new.id,
      jsonb_build_object(
        'post_title', new.title,
        'venue_name', new.venue_name,
        'actor_name', coalesce(v_author_name, 'Player'),
        'review_reason', new.review_reason
      )
    );
  end loop;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Divisions / contacts helpers
-- ---------------------------------------------------------------------------

-- Internal: validates and replaces divisions. No permission or status checks.
create or replace function public.apply_community_post_divisions(
  p_post_id uuid,
  p_divisions jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_type public.community_post_type;
  v_count integer;
  v_row jsonb;
  v_pos integer;
  v_gender public.community_post_division_gender;
  v_cat_min smallint;
  v_cat_max smallint;
  v_cat_sum smallint;
  v_age_min smallint;
  v_age_max smallint;
  v_label text;
begin
  select f.type into v_type from public.community_posts f where f.id = p_post_id;
  if not found then
    raise exception 'Community post not found';
  end if;

  if p_divisions is null then
    p_divisions := '[]'::jsonb;
  end if;

  if jsonb_typeof(p_divisions) <> 'array' then
    raise exception 'Divisions payload must be a JSON array';
  end if;

  v_count := jsonb_array_length(p_divisions);
  if v_count > 12 then
    raise exception 'At most 12 divisions allowed';
  end if;

  if v_type in ('tournament', 'league') and v_count < 1 then
    raise exception 'At least one category is required for this event type';
  end if;

  delete from public.community_post_divisions where post_id = p_post_id;

  for v_pos in 0..(v_count - 1) loop
    v_row := p_divisions -> v_pos;

    v_gender := (v_row ->> 'gender')::public.community_post_division_gender;
    if v_gender is null then
      raise exception 'Division gender is required';
    end if;

    v_cat_min := nullif(v_row ->> 'category_min', '')::smallint;
    v_cat_max := nullif(v_row ->> 'category_max', '')::smallint;
    v_cat_sum := nullif(v_row ->> 'category_sum', '')::smallint;
    v_age_min := nullif(v_row ->> 'age_min', '')::smallint;
    v_age_max := nullif(v_row ->> 'age_max', '')::smallint;
    v_label := nullif(btrim(v_row ->> 'label'), '');

    if v_cat_sum is not null then
      v_cat_min := null;
      v_cat_max := null;
    end if;

    if v_cat_sum is not null and v_cat_sum not between 2 and 18 then
      raise exception 'Category sum must be between 2 and 18';
    end if;

    if (v_cat_min is not null and v_cat_min not between 1 and 9)
       or (v_cat_max is not null and v_cat_max not between 1 and 9) then
      raise exception 'Categories must be between 1 and 9';
    end if;

    if v_cat_min is not null and v_cat_max is not null and v_cat_max > v_cat_min then
      raise exception 'Invalid category range';
    end if;

    if (v_age_min is not null and v_age_min not between 1 and 99)
       or (v_age_max is not null and v_age_max not between 1 and 99) then
      raise exception 'Ages must be between 1 and 99';
    end if;

    if v_age_min is not null and v_age_max is not null and v_age_min > v_age_max then
      raise exception 'Invalid age range';
    end if;

    if v_label is not null and char_length(v_label) > 40 then
      raise exception 'Category label cannot exceed 40 characters';
    end if;

    -- Overlapping bands are allowed (the client warns); identical rows are not.
    if exists (
      select 1
      from public.community_post_divisions d
      where d.post_id = p_post_id
        and d.gender = v_gender
        and d.category_min is not distinct from v_cat_min
        and d.category_max is not distinct from v_cat_max
        and d.category_sum is not distinct from v_cat_sum
        and d.age_min is not distinct from v_age_min
        and d.age_max is not distinct from v_age_max
        and lower(d.label) is not distinct from lower(v_label)
    ) then
      raise exception 'Duplicate category: each category on a post must be different';
    end if;

    insert into public.community_post_divisions (
      post_id, position, gender, category_min, category_max, category_sum, age_min, age_max, label
    ) values (
      p_post_id, v_pos, v_gender, v_cat_min, v_cat_max, v_cat_sum, v_age_min, v_age_max, v_label
    );
  end loop;
end;
$$;

revoke all on function public.apply_community_post_divisions(uuid, jsonb) from public, anon, authenticated;

create or replace function public.set_community_post_divisions(
  p_post_id uuid,
  p_divisions jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_post public.community_posts%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select * into v_post from public.community_posts where id = p_post_id;
  if not found then
    raise exception 'Community post not found';
  end if;

  if v_post.author_id <> auth.uid() and not public.is_moderator() then
    raise exception 'Only the author or a moderator can update divisions';
  end if;

  -- Approved posts change divisions through update_community_post (triggers re-review).
  if not public.is_moderator()
     and v_post.status not in ('pending_review', 'rejected') then
    raise exception 'Divisions can only be edited while post is pending or rejected';
  end if;

  perform public.apply_community_post_divisions(p_post_id, p_divisions);
end;
$$;

-- Internal: validates and replaces organizer contacts for p_author_id's post.
create or replace function public.apply_community_post_contacts(
  p_post_id uuid,
  p_contacts jsonb,
  p_author_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.profiles%rowtype;
  v_count integer;
  v_row jsonb;
  v_pos integer;
  v_phone text;
  v_label text;
  v_previous jsonb;
  v_is_author_phone boolean;
  v_confirmed_at timestamptz;
  v_confirmed_by uuid;
begin
  select * into v_profile from public.profiles where id = p_author_id;
  if not found then
    raise exception 'Profile not found';
  end if;

  if p_contacts is null then
    raise exception 'At least one organizer contact is required';
  end if;

  if jsonb_typeof(p_contacts) <> 'array' then
    raise exception 'Contacts payload must be a JSON array';
  end if;

  v_count := jsonb_array_length(p_contacts);
  if v_count < 1 or v_count > 3 then
    raise exception 'Between 1 and 3 organizer contacts are required';
  end if;

  for v_pos in 0 .. (v_count - 1) loop
    v_row := p_contacts -> v_pos;
    v_phone := v_row ->> 'phone';
    if v_phone is null or v_phone !~ '^\+[1-9][0-9]{6,14}$' then
      raise exception 'Invalid phone at position %', v_pos;
    end if;
    v_label := nullif(trim(v_row ->> 'label'), '');
    if v_label is not null and char_length(v_label) > 40 then
      raise exception 'Label too long at position %', v_pos;
    end if;
  end loop;

  -- Moderator confirmations survive an author edit when the phone is unchanged.
  select coalesce(
    jsonb_object_agg(
      c.phone,
      jsonb_build_object('confirmed_at', c.confirmed_at, 'confirmed_by', c.confirmed_by)
    ),
    '{}'::jsonb
  )
  into v_previous
  from public.community_post_contacts c
  where c.post_id = p_post_id;

  delete from public.community_post_contacts where post_id = p_post_id;

  for v_pos in 0 .. (v_count - 1) loop
    v_row := p_contacts -> v_pos;
    v_phone := v_row ->> 'phone';
    v_label := nullif(trim(v_row ->> 'label'), '');

    v_is_author_phone :=
      v_profile.whatsapp_phone is not null and v_phone = v_profile.whatsapp_phone;

    v_confirmed_at := (v_previous -> v_phone ->> 'confirmed_at')::timestamptz;
    v_confirmed_by := (v_previous -> v_phone ->> 'confirmed_by')::uuid;

    -- The author's number was already proven by WhatsApp OTP on the profile.
    if v_confirmed_at is null
       and v_is_author_phone
       and v_profile.whatsapp_verified_at is not null then
      v_confirmed_at := now();
      v_confirmed_by := null;
    end if;

    insert into public.community_post_contacts (
      post_id, position, phone, label, is_author_phone, confirmed_at, confirmed_by
    ) values (
      p_post_id, v_pos, v_phone, v_label, v_is_author_phone, v_confirmed_at, v_confirmed_by
    );
  end loop;
end;
$$;

revoke all on function public.apply_community_post_contacts(uuid, jsonb, uuid) from public, anon, authenticated;

create or replace function public.community_post_has_confirmed_contact(p_post_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.community_post_contacts c
    where c.post_id = p_post_id
      and c.confirmed_at is not null
  );
$$;

revoke all on function public.community_post_has_confirmed_contact(uuid) from public, anon, authenticated;

create or replace function public.set_community_post_contacts(
  p_post_id uuid,
  p_contacts jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_post public.community_posts%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  select * into v_post from public.community_posts where id = p_post_id;
  if not found then
    raise exception 'Community post not found';
  end if;

  if v_post.author_id <> auth.uid() then
    raise exception 'Only the author can update organizer contacts';
  end if;

  if v_post.status = 'archived' then
    raise exception 'Organizer contacts cannot be edited on an archived post';
  end if;

  perform public.apply_community_post_contacts(p_post_id, p_contacts, auth.uid());

  if v_post.status = 'approved' and not public.community_post_has_confirmed_contact(p_post_id) then
    raise exception 'A published event must keep at least one confirmed organizer number';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. update_community_post
-- ---------------------------------------------------------------------------

create or replace function public.community_post_divisions_snapshot(p_post_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_array(
        d.gender, d.category_min, d.category_max, d.category_sum,
        d.age_min, d.age_max, lower(d.label)
      )
      order by d.position
    ),
    '[]'::jsonb
  )
  from public.community_post_divisions d
  where d.post_id = p_post_id;
$$;

create or replace function public.community_post_contacts_snapshot(p_post_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    jsonb_agg(jsonb_build_array(c.phone, c.label) order by c.position),
    '[]'::jsonb
  )
  from public.community_post_contacts c
  where c.post_id = p_post_id;
$$;

revoke all on function public.community_post_divisions_snapshot(uuid) from public, anon, authenticated;
revoke all on function public.community_post_contacts_snapshot(uuid) from public, anon, authenticated;

create or replace function public.update_community_post(
  p_post_id uuid,
  p_patch jsonb,
  p_divisions jsonb default null,
  p_contacts jsonb default null,
  p_expected_updated_at timestamptz default null
)
returns table (status public.community_post_status, requires_review boolean)
language plpgsql
security definer
set search_path = public, extensions
as $$
#variable_conflict use_column
declare
  c_allowed constant text[] := array[
    'type', 'subtype', 'subtype_note', 'title', 'description', 'image_path',
    'venue_name', 'formatted_address', 'location', 'event_start', 'event_end',
    'event_start_has_time', 'registration_deadline', 'entry_fee', 'fee_unit',
    'scoring_format', 'golden_point', 'guaranteed_matches', 'rules_note',
    'rules_image_paths', 'tags'
  ];
  -- Changing any of these on a published post sends it back to review.
  c_critical constant text[] := array[
    'type', 'subtype', 'subtype_note', 'title', 'image_path', 'venue_name',
    'formatted_address', 'location', 'event_start', 'event_end', 'event_start_has_time',
    'entry_fee', 'fee_unit', 'scoring_format', 'rules_image_paths'
  ];
  c_max_review_requests constant smallint := 3;
  v_uid uuid := auth.uid();
  v_old public.community_posts%rowtype;
  v_new public.community_posts%rowtype;
  v_old_json jsonb;
  v_new_json jsonb;
  v_key text;
  v_path text;
  v_changed boolean := false;
  v_critical boolean := false;
  v_before jsonb;
  v_after jsonb;
  v_next public.community_post_status;
  v_enters_review boolean;
  v_window_start timestamptz;
  v_window_count smallint;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if public.is_banned() then
    raise exception 'Suspended accounts cannot update community posts';
  end if;

  select * into v_old from public.community_posts f where f.id = p_post_id for update;
  if not found then
    raise exception 'Community post not found';
  end if;

  if v_old.author_id <> v_uid then
    raise exception 'Only the author can edit this community post';
  end if;

  if v_old.status = 'archived' then
    raise exception 'Archived community posts cannot be edited';
  end if;

  if v_old.event_start is not null and v_old.event_start <= now() then
    raise exception 'This event has already started and can no longer be edited';
  end if;

  if p_expected_updated_at is not null and v_old.updated_at is distinct from p_expected_updated_at then
    raise exception 'This event changed since you opened it. Reload it and try again.'
      using errcode = 'PT409';
  end if;

  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'Patch must be a JSON object';
  end if;

  select k into v_key
  from jsonb_object_keys(p_patch) k
  where k <> all (c_allowed)
  limit 1;

  if v_key is not null then
    raise exception 'Field % cannot be edited', v_key;
  end if;

  v_new := jsonb_populate_record(v_old, p_patch);
  v_old_json := to_jsonb(v_old);
  v_new_json := to_jsonb(v_new);

  foreach v_key in array c_allowed loop
    if (v_new_json -> v_key) is distinct from (v_old_json -> v_key) then
      v_changed := true;
      if v_key = any (c_critical) then
        v_critical := true;
      end if;
    end if;
  end loop;

  if v_new.image_path is distinct from v_old.image_path
     and v_new.image_path is not null
     and v_new.image_path !~ ('^' || v_uid::text || '/') then
    raise exception 'Invalid cover image path for author';
  end if;

  if v_new.rules_image_paths is distinct from v_old.rules_image_paths then
    if cardinality(v_new.rules_image_paths) > 3 then
      raise exception 'At most 3 rules images allowed';
    end if;
    foreach v_path in array coalesce(v_new.rules_image_paths, '{}'::text[]) loop
      if v_path is null or v_path !~ ('^' || v_uid::text || '/') then
        raise exception 'Invalid rules image path for author';
      end if;
    end loop;
  end if;

  perform public.set_community_post_trusted_write(true);

  if v_changed then
    update public.community_posts f
    set type = v_new.type,
        subtype = v_new.subtype,
        subtype_note = v_new.subtype_note,
        title = btrim(v_new.title),
        description = nullif(btrim(coalesce(v_new.description, '')), ''),
        image_path = v_new.image_path,
        venue_name = nullif(btrim(coalesce(v_new.venue_name, '')), ''),
        formatted_address = nullif(btrim(coalesce(v_new.formatted_address, '')), ''),
        location = v_new.location,
        event_start = v_new.event_start,
        event_end = v_new.event_end,
        event_start_has_time = v_new.event_start_has_time,
        registration_deadline = v_new.registration_deadline,
        entry_fee = v_new.entry_fee,
        fee_unit = v_new.fee_unit,
        scoring_format = v_new.scoring_format,
        golden_point = v_new.golden_point,
        guaranteed_matches = v_new.guaranteed_matches,
        rules_note = nullif(btrim(coalesce(v_new.rules_note, '')), ''),
        rules_image_paths = coalesce(v_new.rules_image_paths, '{}'::text[]),
        tags = coalesce(v_new.tags, '{}'::public.community_post_tag[])
    where f.id = p_post_id;
  end if;

  if p_divisions is not null then
    v_before := public.community_post_divisions_snapshot(p_post_id);
    perform public.apply_community_post_divisions(p_post_id, p_divisions);
    v_after := public.community_post_divisions_snapshot(p_post_id);
    if v_after is distinct from v_before then
      v_changed := true;
      v_critical := true;
    end if;
  elsif v_new.type in ('tournament', 'league')
        and not exists (select 1 from public.community_post_divisions d where d.post_id = p_post_id) then
    raise exception 'At least one category is required for this event type';
  end if;

  if p_contacts is not null then
    v_before := public.community_post_contacts_snapshot(p_post_id);
    perform public.apply_community_post_contacts(p_post_id, p_contacts, v_uid);
    v_after := public.community_post_contacts_snapshot(p_post_id);
    if v_after is distinct from v_before then
      v_changed := true;
    end if;
  end if;

  if v_old.status = 'rejected' then
    v_next := 'pending_review';
  elsif v_old.status = 'approved' and v_critical then
    v_next := 'pending_review';
  else
    v_next := v_old.status;
  end if;

  v_enters_review := v_next = 'pending_review' and v_old.status <> 'pending_review';

  if v_next = 'approved' and not public.community_post_has_confirmed_contact(p_post_id) then
    raise exception 'A published event must keep at least one confirmed organizer number';
  end if;

  v_window_start := v_old.review_requests_window_start;
  v_window_count := v_old.review_requests_in_window;

  if v_enters_review then
    if v_window_start is null or v_window_start <= now() - interval '24 hours' then
      v_window_start := now();
      v_window_count := 1;
    elsif v_window_count >= c_max_review_requests then
      raise exception 'You can send this event for review at most % times per 24 hours', c_max_review_requests;
    else
      v_window_count := v_window_count + 1;
    end if;
  end if;

  update public.community_posts f
  set status = v_next,
      review_reason = case
        when v_enters_review and v_old.status = 'rejected' then 'resubmitted'
        when v_enters_review then 'edited'
        else f.review_reason
      end,
      rejection_reason = case when v_enters_review then null else f.rejection_reason end,
      reviewed_by = case when v_enters_review then null else f.reviewed_by end,
      reviewed_at = case when v_enters_review then null else f.reviewed_at end,
      edited_at = case when v_changed and v_next = 'approved' then now() else f.edited_at end,
      review_requests_window_start = v_window_start,
      review_requests_in_window = v_window_count
  where f.id = p_post_id
    and (v_enters_review or (v_changed and v_next = 'approved'));

  perform public.set_community_post_trusted_write(false);

  return query select v_next, v_enters_review;
end;
$$;

revoke all on function public.update_community_post(uuid, jsonb, jsonb, jsonb, timestamptz) from public, anon;
grant execute on function public.update_community_post(uuid, jsonb, jsonb, jsonb, timestamptz) to authenticated;
