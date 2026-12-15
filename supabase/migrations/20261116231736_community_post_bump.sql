-- Feed bump (specs/community-post-lifecycle):
--   * feed_ranked_at = coalesce(bumped_at, published_at), stored + indexed, used by the
--     "Recently posted" sort.
--   * bump_community_post(): author-only, 72 h cooldown (counted from publish too), max 3.
--   * nearby_community_posts gains p_sort ('distance' default | 'recent').

alter table public.community_posts
  add column feed_ranked_at timestamptz
    generated always as (coalesce(bumped_at, published_at)) stored;

comment on column public.community_posts.feed_ranked_at is
  'Recency key for the "Recently posted" feed: last bump, else first publish. Generated.';

create index idx_community_posts_feed_ranked_at
  on public.community_posts (feed_ranked_at desc)
  where status = 'approved';

-- ---------------------------------------------------------------------------
-- bump_community_post
-- ---------------------------------------------------------------------------

create or replace function public.bump_community_post(p_post_id uuid)
returns table (bumped_at timestamptz, bump_count smallint, next_bump_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  c_cooldown constant interval := interval '72 hours';
  c_max_bumps constant smallint := 3;
  v_uid uuid := auth.uid();
  v_now timestamptz := now();
  v_post public.community_posts%rowtype;
  v_last timestamptz;
  v_count smallint;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if public.is_banned() then
    raise exception 'Suspended accounts cannot bump community posts';
  end if;

  select * into v_post from public.community_posts f where f.id = p_post_id for update;
  if not found then
    raise exception 'Community post not found';
  end if;

  if v_post.author_id <> v_uid then
    raise exception 'Only the author can bump this community post';
  end if;

  if v_post.status <> 'approved' then
    raise exception 'Only published events can be bumped';
  end if;

  -- Trainings may have no start date; everything else must still be upcoming.
  if v_post.event_start is not null and v_post.event_start <= v_now then
    raise exception 'Only upcoming events can be bumped';
  end if;

  if v_post.registration_deadline is not null and v_post.registration_deadline < v_now then
    raise exception 'Registration is closed for this event';
  end if;

  if v_post.bump_count >= c_max_bumps then
    raise exception 'This event has used all of its % bumps', c_max_bumps;
  end if;

  v_last := coalesce(v_post.bumped_at, v_post.published_at);
  if v_last is not null and v_last > v_now - c_cooldown then
    raise exception 'This event can be bumped again in % hours',
      ceil(extract(epoch from (v_last + c_cooldown - v_now)) / 3600)::integer;
  end if;

  v_count := v_post.bump_count + 1;

  perform public.set_community_post_trusted_write(true);

  update public.community_posts f
  set bumped_at = v_now,
      bump_count = v_count
  where f.id = p_post_id;

  perform public.set_community_post_trusted_write(false);

  return query
  select
    v_now,
    v_count,
    case when v_count >= c_max_bumps then null::timestamptz else v_now + c_cooldown end;
end;
$$;

revoke all on function public.bump_community_post(uuid) from public, anon;
grant execute on function public.bump_community_post(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- nearby_community_posts: optional recency sort
-- ---------------------------------------------------------------------------

drop function if exists public.nearby_community_posts(
  double precision, double precision, integer, uuid, public.community_post_type
);

create or replace function public.nearby_community_posts(
  p_lat      double precision,
  p_lng      double precision,
  p_radius_m integer default 50000,
  p_sport_id uuid default null,
  p_type     public.community_post_type default null,
  p_sort     text default 'distance'
)
returns table (
  id             uuid,
  title          text,
  type           public.community_post_type,
  sport_id       uuid,
  author_id      uuid,
  venue_name     text,
  event_start    timestamptz,
  event_end      timestamptz,
  image_path     text,
  feed_ranked_at timestamptz,
  distance_m     double precision
)
language sql
stable
set search_path = public, extensions
as $$
  select
    f.id,
    f.title,
    f.type,
    f.sport_id,
    f.author_id,
    f.venue_name,
    f.event_start,
    f.event_end,
    f.image_path,
    f.feed_ranked_at,
    extensions.st_distance(
      f.location,
      extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography
    ) as distance_m
  from public.community_posts f
  where f.status = 'approved'
    and (p_sport_id is null or f.sport_id = p_sport_id)
    and (p_type is null or f.type = p_type)
    and (f.event_end is null or f.event_end >= now())
    and not public.users_are_blocked((select auth.uid()), f.author_id)
    and not public.is_banned_user(f.author_id)
    and extensions.st_dwithin(
      f.location,
      extensions.st_setsrid(extensions.st_makepoint(p_lng, p_lat), 4326)::extensions.geography,
      p_radius_m
    )
  order by
    case when p_sort = 'recent' then f.feed_ranked_at end desc nulls last,
    distance_m;
$$;

grant execute on function public.nearby_community_posts(
  double precision, double precision, integer, uuid, public.community_post_type, text
) to anon, authenticated;
