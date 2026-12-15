# AI Architecture Context — Sports Matchmaking & Tournament Platform

> **Purpose:** This file is the immutable baseline for every AI coding session on this project.
> Read it fully before generating or modifying any code. Deviations from these rules are regressions, not improvements.
> Place this file at the repository root and reference it from `CLAUDE.md` / `.cursorrules`.

---

## 1. Project Identity

- **Product:** Padel matchmaking app (Padelcito) — find and host padel pickup matches, trust ratings, and (roadmap) open listings, tournaments & circuits. The database schema supports multiple sports; **MVP client flows manage padel only**. Always resolve the sport via `PADEL_SPORT_SLUG` (`src/lib/padel-sport.ts`); never pick the first row from the sports catalog or build generic sport pickers until multi-sport is explicitly in scope.
- **Backend:** Supabase — PostgreSQL 15+, PostGIS, Row Level Security, Realtime, Storage, Auth. There is **no custom backend server**; the database IS the backend. Business rules live in SQL (triggers, RPCs, RLS), not in client code.
- **Frontend:** React Native with **Expo** (managed workflow, expo-router), TypeScript strict.
- **Language:** ALL code, identifiers, comments, commit messages, and docs are written in **English**. No exceptions.

## 2. Package Management — pnpm ONLY

- Use `pnpm` for every install/script. **Never** use `npm` or `yarn`; never commit `package-lock.json` or `yarn.lock`.
- Expo-compatible installs: `pnpm dlx expo install <pkg>` (resolves SDK-pinned versions). Plain libraries: `pnpm add <pkg>`.
- Scripts: `pnpm start`, `pnpm lint`, `pnpm typecheck`, `pnpm test`.
- `node-linker=hoisted` is set in `.npmrc` (required for React Native + pnpm). Do not remove it.

## 3. Database Conventions (NON-NEGOTIABLE)

- **Naming:** `snake_case` for all tables/columns/functions/policies; tables plural (`matches`); enums singular (`match_status`); triggers `trg_*`; indexes `idx_*`; RLS helpers `is_*` / `has_*` / `can_*`.
- **Types:** `uuid` PKs with `gen_random_uuid()`; `timestamptz` (never `timestamp`); `smallint` for small ranges; `jsonb` for volatile config (scoring rules, points config, listing details); `extensions.geography(point, 4326)` for coordinates; `text` with `CHECK` length constraints (never `varchar(n)`).
- **Every new table MUST ship in the same migration with:** `enable row level security` + explicit policies for `anon` and `authenticated`, B-tree indexes on every FK, GIST on every geography column, and correct `on delete` behavior (cascade for ownership, set null for history, restrict for catalogs).
- **Data API grants:** Supabase defaults `auto_expose_new_tables` to `false` (see `supabase/config.toml`). RLS alone is not enough — every new `public` table also needs explicit `GRANT`s to `anon` / `authenticated` (or be covered by a project-wide grants migration). Without table-level grants, PostgREST returns `42501 permission denied` before RLS runs.
- **RLS rules:** wrap auth as `(select auth.uid())`; cross-table checks go through `SECURITY DEFINER` helper functions with `set search_path = public` — never inline subqueries that can recurse.
- **Sensitive columns:** `profiles.whatsapp_phone` is readable only via the `match_contact_details()` RPC. Never add it to a view, policy, or query result for other users. Other users read profiles ONLY through the `public_profiles` view.
- **Standings are trigger-maintained:** never write to `tournament_standings` from client code.
- **Migrations:** only via `supabase migration new <name>`; never edit applied migrations; never change schema in the Dashboard; forward-fix mistakes with a new migration. Regenerate types in the same commit:
  `supabase gen types typescript --local > src/types/database.ts`.

## 4. Supabase Client Patterns

- Single client instance in `src/lib/supabase.ts`, typed with `Database` from generated types; session storage via `expo-secure-store` adapter. Only the **anon key** in the app — `service_role` never ships to a client.
- **Spatial queries:** always through RPCs (`nearby_matches`, `nearby_listings`, `nearby_tournaments`, `nearby_community_posts`). Never download rows and filter distance client-side. Pass `p_sport_id` from `fetchPadelSport()` for padel-scoped discovery. Client-side marker clustering of RPC results (e.g. `supercluster` on Discover map) is presentation-only — spatial filtering stays in Postgres.
- **Edge Function exceptions (integration proxies only):** `supabase/functions/places-search` holds the Google Places REST key; `supabase/functions/push` holds the Expo push access token and delivers alerts when `notifications` rows are inserted; `supabase/functions/verify-phone` holds Bird Verify API credentials and proxies OTP send/check (verification completion is via Postgres RPC `set_whatsapp_verified`). Setup: `docs/places-setup.md`, `docs/push-setup.md`, `docs/phone-verification-setup.md`. Do not add other Edge Functions for business logic.
- **Bracket operations:** always through RPCs (`generate_single_elimination_bracket`, `generate_round_robin`). Never construct brackets client-side.
- **Realtime:** subscribe only to the published tables (`matches`, `match_participants`, `notifications`, `community_posts`, `tournament_matches`, `tournament_standings`, `messages`). Channel naming: `match:{id}`, `notifications:{userId}`, `post:{id}`, `moderation:posts`, `community:posts`, `my-posts:{userId}`, `tournament:{id}`, `conversation:{id}`. Always `removeChannel` on unmount. Do not poll a table that has Realtime.
- **Storage:** avatars → `avatars/{user_id}/...` (public); payment receipts → `receipts/{registration_id}/...` (private); community post covers → `community-posts/{author_id}/...` (public). Respect these path conventions — bucket policies depend on them.
- **Errors:** every Supabase call checks `error` explicitly; surface RLS denials as user-facing permission messages, never swallow them.

## 5. Expo / React Native Conventions

- **Managed workflow + expo-router** (file-based routing under `app/`). No ejecting; native needs go through config plugins + EAS Build.
- **Native Compilation & Deployment:** We exclusively use Expo Application Services (EAS) for native builds (`eas build`). Do not instruct the developer to use local compilation commands like `npx expo run:android` or `npx expo run:ios`. All development clients and production binaries must be built via the cloud.
- Prefer official Expo modules over community ones: `expo-location` (geo), `expo-secure-store` (tokens), `expo-image` (avatars), `expo-image-picker` (uploads), `expo-notifications` (push), `Linking.openURL` for `https://wa.me/<digits>` deep links.
- **Maps:** `react-native-maps` for map tiles (Android: Google Maps SDK key in manifest via `app.config.ts`; iOS: Apple Maps). Requires an EAS dev client — not Expo Go. Style maps with inline `customMapStyle` JSON only; **never** load `MapView` with a cloud Map ID (billable Dynamic Maps SKU). Discover clustering uses `supercluster` (client-side only).
- **Themed overlays:** prefer `AppAlertDialog` and `AppBottomSheet` (`src/components/`) over native `Alert.alert` for confirmations and pickers.
- State: TanStack Query for server state (query keys mirror table names: `['matches', id]`); avoid global stores for server data. Realtime events invalidate/patch the query cache. Primary feeds (Discover, Matches, Profile) support pull-to-refresh via `RefreshControl`.
- Components: function components + hooks only; co-locate screen-specific components; shared UI in `src/components/`.
- Folder layout: `app/` (routes), `src/lib/` (supabase, utils), `src/features/<domain>/` (hooks + components per domain: matches, ratings, community, listings, tournaments), `src/types/` (generated DB types).

## 6. Linting & Code Quality (STRICT)

- TypeScript `strict: true`; **no `any`** (use `unknown` + narrowing); no non-null assertions (`!`) — handle null explicitly.
- ESLint: `eslint-config-expo` + `@typescript-eslint` recommended-type-checked + `react-hooks` rules; Prettier enforced; `eslint --max-warnings 0` in CI.
- No `console.log` in committed code (use a `src/lib/logger.ts` wrapper).
- All dates handled as ISO strings / `Date` in UTC; format only at render time.
- Commits: Conventional Commits (`feat:`, `fix:`, `db:` for migrations, `chore:`).

## 7. Do-Not-Regress List

1. Do NOT disable or weaken any RLS policy to "make a query work" — fix the query or add a proper helper function.
2. Do NOT expose `whatsapp_phone` outside `match_contact_details()`.
3. Do NOT add columns to `public_profiles` without a security review of each column.
4. Do NOT bypass triggers by writing status fields directly in ways that skip the state machine (e.g., setting `matches.status = 'full'` manually).
5. Do NOT add tables to the Realtime publication casually — each one costs throughput; justify it in the migration comment.
6. Do NOT introduce custom backend/API layers beyond the existing integration-proxy Edge Functions (`places-search`, `push`, `verify-phone`); extend the database (RPCs, triggers) instead.
7. Do NOT use `npm`/`yarn`, JavaScript files in `src/`, or Spanish identifiers.
8. Do NOT store secrets in code, `app.json`, or AsyncStorage — env vars + `expo-secure-store` only.
9. Do NOT poll endpoints that have Realtime subscriptions available.
10. Do NOT write schema changes outside `supabase/migrations/`.
11. Do NOT add group WhatsApp CTAs or expose `whatsapp_phone` outside `match_contact_details()` — contact is **1:1 only** (accepted player → host; host → each accepted player from roster rows).
12. Do NOT allow roster edits, host cancel, player withdraw, or WhatsApp after `starts_at`, or any roster/contact action when `matches.status` is `cancelled` or `finished` — DB triggers/RLS enforce this; mirror with client helpers.
13. Do NOT ship `GOOGLE_PLACES_API_KEY` in the app bundle or call Places API from the Discover map — coords come from `nearby_matches` RPC rows.
14. Do NOT load `MapView` with a cloud Map ID — use inline `customMapStyle` to stay on the free Maps SDK SKU.

## 8. Match Lifecycle & Contact Rules (M2)

> **On-demand domain context:** Read [`docs/context/matches-lifecycle.md`](docs/context/matches-lifecycle.md) before modifying `matches`, `match_participants`, roster controls, or match WhatsApp flows.

- **Status enum (`match_status`):** `open | full | in_progress | finished | cancelled`. Never write `full`, `in_progress`, or `finished` from client code (trigger/RPC-maintained; only host `cancelled` is client-set pre-start).
- **Key DB helpers & RPCs:** `is_match_pre_start`, `is_match_roster_editable`, `is_match_active`, `sync_match_lifecycle` (call before loading detail), `finalize_due_matches` (pg_cron), `match_contact_details` (only path to 1:1 WhatsApp when match active).
- **Client mirrors:** `src/features/matches/use-matches.ts`, `match-display.ts`, `match-whatsapp.ts`, `use-match-schedule-clock.ts`.

## 9. Trust, Notifications & Ratings (M3)

> **On-demand domain context:** Read [`docs/context/trust-notifications-ratings.md`](docs/context/trust-notifications-ratings.md) before modifying quality ratings, reliability reports, in-app notifications, or remote push notifications.

- **Two separate metrics:** **Quality** (`ratings` with `context = 'standard'` → double-blind, 14-day window after `finished_at`) vs **Reliability** (`reliability_reports` → `late_withdrawal | host_removal | late_cancellation` against qualified `commitment_count`). Aggregates on `profiles` are strictly trigger-maintained.
- **In-app notifications:** `notifications` table (Realtime-enabled), inserted only by `emit_notification()` (SECURITY DEFINER).
- **Remote push:** `push_tokens` + AFTER INSERT trigger on `notifications` → pg_net → Edge Function `push` → Expo Push Service. Setup: `docs/push-setup.md`.

## 10. Community Posts (M5 — shipped)

> **On-demand domain context:** Read [`docs/context/community-posts.md`](docs/context/community-posts.md) and [`docs/event-types.md`](docs/event-types.md) before modifying `community_posts`, divisions, organizer contacts, moderation, or community event flows.

- **Domain model:** `community_posts` (`tournament | social | league | training | special_event`; statuses `pending_review | approved | rejected | archived`; `event_start_has_time` for date-only events). `listings` schema remains dormant.
- **Divisions (`community_post_divisions`):** 0–12 rows via RPC `set_community_post_divisions` (rejects identical rows; overlaps allowed with client warning).
- **Organizer contacts (`community_post_contacts`):** 1–3 ordered WhatsApp numbers (position 0 = main organizer). Author sets via `set_community_post_contacts` (author's OTP-verified number auto-confirmed with `confirmed_by` null); moderators confirm via `set_community_post_contact_confirmed` and remove via `remove_community_post_contact` (approved posts keep ≥1 confirmed contact; unconfirmed rows hidden from public).
- **Lifecycle (`specs/community-post-lifecycle`):** authors edit content **only** through RPC `update_community_post` (safe fields keep a post live; critical fields send `approved → pending_review`; type and format are locked; rejected posts are resubmitted). Direct author UPDATEs may only archive, or attach the cover while pending. Moderators can unpublish live posts (`approved → rejected`, reason required). `bump_community_post` ("Renew post" in the UI) resurfaces approved upcoming events (72 h cooldown, max 3) in the "Recently posted" sort (`feed_ranked_at`, `nearby_community_posts(p_sort)`). `archived` is terminal. Lifecycle columns (`edited_at`, `bumped_at`, `bump_count`, `review_reason`, review-request window, `feed_ranked_at`) are trigger/RPC-maintained — never write them from the client.
- **Moderation & client:** `src/features/community/`, routes `community`, `create-post` (also edit mode via `?editId=`), `post-detail`, `my-posts`, `moderation` (queue), `moderation-review` (decision screen). Latest migration: `20261117002041_community_post_lock_event_identity`.

## 11. Canonical References

- Schema source of truth: the full `supabase/migrations/` chain (starting with `20260608050054_0001_initial_schema.sql` and all subsequent migrations).
- Domain context modules (load on demand): `docs/context/matches-lifecycle.md` (§8), `docs/context/trust-notifications-ratings.md` (§9), `docs/context/community-posts.md` (§10), `docs/context/location-places-discover.md` (§12–§13).
- Architecture rationale & roadmap: `ARCHITECTURE.md` (repo root).
- Generated DB types: `src/types/database.ts` (never hand-edit; grep symbols instead of reading in full).
- Setup & reference guides: `docs/places-setup.md`, `docs/push-setup.md`, `docs/phone-verification-setup.md`, `docs/event-types.md`, `docs/padel-categories.md`.
- M2 / M4 handoff checklists: `docs/m2-control-checklist.md`, `docs/m4-control-checklist.md`.
- Architecture decision log: `docs/decisions.md`.

## 12. Location, Maps & Places (shipped)

> **On-demand domain context:** Read [`docs/context/location-places-discover.md`](docs/context/location-places-discover.md) and [`docs/places-setup.md`](docs/places-setup.md) before modifying location pickers, maps, or `places-search`.

- **Split keys:** Android map tiles use `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` (iOS uses Apple Maps); Google Places (New) runs exclusively through Edge Function `places-search` using Supabase secret `GOOGLE_PLACES_API_KEY` + session tokens + `consume_places_search_quota()`.
- **Billing guardrail:** Inline dark `customMapStyle` only — never load `MapView` with a cloud Map ID.

## 13. Discover Spatial UI (M4 — shipped)

> **On-demand domain context:** Read [`docs/context/location-places-discover.md`](docs/context/location-places-discover.md) and [`docs/m4-control-checklist.md`](docs/m4-control-checklist.md) before modifying `app/(app)/discover.tsx` or `src/features/discover/`.

- **No Places API calls on Discover:** Reads coords returned by `nearby_matches` RPC; client-side clustering via `supercluster` is presentation-only; spatial filtering stays in Postgres.
