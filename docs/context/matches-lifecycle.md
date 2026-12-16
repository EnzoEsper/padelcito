# Match Lifecycle & Contact Rules (M2)

> Canonical domain reference for `ai-architecture-context.md` §8. Read this file before modifying match lifecycle, roster, or match WhatsApp flows.

## `match_status` enum

`open | full | in_progress | finished | cancelled`

- **`open` / `full`:** pre-start; capacity trigger flips between them. Host may cancel (`status → cancelled`), accept/reject/remove roster, and use 1:1 WhatsApp on accepted players.
- **`in_progress`:** `starts_at` has passed and `starts_at + duration_minutes` is still in the future. No host cancel, no roster remove, no player withdraw. WhatsApp remains available until finish/cancel.
- **`finished`:** end time reached (primary: `finalize_due_matches()` via pg_cron every 2 min; fallback: `sync_match_lifecycle()` on detail open). Read-only roster; no WhatsApp; optional post-match quality ratings unlock for members (14-day window from `matches.finished_at`).
- **`cancelled`:** host sets before start. Read-only footer; no roster or WhatsApp; accepted players leave Upcoming and appear in History.

Never set `full`, `in_progress`, or `finished` from client code except host cancel (`cancelled`). Lifecycle transitions are trigger- or RPC-maintained.

## Key database helpers & RPCs

| Function | Role |
| -------- | ---- |
| `is_match_pre_start(match_id)` | `open`/`full` and `starts_at > now()` |
| `is_match_roster_editable(match_id)` | Alias of pre-start; gates accept/reject/remove/withdraw |
| `is_match_active(match_id)` | Not `cancelled` or `finished`; required for `match_contact_details()` |
| `sync_match_lifecycle(match_id)` | SECURITY DEFINER; advances `open/full → in_progress → finished` from schedule; stamps `finished_at` and emits `rating_request` notifications on finish. Callable by host, participant, or any authenticated user viewing a **public** match (discover). Call before loading match detail. |
| `finalize_due_matches()` | SECURITY DEFINER; set-based cron finalizer (pg_cron every 2 min). Not client-callable. |
| `match_contact_details(match_id)` | Only path to other users' WhatsApp; blocked when match inactive |

Migrations: `20260622120000_block_actions_on_cancelled_matches`, `20260622140000_match_start_lifecycle_locks`, `20260622150000_fix_sync_match_lifecycle_auth`, `20260623120000_rename_match_completed_to_finished`.

## Client mirrors (`src/features/matches/`)

- `isMatchPreStart`, `canHostEditRoster`, `canHostManageRoster`, `canHostCancelMatch`, `canPlayerWithdraw` in `use-matches.ts` — must stay aligned with DB helpers.
- `useMatchScheduleClock` in `use-match-schedule-clock.ts` — re-render at `starts_at` and end boundaries so footer/roster UI does not go stale.
- `useMatchDetail` calls `sync_match_lifecycle` before fetch; `useMatchRealtime` invalidates lists on `matches` / `match_participants` changes.
- `resolveMatchStatusBadge()` in `match-display.ts` — inline status badge on detail (Open / Full / Live / Finished / Cancelled).
- `isWithinLateWithdrawalWindow()` in `match-display.ts` — client mirror of DB late-withdrawal penalty window for confirm-dialog copy.
- WhatsApp: accepted players get footer CTA to message **host** only; hosts get per-row WhatsApp on **accepted** roster entries only — never a group button. Links open with pre-filled match-context text via `match-whatsapp.ts`.
- Match detail destructive actions (remove player, withdraw, cancel pending request) require confirmation via `AppAlertDialog` before mutating roster state.
