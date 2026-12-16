-- Community event refinement:
--   1. Optional event start time (date-only events).
--   2. Author's OTP-verified number is confirmed automatically on organizer contacts.
--   3. Moderators can confirm / remove organizer contacts after approval, never leaving an
--      approved post without a confirmed contact.
--   4. Division RPC rejects exact duplicate categories and reports bounds errors clearly.

-- ---------------------------------------------------------------------------
-- 1. Optional event start time
-- ---------------------------------------------------------------------------

alter table public.community_posts
  add column event_start_has_time boolean not null default true;

comment on column public.community_posts.event_start_has_time is
  'False when the organizer only set a date; event_start then holds the local start of that day and clients must not render a time.';

alter table public.community_posts
  drop constraint community_posts_registration_deadline_before_start;

-- Date-only events accept a deadline at any moment of the event day.
alter table public.community_posts
  add constraint community_posts_registration_deadline_before_start
    check (
      registration_deadline is null
      or event_start is null
      or registration_deadline <= event_start
      or (
        not event_start_has_time
        and registration_deadline < event_start + interval '24 hours'
      )
    );

-- ---------------------------------------------------------------------------
-- 2. set_community_post_contacts: auto-confirm the author's verified number
-- ---------------------------------------------------------------------------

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

  if v_post.status not in ('pending_review', 'rejected') then
    raise exception 'Organizer contacts can only be edited while post is pending or rejected';
  end if;

  select * into v_profile from public.profiles where id = auth.uid();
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

    -- The author's number was already proven by WhatsApp OTP on the profile, so it needs
    -- no moderator check. confirmed_by stays null to mark it as self-verified.
    if v_confirmed_at is null
       and v_is_author_phone
       and v_profile.whatsapp_verified_at is not null then
      v_confirmed_at := now();
      v_confirmed_by := null;
    end if;

    insert into public.community_post_contacts (
      post_id,
      position,
      phone,
      label,
      is_author_phone,
      confirmed_at,
      confirmed_by
    ) values (
      p_post_id,
      v_pos,
      v_phone,
      v_label,
      v_is_author_phone,
      v_confirmed_at,
      v_confirmed_by
    );
  end loop;
end;
$$;

-- Backfill: author numbers on existing posts whose profile number is OTP-verified.
update public.community_post_contacts c
set confirmed_at = now()
from public.community_posts f
join public.profiles p on p.id = f.author_id
where c.post_id = f.id
  and c.is_author_phone
  and c.confirmed_at is null
  and p.whatsapp_verified_at is not null
  and p.whatsapp_phone = c.phone;

-- ---------------------------------------------------------------------------
-- 3. Moderator contact management on any post status
-- ---------------------------------------------------------------------------

create or replace function public.set_community_post_contact_confirmed(
  p_contact_id uuid,
  p_confirmed boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_contact public.community_post_contacts%rowtype;
  v_status public.community_post_status;
  v_other_confirmed integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_moderator() then
    raise exception 'Moderator access required';
  end if;

  select * into v_contact
  from public.community_post_contacts
  where id = p_contact_id;

  if not found then
    raise exception 'Contact not found';
  end if;

  if p_confirmed then
    update public.community_post_contacts
    set confirmed_at = now(),
        confirmed_by = auth.uid()
    where id = p_contact_id;
    return;
  end if;

  select f.status into v_status
  from public.community_posts f
  where f.id = v_contact.post_id;

  if v_status = 'approved' then
    select count(*)::integer into v_other_confirmed
    from public.community_post_contacts c
    where c.post_id = v_contact.post_id
      and c.id <> p_contact_id
      and c.confirmed_at is not null;

    if v_other_confirmed < 1 then
      raise exception 'A published post must keep at least one confirmed organizer contact';
    end if;
  end if;

  update public.community_post_contacts
  set confirmed_at = null,
      confirmed_by = null
  where id = p_contact_id;
end;
$$;

create or replace function public.remove_community_post_contact(p_contact_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_contact public.community_post_contacts%rowtype;
  v_status public.community_post_status;
  v_total integer;
  v_other_confirmed integer;
  v_shift record;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if not public.is_moderator() then
    raise exception 'Moderator access required';
  end if;

  select * into v_contact
  from public.community_post_contacts
  where id = p_contact_id;

  if not found then
    raise exception 'Contact not found';
  end if;

  select count(*)::integer into v_total
  from public.community_post_contacts c
  where c.post_id = v_contact.post_id;

  if v_total <= 1 then
    raise exception 'A post must keep at least one organizer contact';
  end if;

  select f.status into v_status
  from public.community_posts f
  where f.id = v_contact.post_id;

  if v_status = 'approved' then
    select count(*)::integer into v_other_confirmed
    from public.community_post_contacts c
    where c.post_id = v_contact.post_id
      and c.id <> p_contact_id
      and c.confirmed_at is not null;

    if v_other_confirmed < 1 then
      raise exception 'A published post must keep at least one confirmed organizer contact';
    end if;
  end if;

  delete from public.community_post_contacts where id = p_contact_id;

  -- Close the gap one row at a time, lowest first, so unique (post_id, position) holds.
  for v_shift in
    select c.id
    from public.community_post_contacts c
    where c.post_id = v_contact.post_id
      and c.position > v_contact.position
    order by c.position
  loop
    update public.community_post_contacts
    set position = position - 1
    where id = v_shift.id;
  end loop;
end;
$$;

revoke all on function public.remove_community_post_contact(uuid) from public, anon;
grant execute on function public.remove_community_post_contact(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. set_community_post_divisions: reject duplicates, clear bounds errors
-- ---------------------------------------------------------------------------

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

  if not public.is_moderator()
     and v_post.status not in ('pending_review', 'rejected') then
    raise exception 'Divisions can only be edited while post is pending or rejected';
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

  if v_post.type in ('tournament', 'league') and v_count < 1 then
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
      post_id,
      position,
      gender,
      category_min,
      category_max,
      category_sum,
      age_min,
      age_max,
      label
    ) values (
      p_post_id,
      v_pos,
      v_gender,
      v_cat_min,
      v_cat_max,
      v_cat_sum,
      v_age_min,
      v_age_max,
      v_label
    );
  end loop;
end;
$$;
