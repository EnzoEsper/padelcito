-- Moderation "Numbers" queue: approved events with organizer numbers still awaiting
-- verification. The client runs a PostgREST semi-join
--   community_posts ⋉ community_post_contacts (confirmed_at is null)
-- under the caller's RLS. Unconfirmed rows are sparse, so a partial index keeps the
-- probe tiny regardless of how many confirmed contacts accumulate.
-- Additive only: no data or policy changes.

create index if not exists idx_community_post_contacts_unconfirmed
  on public.community_post_contacts (post_id)
  where confirmed_at is null;

comment on index public.idx_community_post_contacts_unconfirmed is
  'Moderation queue for approved posts with organizer numbers awaiting verification.';
