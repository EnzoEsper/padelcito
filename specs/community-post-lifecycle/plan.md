# Implementation plan: Community post lifecycle

- **Spec:** [spec.md](./spec.md)
- **Status:** Implemented (device checks pending)

## Findings that shape the plan

1. **Existing bug (P0).** `validate_community_post_shape` (latest: `20261007110000_community_event_formats_rules.sql`) runs on every UPDATE and checks `rules_image_paths` against `auth.uid()`. As a result, moderator approve or reject fails on posts that have rules flyers. Fix: compare against `new.author_id`, only when the paths changed, and skip the shape checks when no content column changed.
2. **Takedown in the database.** `approved → rejected` already works: `enforce_community_post_approval_contacts` only fires on the transition to approved, and `notify_community_post_status_change` emits the rejection. The gaps are that no reason is required and the notification copy has no takedown variant.
3. **Free bump today.** Author resubmit sets `published_at` to null, so re-approval gives the post a fresh timestamp.
4. **Non-atomic edits.** `useUpdatePost` writes the row, then divisions, then contacts in separate requests. Nothing calls it today.
5. **Cache keys.** Every `postKeys.*` key is under `['community_posts']`, so invalidating `postKeys.all` covers every list and the detail view.

## Migrations

1. `community_post_shape_validation_fix`: finding 1.
2. `community_post_lifecycle`:
   - Columns `edited_at`, `bumped_at`, `bump_count smallint default 0 check 0..3`, and `review_reason` (`new` | `resubmitted` | `edited`).
   - Rewrite `protect_community_post_fields`:
     - require a reason when a moderator moves a post to `rejected`
     - make `archived` terminal
     - keep `published_at` on resubmit
     - author content edits only via the RPC flag `app.post_edit_rpc`
     - lifecycle columns writable only through the RPCs
   - `previous_status` and `review_reason` in the notification payloads.
   - Allow contacts on approved posts, keeping the ≥1-confirmed rule.
   - `update_community_post(p_post_id, p_patch jsonb, p_divisions jsonb, p_contacts jsonb, p_expected_updated_at)`, which returns `(status, requires_review)`.
3. `community_post_bump`:
   - `bump_community_post(p_post_id)`, which returns `(bumped_at, bump_count, next_bump_at)`.
   - `nearby_community_posts(..., p_sort text default 'distance')` with a new `ranked_at` column.
   - Expression index on `coalesce(bumped_at, published_at) desc where status = 'approved'`.

After each migration: `npx supabase gen types typescript --local > src/types/database.ts`.

## Client

- `moderation-review.tsx`: an Unpublish action for approved posts that reuses the `rejectOpen` sheet with takedown copy. Rejected posts that were previously published show an "Unpublished" line.
- `use-posts.ts`:
  - `useModeratePost` drops its reason fallback.
  - `useUpdatePost` makes a single RPC call.
  - New `useBumpPost` and pure `getBumpEligibility`.
  - `sort` is added to the feed hooks and their keys.
- Create-post flow gets an edit mode (`?editId=`), with critical fields marked on approved posts and a confirmation before an edit that triggers review.
- Bump action with a cooldown indicator in `post-detail.tsx` and `my-posts.tsx`. A "Recently posted" chip in `community-filter-bar.tsx`, and "Edited"/"Bumped" labels on `post-summary-card.tsx`.
- `notifications.tsx` copy branches on the payload fields.

## Guardrails

- Run GitNexus `impact` on `useModeratePost`, `useUpdatePost`, `useNearbyPosts`, `useAllPosts` and `postKeys` before editing them.
- Run `detect_changes --scope all` before committing.
- No client writes to trigger-maintained profile aggregates or `tournament_standings`.

## Alternatives considered

- **Shadow revisions** (live version stays up while an edit is reviewed): rejected for now. It needs 2–3× the work: a revision table, an apply RPC and a diff UI.
- **Recency as the default feed ranking:** rejected. It changes how everyone browses just to make bumps visible.
- **Bump as `published_at = now()`:** rejected. It destroys the first-publish time and makes cooldown accounting depend on moderation actions.
