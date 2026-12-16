# Community Posts (M5 — shipped)

> Canonical domain reference for `ai-architecture-context.md` §10. Read this file before modifying `community_posts`, divisions, organizer contacts, moderation, or community event flows.

## Domain model

- **Table:** `community_posts` (not `listings`, not generic `posts`). Types: `community_post_type` (`tournament` | `social` | `league` | `training` | `special_event`); optional `subtype`, `tags[]`, scoring fields (`scoring_format`, `golden_point`, `guaranteed_matches`, `rules_note`, `rules_image_paths`), fee (`entry_fee`, `fee_unit`), `registration_deadline`. Statuses: `pending_review` | `approved` | `rejected` | `archived`.
- **Divisions:** `community_post_divisions` (0–12 rows per post; `category_max` / `category_min` follow the same band semantics as `matches`). Writes only via RPC `set_community_post_divisions`, which rejects identical rows; overlapping bands are allowed and only warned about in the client. Taxonomy reference: `docs/event-types.md`.
- **Organizer contacts:** `community_post_contacts` (1–3 WhatsApp numbers per post, ordered; position 0 is the main organizer; optional `label`). Author sets via RPC `set_community_post_contacts` (or the edit RPC) on any non-archived post — on an approved post at least one confirmed number must remain and new numbers stay hidden until confirmed; the author's own number is confirmed automatically when the profile is OTP-verified (`confirmed_by` null). Moderators confirm via `set_community_post_contact_confirmed` and remove via `remove_community_post_contact` on any status; an approved post always keeps ≥1 confirmed contact. Approved upcoming events that still have unconfirmed numbers are listed in the moderation **Numbers** tab (`useUnconfirmedContactsQueue`, semi-join on `confirmed_at is null`, partial index `idx_community_post_contacts_unconfirmed`). Approval trigger requires ≥1 confirmed contact. Public reads see confirmed rows on approved posts only — unconfirmed numbers are never shown to players. Legacy column `community_posts.contact_phone` is deprecated (nullable).
- **Date-only events:** `community_posts.event_start_has_time` (default `true`). When `false`, `event_start` is the local start of day and clients must not render a time (`postHasEventTime`, `formatPostEventSchedule`).
- **Reports:** `community_post_reports` with `community_post_report_reason` enum.
- **Discovery RPC:** `nearby_community_posts(p_lat, p_lng, p_radius_m, p_sport_id, p_type?)` — always pass padel `p_sport_id` from `fetchPadelSport()`.
- **Listings schema is dormant:** `listings` / `listing_responses` remain for a future response-inbox classifieds flow; do not wire Community UI to listings.

## Lifecycle: edit, takedown, bump

Spec: `specs/community-post-lifecycle/` (DB checks: `verify.sql`).

| From → To | Actor | Path |
|---|---|---|
| insert → `pending_review` | author | INSERT (limits) |
| `pending_review` → `approved` | moderator | UPDATE (≥1 confirmed contact) |
| `pending_review` / `approved` → `rejected` | moderator | UPDATE, `rejection_reason` required (approved → rejected = **unpublish**) |
| `rejected` → `pending_review` | author | `update_community_post` (`review_reason = resubmitted`) |
| `approved` → `pending_review` | author | `update_community_post` with a critical change (`review_reason = edited`) |
| `approved` → `pending_review` | system | 3rd report (`review_reason = reported`) |
| any → `archived` | author | UPDATE (status only); terminal, admins excepted |

- **Edit RPC** `update_community_post(p_post_id, p_patch, p_divisions, p_contacts, p_expected_updated_at)` → `(status, requires_review)`. One transaction; whitelisted patch keys; the server classifies changes. **Safe** (stays live, sets `edited_at`): description, rules note, tags, golden point, guaranteed matches, registration deadline, organizer contacts. **Locked** (rejected by `trg_lock_community_post_identity`): type and format. **Critical** (back to review): title, flyer, venue/address/location, schedule, fee, scoring format, rules images, divisions. No edits after `event_start`. Max 3 review requests per post per 24 h. A stale `p_expected_updated_at` raises `PT409`.
- **Edit sessions:** `create-post` is a tab, so its form provider outlives the screens. Each opening has its own key (`fresh` param); the form counts as loaded only when post and key match, and `useFreshPost` reads the row from the server, never the cache. Reusing an old session sends a stale `updated_at` and causes a false `PT409`.
- **Organizer numbers when editing:** saved numbers (verified or pending) are read-only; the author removes, adds, renames or reorders them. The last verified number of a live event cannot be removed. When editing, the creator is a normal row under their profile name (`organizerContactName`, `canRemoveOrganizer`); the create form keeps the "Include my number" switch.
- **Direct author UPDATEs** are limited to archiving and attaching the cover while `pending_review` (create flow). `published_at` is kept on resubmit, so re-approval is never a free bump.
- **Bump ("Renew post" in the UI; shown only when allowed)** `bump_community_post(p_post_id)` → `(bumped_at, bump_count, next_bump_at)`: author, approved, upcoming, registration open, `bump_count < 3`, 72 h since last bump or publish. `feed_ranked_at = coalesce(bumped_at, published_at)` (generated, indexed) drives the "Recently posted" sort in `nearby_community_posts(..., p_sort => 'recent')` and `useAllPosts(type, 'recent')`.
- **Trusted-write flag:** SECURITY DEFINER functions that validate their own UPDATE wrap it in `set_community_post_trusted_write(true/false)` (transaction-local GUC); `protect_community_post_fields` then only pins identity columns. Used by the edit/bump RPCs and `apply_community_post_report`.
- **Client:** `post-lifecycle.ts` (bump eligibility, critical-change mirror, constants), `create-post/create-post-edit.ts` + `edit-post-save.tsx` (edit mode), `components/post-author-actions.tsx` (Edit / Bump on post detail and My posts).

## Contact & moderation

- Player contact: prefilled `wa.me` links per **confirmed** organizer in `src/features/community/post-whatsapp.ts` (type-aware player message). Moderator verification uses `buildOrganizerVerificationUrl` from the same module.
- Publish still requires the author's profile WhatsApp to be verified (`enforce_community_post_limits`), but the author may omit their number from the post if another organizer number is listed.
- Every new post starts `pending_review`. Moderators (`profiles.role` = `moderator` | `admin`) approve/reject/unpublish via RLS-scoped UPDATE (reason required to reject); authors can archive. Moderators reach live posts from post detail ("Moderate this event").
- **`profiles.role`** and **`profiles.banned_at`** gate publish; helper RPCs `is_moderator()`, `is_admin()`, `is_banned()` are SECURITY DEFINER — granted to `authenticated`.

## Notifications

Types: `community_post_submitted` (moderators), `community_post_approved`, `community_post_rejected` (author). FK: `notifications.community_post_id`. JSON payload key for title: `post_title`. `community_post_approved` / `_rejected` carry `previous_status` (`approved` on a rejection = "Event unpublished" copy); `community_post_submitted` carries `review_reason`.

## Realtime & client module

- Table published to Realtime in migration `20260711070000_community_posts_realtime.sql`.
- Client: `src/features/community/` — ergonomic **post** naming (`usePostDetail`, `postKeys`, `PostSummaryCard`) while DB calls use `community_posts`.
- Routes: `app/(app)/community.tsx`, `create-post`, `post-detail`, `my-posts`, `moderation` (queue), `moderation-review` (per-post decision screen).
- Hooks: `use-posts.ts`, `use-post-realtime.ts`; mount `useModerationPostsRealtime` in `app/(app)/_layout.tsx` for moderator badge.
- Storage: `src/lib/post-storage.ts` → bucket **`community-posts`** (hyphenated).
- **Cover upload:** optional free-form crop via `post-flyer-crop-screen.tsx` / `post-flyer-pick-editor.tsx` (`post-flyer-crop-math.ts`).
- **Filters:** unified chip row + bottom sheets in `community-filter-bar.tsx` (aligned with Discover layout).
- **Location on create:** shared `LocationField` from `src/features/location/` (same Places picker as matches).

## M5 migrations

`20260711000000_add_user_role`, `20260711010000_create_community_posts`, `20260711020000_create_community_post_reports`, `20260711030000_create_community_posts_bucket`, `20260711040000_community_post_notifications`, `20260711050000_grant_role_helper_functions`, `20260711060000_community_post_submitted_moderator_notifications`, `20260711070000_community_posts_realtime`, `20261005230000_community_event_types_enum`, `20261005240000_community_event_attributes`, `20261005250000_community_post_divisions`, `20261005260000_community_division_category_range`, `20261006100000_community_post_contacts`, `20261113024006_community_event_refinement`, `20261116013335_community_post_contacts_unconfirmed_idx`, `20261116231730_community_post_shape_validation_fix`, `20261116231734_community_post_lifecycle`, `20261116231736_community_post_bump`, `20261117002041_community_post_lock_event_identity`.
