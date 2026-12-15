-- Verification for specs/community-post-lifecycle (database rules).
--
-- Run against the LOCAL database (everything is rolled back):
--   docker exec -i supabase_db_padelcito psql -U postgres -v ON_ERROR_STOP=1 -q \
--     < specs/community-post-lifecycle/verify.sql
--
-- Needs one moderator, one non-banned member with a verified WhatsApp number (the author)
-- and one other user. Any failed check aborts with "FAIL ...".

\o /dev/null
begin;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create function pg_temp.act(p_user uuid) returns void language sql as $$
  select set_config(
    'request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text,
    true
  );
$$;

create function pg_temp.expect_error(p_sql text, p_like text) returns void language plpgsql as $$
begin
  execute p_sql;
  raise exception 'FAIL (expected error like "%"): %', p_like, p_sql;
exception when others then
  if sqlerrm like 'FAIL%' then
    raise;
  end if;
  if sqlerrm not like p_like then
    raise exception 'FAIL (got "%", expected "%"): %', sqlerrm, p_like, p_sql;
  end if;
  raise notice 'ok  rejected: %', sqlerrm;
end;
$$;

create function pg_temp.check(p_ok boolean, p_label text) returns void language plpgsql as $$
begin
  if p_ok is distinct from true then
    raise exception 'FAIL: %', p_label;
  end if;
  raise notice 'ok  %', p_label;
end;
$$;

-- ---------------------------------------------------------------------------
-- Fixtures (triggers bypassed for setup only)
-- ---------------------------------------------------------------------------

create temp table fx as
select
  (select id from public.profiles where role in ('moderator', 'admin') and banned_at is null limit 1) as moderator,
  a.id as author,
  a.whatsapp_phone as author_phone,
  (select id from public.profiles p where p.id <> a.id and p.role = 'member' and p.banned_at is null limit 1) as other,
  (select id from public.sports where slug = 'padel') as sport,
  gen_random_uuid() as p1,
  gen_random_uuid() as p2
from public.profiles a
where a.role = 'member'
  and a.banned_at is null
  and a.whatsapp_verified_at is not null
limit 1;

select pg_temp.check(
  (select moderator is not null and author is not null and other is not null and sport is not null from fx),
  'fixtures: moderator, author, other user and padel sport exist'
);

grant select on fx to authenticated;

set local session_replication_role = replica;

insert into public.community_posts (
  id, author_id, sport_id, type, subtype, title, location, venue_name,
  event_start, status, published_at, reviewed_at, rules_image_paths
)
select
  x.id, fx.author, fx.sport, 'tournament', 'americano', 'Lifecycle test ' || x.n,
  'POINT(-58.3816 -34.6037)'::extensions.geography, 'Test club',
  now() + interval '20 days', 'approved', now() - x.published_ago, now() - x.published_ago,
  array[fx.author::text || '/rules.jpg']
from fx
cross join lateral (values (fx.p1, 1, interval '4 days'), (fx.p2, 2, interval '1 day')) as x(id, n, published_ago);

insert into public.community_post_contacts (post_id, position, phone, is_author_phone, confirmed_at)
select x.id, 0, fx.author_phone, true, now()
from fx cross join lateral (values (fx.p1), (fx.p2)) as x(id);

insert into public.community_post_divisions (post_id, position, gender, category_min, category_max)
select x.id, 0, 'male', 5, 5
from fx cross join lateral (values (fx.p1), (fx.p2)) as x(id);

set local session_replication_role = origin;

set local role authenticated;

-- ---------------------------------------------------------------------------
-- Create flow still works (insert, RPC divisions/contacts, direct cover attach)
-- ---------------------------------------------------------------------------

select pg_temp.act(author) from fx;

create temp table created_post (id uuid);
grant all on created_post to authenticated;

with ins as (
  insert into public.community_posts (
    author_id, sport_id, type, subtype, title, location, event_start, status, bumped_at, bump_count
  )
  select author, sport, 'tournament', 'americano', 'Create flow test',
         'POINT(-58.3816 -34.6037)', now() + interval '30 days', 'approved',
         now() + interval '1 year', 3
  from fx
  returning id
)
insert into created_post select id from ins;

select public.set_community_post_divisions(
  (select id from created_post), '[{"gender": "male", "category_min": 4, "category_max": 4}]'::jsonb
);
select public.set_community_post_contacts(
  (select id from created_post), jsonb_build_array(jsonb_build_object('phone', (select author_phone from fx)))
);
update public.community_posts
set image_path = (select author::text from fx) || '/cover.jpg'
where id = (select id from created_post);

set local role postgres;
select pg_temp.check(
  (select status = 'pending_review' and bumped_at is null and bump_count = 0
     and image_path like '%/cover.jpg' and review_reason = 'new'
   from public.community_posts where id = (select id from created_post)),
  'create flow: forced pending_review, forged bump fields reset, cover attached'
);
set local role authenticated;

select pg_temp.expect_error(
  format($q$update public.community_posts set image_path = 'someone-else/cover.jpg' where id = %L$q$,
         (select id from created_post)),
  'Invalid cover image path for author'
);

select pg_temp.check(
  (select status = 'pending_review' and requires_review = false
   from public.update_community_post((select id from created_post), '{"title": "Create flow test (fixed)"}'::jsonb)),
  'editing a pending post keeps it pending without a new review request'
);

update public.community_posts set status = 'archived' where id = (select id from created_post);

-- ---------------------------------------------------------------------------
-- Reports (existing bug: reporter UPDATE was blocked)
-- ---------------------------------------------------------------------------

select pg_temp.act(other) from fx;
insert into public.community_post_reports (community_post_id, reporter_id, reason)
select p1, other, 'other' from fx;
set local role postgres;
select pg_temp.check(
  (select report_count = 1 and status = 'approved' from public.community_posts where id = (select p1 from fx)),
  'player report is accepted and increments report_count'
);
set local role authenticated;

-- ---------------------------------------------------------------------------
-- Author edits
-- ---------------------------------------------------------------------------

select pg_temp.act(author) from fx;

select pg_temp.expect_error(
  format($q$update public.community_posts set title = 'Hacked' where id = %L$q$, p1),
  'Use update_community_post%'
) from fx;

select pg_temp.expect_error(
  format($q$update public.community_posts set bumped_at = now() + interval '1 year' where id = %L$q$, p1),
  'Use update_community_post%'
) from fx;

select pg_temp.expect_error(
  format($q$select public.update_community_post(%L, '{"report_count": 0}'::jsonb)$q$, p1),
  'Field report_count cannot be edited'
) from fx;

select pg_temp.expect_error(
  format($q$select public.update_community_post(%L, '{"description": "x"}'::jsonb, null, null, now() - interval '1 year')$q$, p1),
  'This event changed since you opened it%'
) from fx;

select pg_temp.expect_error(
  format($q$select public.update_community_post(%L, '{"type": "league"}'::jsonb)$q$, p1),
  'The event type and format cannot be changed%'
) from fx;

select pg_temp.expect_error(
  format($q$select public.update_community_post(%L, '{"subtype": "traditional"}'::jsonb)$q$, p1),
  'The event type and format cannot be changed%'
) from fx;

select pg_temp.check(
  (select status = 'approved' and requires_review = false
   from fx, public.update_community_post(fx.p1, '{"description": "Updated description", "tags": []}'::jsonb)),
  'safe edit (description) keeps the post approved'
);

set local role postgres;
select pg_temp.check(
  (select edited_at is not null and description = 'Updated description'
   from public.community_posts where id = (select p1 from fx)),
  'safe edit sets edited_at'
);
set local role authenticated;

-- Contacts on an approved post: a new number is allowed (stays unconfirmed / hidden).
select pg_temp.check(
  (select status = 'approved'
   from fx, public.update_community_post(
     fx.p1, '{}'::jsonb, null,
     jsonb_build_array(
       jsonb_build_object('phone', fx.author_phone),
       jsonb_build_object('phone', '+5491100000000', 'label', 'Co-organizer')
     )
   )),
  'adding an organizer number keeps the post approved'
);

set local role postgres;
select pg_temp.check(
  (select count(*) = 1 from public.community_post_contacts
   where post_id = (select p1 from fx) and confirmed_at is null),
  'the new organizer number starts unconfirmed'
);
set local role authenticated;

select pg_temp.expect_error(
  format(
    $q$select public.update_community_post(%L, '{}'::jsonb, null, '[{"phone": "+5491100000000"}]'::jsonb)$q$,
    p1
  ),
  'A published event must keep at least one confirmed organizer number'
) from fx;

-- Replacing a confirmed number: remove it and add another, then save again.
set local role postgres;
update public.community_post_contacts
set confirmed_at = now(), confirmed_by = (select moderator from fx)
where post_id = (select p1 from fx) and phone = '+5491100000000';
-- now() is constant inside this transaction, so age the row to tell the two versions apart.
set local session_replication_role = replica;
update public.community_posts set updated_at = now() - interval '1 minute' where id = (select p1 from fx);
set local session_replication_role = origin;
set local role authenticated;

select pg_temp.check(
  (select status = 'approved' and requires_review = false
   from fx, public.update_community_post(
     fx.p1, '{}'::jsonb, null,
     jsonb_build_array(
       jsonb_build_object('phone', fx.author_phone),
       jsonb_build_object('phone', '+5491100000001')
     ),
     now() - interval '1 minute'
   )),
  'replacing a confirmed number keeps the post approved'
);

set local role postgres;
select pg_temp.check(
  (select count(*) = 2
     and bool_and(confirmed_at is not null) filter (where phone = (select author_phone from fx))
     and bool_and(confirmed_at is null) filter (where phone = '+5491100000001')
   from public.community_post_contacts where post_id = (select p1 from fx)),
  'the kept number stays confirmed and the replacement starts unconfirmed'
);
set local role authenticated;

select pg_temp.expect_error(
  format($q$select public.update_community_post(%L, '{}'::jsonb, null, null, now() - interval '1 minute')$q$, p1),
  'This event changed since you opened it%'
) from fx;

select pg_temp.check(
  (select status = 'approved'
   from fx, public.update_community_post(
     fx.p1, '{"description": "Second save"}'::jsonb, null, null,
     (select updated_at from public.community_posts where id = fx.p1)
   )),
  'a second save with the reloaded updated_at succeeds'
);

-- Critical edit -> back to review.
select pg_temp.check(
  (select status = 'pending_review' and requires_review = true
   from fx, public.update_community_post(fx.p1, '{"title": "Lifecycle test 1 (new date)"}'::jsonb)),
  'critical edit (title) sends the approved post back to review'
);

set local role postgres;
select pg_temp.check(
  (select review_reason = 'edited' and published_at is not null and review_requests_in_window = 1
   from public.community_posts where id = (select p1 from fx)),
  'critical edit keeps published_at and records review_reason = edited'
);
select pg_temp.check(
  (select count(*) >= 1 from public.notifications
   where community_post_id = (select p1 from fx)
     and type = 'community_post_submitted'
     and data ->> 'review_reason' = 'edited'),
  'moderators are notified with review_reason = edited'
);
select pg_temp.check(
  (select not exists (
     select 1 from public.nearby_community_posts(-34.6037, -58.3816, 50000, (select sport from fx))
     where id = (select p1 from fx))),
  'post under re-review is not in the nearby feed'
);
set local role authenticated;

-- ---------------------------------------------------------------------------
-- Moderation: approve, reject without reason, unpublish (takedown)
-- ---------------------------------------------------------------------------

select pg_temp.act(moderator) from fx;

update public.community_posts set status = 'approved' where id = (select p1 from fx);

set local role postgres;
select pg_temp.check(
  (select status = 'approved' and published_at < now() - interval '3 days'
   from public.community_posts where id = (select p1 from fx)),
  're-approval keeps the original published_at (no free bump)'
);
set local role authenticated;

select pg_temp.expect_error(
  format($q$update public.community_posts set status = 'rejected', rejection_reason = '  ' where id = %L$q$, p1),
  'A reason is required%'
) from fx;

-- Existing bug: this failed for posts with rules images.
update public.community_posts
set status = 'rejected', rejection_reason = 'Misleading information'
where id = (select p1 from fx);

set local role postgres;
select pg_temp.check(
  (select status = 'rejected' and rejection_reason = 'Misleading information'
   from public.community_posts where id = (select p1 from fx)),
  'moderator can unpublish an approved post that has rules images'
);
select pg_temp.check(
  (select count(*) = 1 from public.notifications
   where community_post_id = (select p1 from fx)
     and type = 'community_post_rejected'
     and data ->> 'previous_status' = 'approved'
     and data ->> 'rejection_reason' = 'Misleading information'),
  'author is notified of the takedown with previous_status = approved'
);
set local role authenticated;

-- ---------------------------------------------------------------------------
-- Resubmit after takedown + review rate limit
-- ---------------------------------------------------------------------------

select pg_temp.act(author) from fx;

select pg_temp.check(
  (select status = 'pending_review' and requires_review = true
   from fx, public.update_community_post(fx.p1, '{}'::jsonb)),
  'saving a rejected post resubmits it'
);

set local role postgres;
select pg_temp.check(
  (select review_reason = 'resubmitted' and rejection_reason is null and published_at is not null
   from public.community_posts where id = (select p1 from fx)),
  'resubmit clears the reason and keeps published_at'
);
set local role authenticated;

select pg_temp.act(moderator) from fx;
update public.community_posts set status = 'approved' where id = (select p1 from fx);
select pg_temp.act(author) from fx;

select pg_temp.check(
  (select status = 'pending_review'
   from fx, public.update_community_post(fx.p1, '{"venue_name": "Another club"}'::jsonb)),
  'third review request in 24 h is allowed'
);

select pg_temp.act(moderator) from fx;
update public.community_posts set status = 'approved' where id = (select p1 from fx);
select pg_temp.act(author) from fx;

select pg_temp.expect_error(
  format($q$select public.update_community_post(%L, '{"venue_name": "Third club"}'::jsonb)$q$, p1),
  'You can send this event for review at most 3 times per 24 hours'
) from fx;

-- Divisions are critical.
select pg_temp.check(
  (select status = 'pending_review'
   from fx, public.update_community_post(
     fx.p2, '{}'::jsonb, '[{"gender": "female", "category_min": 6, "category_max": 6}]'::jsonb
   )),
  'changing divisions sends the approved post back to review'
);

select pg_temp.act(moderator) from fx;
update public.community_posts set status = 'approved' where id = (select p2 from fx);
select pg_temp.act(author) from fx;

-- ---------------------------------------------------------------------------
-- Bump
-- ---------------------------------------------------------------------------

select pg_temp.expect_error(
  format($q$select public.bump_community_post(%L)$q$, p2),
  'This event can be bumped again in%'
) from fx;

select pg_temp.check(
  (select b.bump_count = 1 and b.next_bump_at > now() + interval '71 hours'
   from fx, public.bump_community_post(fx.p1) b),
  'bump succeeds 72 h after publish'
);

select pg_temp.expect_error(
  format($q$select public.bump_community_post(%L)$q$, p1),
  'This event can be bumped again in%'
) from fx;

select pg_temp.act(other) from fx;
select pg_temp.expect_error(
  format($q$select public.bump_community_post(%L)$q$, p1),
  'Only the author can bump%'
) from fx;
select pg_temp.act(author) from fx;

set local role postgres;
select pg_temp.check(
  (select feed_ranked_at = bumped_at from public.community_posts where id = (select p1 from fx)),
  'feed_ranked_at follows bumped_at'
);
select pg_temp.check(
  (select array_position(array_agg(n.id), (select p1 from fx)) < array_position(array_agg(n.id), (select p2 from fx))
   from public.nearby_community_posts(-34.6037, -58.3816, 50000, (select sport from fx), null, 'recent') n),
  'recent sort puts the bumped post above the more recently published one'
);

set local session_replication_role = replica;
update public.community_posts
set bump_count = 3, bumped_at = now() - interval '10 days'
where id = (select p1 from fx);
set local session_replication_role = origin;
set local role authenticated;

select pg_temp.expect_error(
  format($q$select public.bump_community_post(%L)$q$, p1),
  'This event has used all of its 3 bumps'
) from fx;

-- ---------------------------------------------------------------------------
-- Started events, archive
-- ---------------------------------------------------------------------------

set local role postgres;
set local session_replication_role = replica;
update public.community_posts set event_start = now() - interval '1 hour' where id = (select p1 from fx);
set local session_replication_role = origin;
set local role authenticated;

select pg_temp.expect_error(
  format($q$select public.update_community_post(%L, '{"description": "late"}'::jsonb)$q$, p1),
  'This event has already started%'
) from fx;

update public.community_posts set status = 'archived' where id = (select p2 from fx);

select pg_temp.expect_error(
  format($q$select public.update_community_post(%L, '{"description": "x"}'::jsonb)$q$, p2),
  'Archived community posts cannot be edited'
) from fx;

select pg_temp.act(moderator) from fx;
select pg_temp.expect_error(
  format($q$update public.community_posts set status = 'approved' where id = %L$q$, p2),
  'Archived community posts cannot be reopened'
) from fx;

reset role;
rollback;

\echo 'community-post-lifecycle verify: all checks passed'
