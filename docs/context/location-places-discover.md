# Location, Maps, Places & Discover Spatial UI (M4 — shipped)

> Canonical domain reference for `ai-architecture-context.md` §12 and §13. Read this file before modifying `src/features/location/`, `src/features/discover/`, `places-search` Edge Function, or map components.

## §12 Location, Maps & Places (shipped)

The database remains the source of truth for match/post coordinates. Google integration is split across two keys and one Edge Function:

| Key / surface | Where it lives | Purpose |
| --- | --- | --- |
| **Maps SDK key** | `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` (app env + EAS) | Android map tiles via `react-native-maps` (iOS uses Apple Maps — no Google key) |
| **Places REST key** | Supabase secret `GOOGLE_PLACES_API_KEY` only | Autocomplete + Place Details via Edge Function — **never** in the app bundle |

### Edge Function: `places-search`

- Path: `supabase/functions/places-search/index.ts`.
- Proxies Google **Places API (New)** only; requires authenticated JWT.
- Session tokens: client generates a v4 UUID per picker session and forwards it verbatim (autocomplete + details = one billed session).
- Rate limit: `consume_places_search_quota()` — migration `20260730120000_places_search_rate_limit` (default 20 req / 60 s / user).

### Shared client module: `src/features/location/`

- `LocationField`, `PlacePicker`, `PlaceMapView`, `places-client.ts`, `use-place-search.ts`.
- Used by create-match and create-post flows.
- Fallbacks: map pin + on-device reverse geocode when Places proxy is down; recent venues in SecureStore.

### Stored location fields

On `matches` and `community_posts`: `location` (geography), `venue_name`, `formatted_address`, `place_id` (migration `20260627210000_match_formatted_address` for matches). Coordinates written as WKT `POINT(lng lat)` via `coordsToWkt()`. User-confirmed picker output is authoritative; `place_id` is kept for future refresh.

### Billing guardrails

- Maps SDK SKU is unlimited/no-cost when **not** using a cloud Map ID.
- Inline dark `customMapStyle` in `PlaceMapView` and Discover map — do not migrate to cloud-based map styling.
- Full setup, troubleshooting, and EAS env: `docs/places-setup.md`.

---

## §13 Discover Spatial UI (M4 — shipped)

Interactive map on the Discover tab for nearby open matches. **No Places API calls** — reads coords already returned by `nearby_matches`.

### Data flow

1. `useDiscoverLocation()` → user coords + reverse-geocoded label (persisted to profile).
2. `queryCenter` state in `app/(app)/discover.tsx` — defaults to user coords; updated by "Search this area" after panning.
3. `useDiscoverMatches(queryCenter, radiusKm)` → RPC `nearby_matches` → hydrates `MatchSummary` with `distanceM` and `coords` (from RPC `lat`/`lng`, fallback `parseGeographyPoint(match.location)`).
4. `useDiscoverMatchesRealtime()` invalidates discover queries on match/participant changes.

### Map UI (`src/features/discover/`)

- `discover-map.tsx` — contained rounded map card, `supercluster` clustering, recenter, search-this-area pill, synced bottom carousel.
- `map-match-marker.tsx`, `map-cluster-marker.tsx`, `map-match-card.tsx`, `discover-map-utils.ts`.
- List/map toggle; map body is **not** inside a vertical `ScrollView` (gesture conflict).
- Category filter and radius slider apply to both list and map modes.

### UX contracts

- Tap marker → select match, center map, scroll carousel; swipe carousel → sync marker selection; tap card → `match-detail`.
- Tap cluster → zoom to expansion level.
- Recenter → reset `queryCenter` to user coords and animate map.
- Matches without coords are omitted from the map (still visible in list if returned by RPC).

### Verification handoff

See `docs/m4-control-checklist.md`.
