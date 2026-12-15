# Community event taxonomy

Padelcito community posts use a **type → format (subtype) → categories / scoring / tags** model aligned with how padel events are advertised in Argentina. Open matches stay in **Matches**, not community posts. Posts are moderated announcements with WhatsApp contact—no in-app registration.

## Event types (MVP)

| Type | Intent | Formats (subtype) |
| --- | --- | --- |
| **Tournament** | Compete for a title in a one-off event | `traditional`, `teams`, `americano`, `other` |
| **Social** | Play many games and meet people | `americano`, `mexicano`, `pozo`, `mixer`, `other` |
| **League** | Compete over several weeks | `pairs`, `teams`, `ladder`, `other` |
| **Training** | Learn or improve | `clinic`, `group_class`, `camp`, `coach_course`, `other` |
| **Special event** | Something different around padel | `festival`, `exhibition`, `corporate`, `other` |

**Legacy enum values** (`elimination`, `groups_knockout`, `round_robin`, `suma`) remain in Postgres for old rows; create-post UI does not offer them. `groups_knockout` was renamed to **`traditional`**.

**Other format:** requires `subtype_note` (1–60 chars) describing the custom format.

**Not formats:** **Sum (Suma)** is chosen per **category row** (category band), not as a tournament format. Mixto and age brackets live on **categories**. Charity, express, night, etc. use **tags**.

## Required fields (create-post)

| Type | Date | Categories |
| --- | --- | --- |
| Tournament | Required | ≥ 1 |
| League | Required | ≥ 1 |
| Social | Required | Optional (empty → “All levels”) |
| Training | Optional | Optional |
| Special event | Required | Optional |

Always: type, format (+ note if Other), title, location, organizer WhatsApp.

**Date vs time:** only the date is asked. The start time is optional: `community_posts.event_start_has_time = false` marks a date-only event, stored at the organizer's local start of day and rendered without a time (`formatPostEventSchedule`, `postHasEventTime`). An end is optional too: an end time for timed events, a later end day for date-only ones. The registration deadline is a day; it is stored as the end of that day, never after the event start.

## Categories (0–12 per post)

Each category row:

- `gender`: `male`, `female`, `mixed`, `open`
- Category **range** (1–9) **or** `category_sum` (2–18), not both
- Optional `age_min` / `age_max`
- Optional `label`

Stored in `community_post_divisions`; replaced atomically via `set_community_post_divisions`. Tournament/league posts require ≥ 1 category. Use **Sum** on a category row when that band is sum-limited (e.g. Sum 13).

**Conflicts between categories** (`create-post/division-validation.ts`), compared within the same gender:

| Case | Result |
| --- | --- |
| Same level band (or same sum), same ages, same name | **Duplicate** — blocked in the form and rejected by the RPC |
| Level bands intersect (e.g. 5th–7th and 7th), or same band with a different name | **Overlap** — warning in the form, "Add anyway" allowed |
| Different gender, sum vs range, different sums | No conflict |
| Age-bracket draw (+40, Sub-14) vs a draw without ages | No conflict |
| Two age brackets that intersect at the same level | Overlap |

## Scoring (tournament, league, social only)

| Preset | Typical use in Argentina |
| --- | --- |
| `best_of_3_sets` | APA veteran categories, full sets |
| `two_sets_super_tiebreak` | APA amateur default; super TB to 10 |
| `one_set_6` | Short americano games |
| `one_set_9` | Group stage (e.g. Elevia: TB at 8–8) |
| `timed_or_points` | Social rotation formats |
| `other` | Requires `rules_note` |

Also: `golden_point`, `guaranteed_matches` (1–10), `rules_note` (500 chars), up to **3 rules images**.

## Tags (up to 12, grouped in UI)

Unchanged from prior doc — welcome kit, services, prizes, vibe groups.

## Migrations

- `20261007100000_community_event_formats_enum.sql` — `traditional`, `suma`
- `20261007110000_community_event_formats_rules.sql` — `subtype_note`, validation, division RPC
- `20261113024006_community_event_refinement.sql` — `event_start_has_time`, duplicate-category rejection, organizer contact rules

After applying locally:

```bash
npx supabase gen types typescript --local > src/types/database.ts
```

Implementation: client `src/features/community/`, routes `app/(app)/create-post/`.
