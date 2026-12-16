# Architecture Decision Log

One paragraph per pivot: what changed, why, and which migration(s) apply. Six-months-later-you is a different developer.

---

## Match host metadata and court configs (2026-06-16 — 2026-06-19)

The initial `matches` table only supported basic pickup-game fields (venue, time, capacity, skill range). Host-facing create flows needed padel-specific setup: multiple courts with per-court format/type/structure/surface, a padel category band, gender and difficulty preferences, side preference for open spots, and optional price/age filters.

Migrations `20260616120000_add_match_host_metadata`, `20260617120000_restrict_match_gender_difficulty`, `20260618120000_add_match_court_configs`, and `20260619120000_restrict_match_position_preference` added `court_count`, `court_configs` (jsonb), `category_min`/`category_max`, required `gender_preference` (`male` | `female` | `mixed` — `open` was removed), required `difficulty` (`friendly` | `competitive`), `position_preference` (replacing short-lived `positions_sought text[]`), and optional `price_per_player`, `age_min`, `age_max`. Court capacity is validated by DB helpers against the sum of per-court slots (singles = 2, doubles = 4), not a fixed `court_count * 4` rule. Client types live in `CreateMatchInput` (`src/features/matches/use-matches.ts`) and court helpers in `src/lib/padel-court.ts`.

---

## Padel categories 1st–9th (2026-09-22)

Player-facing skill is expressed as a **padel category** (1st = strongest, 9th = weakest), grouped in the app as Beginner (9–7), Intermediate (6–4), and Expert (3–1). Match hosts still set an accepted category band on `matches.category_min` / `category_max` (now 1–9). `profile_sports.padel_category` is the source of truth; `profile_sports.skill_level` stays in sync via trigger for existing `skill_min` / `skill_max` match columns. Migration `20260922150000_padel_nine_categories`. Reference: [`docs/padel-categories.md`](./padel-categories.md), [`src/lib/padel-category.ts`](../src/lib/padel-category.ts).

---

## In-app notifications (2026-06-23 — M3)

Match lifecycle events (join request, accept/reject, request cancel, withdraw, remove, match cancel, rating request) emit rows into a dedicated `notifications` table via `emit_notification()` from AFTER triggers — not from client code. Realtime keeps the bell badge live; recipients mark rows read via RLS-scoped UPDATE on `read_at` only. Migrations `20260623140000_create_notifications`, `20260623150000_notification_triggers`, and `20260627230000_join_request_cancelled_notification` (player cancels pending request → host inbox). Client: `src/features/notifications/`, `NotificationBell`, `app/(app)/notifications.tsx`.

---

## Match detail roster UX (2026-06-27)

WhatsApp deep links include editable match-context templates (`match-whatsapp.ts`). Destructive roster actions on match detail (remove player, withdraw, cancel pending request) require native confirmation dialogs; withdraw/remove copy warns inside the `late_withdrawal_threshold` window using `isWithinLateWithdrawalWindow()` in `match-display.ts`, mirroring DB penalty flags.

---

## Separate reliability vs quality ratings (2026-06-23 — M3)

Penalty behavior uses `reliability_reports` (optional wronged-party confirmation → `reliability_score` on profiles), not 1–5 star quality ratings. Quality stars stay in `ratings` with `context = 'standard'` only; legacy `rating_context` penalty values are rejected by `validate_rating`. Double-blind quality ratings: RLS restricts SELECT to the rater's own rows; only aggregates are public via `public_profiles`. Migrations `20260623200000` through `20260623220000_reliability_aggregates`.

---

## Deterministic match finishing + post-match ratings (2026-06-24 — M3)

`sync_match_lifecycle()` alone was insufficient — matches only finished when someone opened detail. Added `matches.finished_at`, `finalize_due_matches()` scheduled via pg_cron every 2 minutes, and `rating_request` notifications fan-out through `emit_rating_requests_for_match()`. Standard quality ratings allowed within 14 days of `finished_at`. Migrations `20260624100000_post_match_ratings` and `20260624110000_schedule_match_finalizer`. Client: `app/(app)/rate-match.tsx`, `src/features/ratings/use-ratings.ts`.

---

## Reliability qualified commitments (2026-06-25 — M3 hardening)

The initial reliability model incremented `commitment_count` on every host cancel/finish and every withdraw/remove, allowing score dilution (empty cancels, early withdraw spam) and pile-on (multiple `late_cancellation` reports for one cancel). Migration `20260625100000_reliability_qualified_commitments` replaces blind increments with `recompute_profile_commitments()` scanning source tables: host finish/cancel only with ≥1 accepted player; cancel commitments only when late; withdraw/remove only when penalty flags set; unique `(match_id, subject_id, type)` on reports; public `reliability_score` null until ≥3 qualified commitments. Full backfill via `recompute_all_profile_reliability()`. Client: `MIN_RELIABILITY_COMMITMENTS` in `penalty-report.ts`.

---

## Community post organizer contacts (2026-10-06)

Organizer WhatsApp numbers live in `community_post_contacts` (1–3 per post, ordered). Extra numbers are free-entry; moderators confirm organizers via prefilled `wa.me` verification messages (no Bird Business API). Approval requires ≥1 confirmed contact; public readers see confirmed contacts only. Legacy `community_posts.contact_phone` is deprecated. Migration `20261006100000_community_post_contacts`.

---

## Community event taxonomy (2026-10-05)

Community posts expanded beyond `tournament` | `training` to five types with optional subtype, up to 12 **divisions** (child table + `set_community_post_divisions` RPC), scoring presets with free-text/image rules for edge cases, grouped amenity **tags**, fee, and registration deadline. Scoring applies only to tournament/social/league; in-app registration remains deferred to future `tournaments` graduation. Category bands on divisions reuse match semantics (`category_max` = stronger / lower number). Reference: [`docs/event-types.md`](./event-types.md). Migrations `20261005230000`–`20261005260000`.

---

## Community posts rename + listings deferral (2026-07-11 — M5)

The Community tab originally shipped as moderated **flyers** (`flyers` table). Product/architecture reconciliation renamed the entity to **`community_posts`** to distinguish it from dormant **`listings`** (future response-inbox classifieds) and from future **`tournaments`** graduation. Enums: `community_post_type`, `community_post_status`, `community_post_report_reason`; reports table `community_post_reports`; RPC `nearby_community_posts`; Storage bucket **`community-posts`**; notification types `community_post_*` with FK `notifications.community_post_id`. Client code uses ergonomic **post** naming inside `src/features/community/` while all DB calls hit `community_posts`. **`listings` / `listing_responses` stay in schema but have no client UI** — deferred to M5b+. Tournament-to-post linking (`linked_tournament_id`) is deferred to M6+. Migrations rewritten in place under `202607110*`. After applying locally: `npx supabase db reset` then `npx supabase gen types typescript --local > src/types/database.ts`.

---

## Google Places proxy + shared place picker (2026-07-30)

Match and community create flows replaced hardcoded preset venues with a shared map picker (`src/features/location/`). Google **Places API (New)** runs only through Supabase Edge Function `places-search` so the REST key never ships in the app; Android map tiles use `react-native-maps` with a separate Maps SDK key. Session tokens (v4 UUID per picker session) are generated client-side and forwarded verbatim for correct session billing. Rate limiting via `consume_places_search_quota()` (migration `20260730120000_places_search_rate_limit`). Stored match/post coordinates are user-confirmed picker output; `place_id` is kept for future refresh. Full setup: `docs/places-setup.md`.

---

## Themed dialogs and bottom sheets (2026-06-27)

Destructive confirmations, inline pickers, and info sheets replaced native `Alert.alert` with themed `AppAlertDialog` and `AppBottomSheet` (`src/components/`). Used across match detail roster actions, create-match inline selects, community filters, and courts/roster info sheets. Keeps UX on-brand with the dark Void Eclipse palette.

---

## Community flyer crop editor (2026-08-07)

Post cover upload supports optional free-form crop before publish (`post-flyer-crop-screen.tsx`, `post-flyer-pick-editor.tsx`, `post-flyer-crop-math.ts`). Authors can adjust framing on the full flyer image; cropped asset is what gets uploaded to the `community-posts` bucket.

---

## Place picker redesign (2026-08-07)

Follow-up polish on the shared location picker: improved map pin UX in `place-map-view.tsx` / `place-picker.tsx`, tighter Places search error handling, and create-match form reset after successful publish (`use-create-match-form.ts`) so hosts can publish another match without stale field state.

---

## Discover map (2026-08-07 — M4)

Discover tab map view replaces the M4 placeholder. Uses `nearby_matches` RPC coords (no Places calls on Discover — zero incremental Places cost). Client-side clustering via `supercluster` (not unmaintained RN map-clustering libs). Contained rounded map card, list/map toggle, search-this-area (`queryCenter`), recenter, and synced bottom carousel. Spatial filtering stays in Postgres; clustering is presentation-only. Handoff: `docs/m4-control-checklist.md`.

---

## Push notifications via Expo Push Service (2026-08-23)

Remote push layers on the existing `notifications` fan-out — no duplicate trigger logic. Clients register Expo push tokens in `push_tokens` (`20260823120000_create_push_tokens`); AFTER INSERT on `notifications` dispatches via pg_net to Edge Function `push` (`20260823130000_push_on_notification_trigger`), which maps copy/routes and calls Expo Push Service. Scoped second Edge Function exception alongside `places-search` (integration proxy holding `EXPO_ACCESS_TOKEN`, not business logic). Client: `use-push-registration.ts` in `app/(app)/_layout.tsx`. Requires EAS dev build + Firebase `google-services.json` (Android) + Vault webhook secrets. Setup: `docs/push-setup.md`.

## Phone verification (Bird Verify)

WhatsApp ownership verification for match create/join and community publish uses Bird Verify behind Edge Function `verify-phone` (third integration-proxy exception). Bird API credentials stay in Supabase only; `consume_phone_verify_quota()` and `set_whatsapp_verified()` live in Postgres. Public badge via `public_profiles.whatsapp_verified` boolean only. Setup: `docs/phone-verification-setup.md`.

**2026-10-04:** Provider switched from Twilio Verify to Bird Verify (shared WhatsApp sender, lower list cost for Argentina WhatsApp OTP, 10s outbound timeout). Client and schema unchanged; only the integration proxy vendor changed.

**2026-10-05:** OTP delivery **WhatsApp-only** for MVP (~$0.03/send vs ~$0.09 SMS in AR). SMS fallback removed from UI and Edge Function channel list; can restore without schema changes.

---

## Community event refinement (2026-11-12)

Spec: `specs/community-event-refinement/`. Migration: `20261113024006_community_event_refinement`.

- **Unverified organizer numbers are hidden, not blocking.** The author's own number is confirmed automatically because the profile already proved it by WhatsApp OTP, so a post with only the author's number is approvable at once. Extra numbers stay invisible to players until a moderator confirms them, and moderators can confirm or remove them after publication. Rejected alternatives: requiring every number before approval (slower approvals) and dropping unconfirmed numbers on approval (organizer must re-add them).
- **Category overlaps warn, duplicates block.** Identical categories are rejected by the form and by `set_community_post_divisions`; intersecting bands only warn, because some tournaments run overlapping brackets on purpose.
- **Start time is optional.** `event_start_has_time` marks date-only events instead of inventing a placeholder time.
- **Moderation decisions happen on a dedicated screen** (`moderation-review`) that states why approval is unavailable, instead of a locked button on the queue card.
- **Circuits are not a new type**; they are published as a League.

---

## Community post lifecycle (2026-11-16)

Spec: `specs/community-post-lifecycle/`. Migrations: `20261116231730_community_post_shape_validation_fix`, `20261116231734_community_post_lifecycle`, `20261116231736_community_post_bump`.

- **Moderators can unpublish live events** (`approved → rejected`) with a mandatory reason; the author gets an "Event unpublished" notification and can edit and resubmit. Banning stays a separate, heavier action.
- **Critical edits unpublish to review** rather than keeping a shadow revision live. One row per post reuses the existing queue, notifications and triggers. Rejected alternative: pending revisions (live version stays up while the change is reviewed), about 2–3× the work; revisit if date corrections on live events become common.
- **Safe vs critical is decided in Postgres** (`update_community_post`), not the client. The client only mirrors the rules to warn before saving.
- **Bump surfaces only in a "Recently posted" sort.** Default feeds keep distance / event-date order, so bumping cannot reorder what players see by default. Cooldown 72 h (also counted from first publish), max 3 per post, never reset by takedown and re-approval. Rejected alternatives: recency as the default ranking, and bump as `published_at = now()`.
- **Fixed two latent bugs:** moderator approve/reject failed on posts with rules images (`validate_community_post_shape` checked paths against the moderator), and player reports always failed (`apply_community_post_report` ran as the reporter and was blocked by `protect_community_post_fields`).

**2026-11-17 follow-up:** Bump is presented as **"Renew post"** (Facebook Marketplace-style): the action appears only once the post can be renewed, with no countdown or "bumps left" text. Editing keeps the event's identity: the editor opens on the details step and `trg_lock_community_post_identity` (migration `20261117002041_community_post_lock_event_identity`) rejects type/format changes on the edit path; organizers create a new event for a different kind of event. The edit loader no longer depends on a one-shot session guard (fixes an indefinite spinner when the form was reset after loading).

**2026-12-13 follow-up:** Saved organizer numbers are **fixed while editing**: the author removes one and adds another instead of changing the digits. The number is what the moderator verified, so a different number is a new contact, which is how `apply_community_post_contacts` already treated it. Same model as Stripe bank accounts ("not editable by design") and Twilio verified caller IDs (only the friendly name can be updated). Rejected alternative: editable numbers that silently lose their verification. Also fixed: reopening the editor reused the previous session's `updated_at`, so every save after the first failed with `PT409`. When editing, the creator's own number is a removable row under their profile name instead of the "Include my number" switch, which looked active but could not be turned off when it was the only verified number. The create form keeps the switch: nothing is locked before publishing, so it always works, and choosing whether to show your number is a plain on/off choice. Same idea as Luma, where the creator is one of the listed hosts.
