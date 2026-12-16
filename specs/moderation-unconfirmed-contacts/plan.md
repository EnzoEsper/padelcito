# Implementation plan: Moderation queue for unverified organizer numbers

- **Spec:** [spec.md](./spec.md)
- **Status:** Implemented

## Approach

- **Query:** `useUnconfirmedContactsQueue` in `src/features/community/use-posts.ts` selects `community_posts` with `pending:community_post_contacts!inner(id)` filtered on `pending.confirmed_at is null`. This is a PostgREST semi-join that runs as the caller, so RLS applies. It filters to `status = approved`, padel sport, and events that end in the future (or start today or later when there is no end), sorted by `event_start` ascending. The embed is stripped and rows are hydrated with `hydratePostSummaries`.
- **Cache:** key `['community_posts','moderation','unconfirmed-contacts']` is a child of `postKeys.moderation`, so the existing confirm/remove/moderate invalidations and the `moderation:posts` realtime channel refresh it.
- **Index:** migration `20261116013335_community_post_contacts_unconfirmed_idx.sql`: partial index on `community_post_contacts (post_id) where confirmed_at is null`.
- **UI:** `moderation.tsx` third segment `Numbers · N`, warning pill via `formatUnconfirmedContactsLabel`, "Live · <age>" line, dedicated empty state. `moderation-review.tsx` bar message for approved posts with hidden numbers.
- `useModerationQueue` (GitNexus impact HIGH: community, moderation, profile badge) is left unchanged.

## Alternatives considered

- **Stored `needs_attention` flag + trigger:** rejected; derived state cannot drift.
- **SECURITY DEFINER RPC:** unnecessary; moderators already read every contact through RLS. Revisit (as `security invoker`) if the filter grows.
- **Merging into the existing queue query:** rejected; it would load approved posts for the badge and community screens.
