# Trust, Notifications & Ratings (M3)

> Canonical domain reference for `ai-architecture-context.md` §9. Read this file before modifying quality ratings, reliability reports, in-app notifications, or push notifications.

## Two separate metrics — do not conflate

| Metric | Storage | Public signal | Meaning |
| ------ | ------- | ------------- | ------- |
| **Quality** | `ratings` (`context = 'standard'`) | `rating_avg`, `rating_count` on `public_profiles` | 1–5 stars + optional tags after a **finished** match |
| **Reliability** | `reliability_reports` | `reliability_score`, `penalty_count` on `public_profiles` | Optional wronged-party confirmation of late withdrawal, host removal, or late cancellation |

- **Quality ratings are double-blind:** RLS allows each rater to read only their own `ratings` rows; aggregates are trigger-maintained on `profiles`. Never expose individual rating rows to ratees.
- **Penalty contexts in `rating_context` enum are dead:** `validate_rating` rejects non-`standard` inserts. Penalties go through `reliability_reports` + `validate_reliability_report`.
- **Reliability aggregates** (`penalty_count`, `commitment_count`, `reliability_score`) are trigger-maintained via `recompute_profile_commitments()` + `recompute_profile_reliability()` — never write them from client code.

## Qualified commitments (anti-gaming)

A **qualified commitment** counts only when another player was materially involved or a late penalty flag fired. `recompute_profile_commitments()` scans source tables (not blind increments):

| Event | Who | Counts? |
| ----- | --- | ------- |
| Match → `finished` | Host | Only if ≥1 `accepted` participant |
| Match → `finished` | Each `accepted` participant | Yes |
| Match → `cancelled` | Host or `accepted` participant | Only if ≥1 `accepted` **and** late cancel (`cancelled_at >= starts_at - late_withdrawal_threshold`) |
| `accepted` → `withdrawn` | Player | Only if `was_late_withdrawal` |
| `accepted` → `removed` | Player | Only if `was_removed_by_host` |

Empty host cancels, solo auto-`finished`, and early withdraw/remove do **not** increment commitments (prevents score dilution).

**Penalties:** at most one `reliability_reports` row per `(match_id, subject_id, type)` — multiple reporters cannot pile-on one late cancel.

**Public score:** `reliability_score` is `null` ("New") until `commitment_count >= 3`; `penalty_count` remains visible to the owner on their profile.

**Deferred — rolling 90-day window:** future migration will filter commitments/penalties by recency in `recompute_profile_commitments()` (timestamps already stored on source rows); optional weekly `pg_cron` full recompute. Lifetime qualified model ships first in `20260625100000_reliability_qualified_commitments`.

## In-app notifications

- Table: `notifications` (Realtime-enabled). Rows inserted only by `emit_notification()` (SECURITY DEFINER) from lifecycle triggers.
- Types: `join_request`, `join_accepted`, `join_rejected`, `join_request_cancelled`, `participant_withdrawn`, `participant_removed`, `match_cancelled`, `rating_request`, `community_post_submitted`, `community_post_approved`, `community_post_rejected`.
- Client: `src/features/notifications/` (`use-notifications.ts`, `notification-display.ts`), `NotificationBell`, `app/(app)/notifications.tsx`. Mount `useNotificationsRealtime()` once in `app/(app)/_layout.tsx`.
- Penalty-eligible notifications deep-link to `app/(app)/report-penalty.tsx`; `rating_request` deep-links to `app/(app)/rate-match.tsx`.

## Push notifications (remote)

- Table: `push_tokens` — clients upsert Expo push tokens after permission grant; Edge Function reads enabled rows via `service_role`.
- Delivery: AFTER INSERT trigger on `notifications` → pg_net POST → Edge Function `push` → Expo Push Service (`exp.host`). Copy and deep-link routes mirror `notification-display.ts`.
- Client: `use-push-registration.ts` — register token, handle tap/cold-start navigation, invalidate notification queries on foreground delivery. Mount in `app/(app)/_layout.tsx` alongside Realtime.
- Requires EAS dev/production build (`expo-notifications` config plugin); not available in Expo Go on Android (SDK 56+). Setup: `docs/push-setup.md`.
- Migrations: `20260823120000_create_push_tokens`, `20260823130000_push_on_notification_trigger`, `20260828210000_grant_push_tokens_service_role`.

## Post-match quality ratings

- Eligibility: match `status = 'finished'`, caller is host or `accepted` participant, ≥2 members, within 14 days of `finished_at`.
- `emit_rating_requests_for_match()` fans out `rating_request` notifications when a match finishes (cron or lazy sync).
- `get_pending_rating_matches()` RPC drives History "Rate" hints without exposing others' rating rows.
- Client: `src/features/ratings/use-ratings.ts`, `rating-display.ts`, `app/(app)/rate-match.tsx`. Batch insert into `ratings`; unique `(match_id, rater_id, ratee_id)`.

## Reliability reports

- Table: `reliability_reports` with `reliability_event_type`: `late_withdrawal`, `host_removal`, `late_cancellation`.
- Late cancellation detected via `matches.cancelled_at` (stamped on cancel) vs `late_withdrawal_threshold`.
- Client: `src/features/ratings/use-reliability.ts`, `penalty-report.ts`, `app/(app)/report-penalty.tsx`, `ReliabilityBadge`.

## M3 migrations

`20260623140000_create_notifications`, `20260623150000_notification_triggers`, `20260623200000_match_cancellation_timestamp`, `20260623210000_reliability_reports`, `20260623220000_reliability_aggregates`, `20260624100000_post_match_ratings`, `20260624110000_schedule_match_finalizer`, `20260627230000_join_request_cancelled_notification`, `20260625100000_reliability_qualified_commitments`. Community post notification types added in `20260711040000_community_post_notifications` and `20260711060000_community_post_submitted_moderator_notifications`.
