# Feature specification: Community event refinement

- **Status:** Verifying
- **Owner/date:** 2026-11-12
- **Related docs/code:**
  - [`docs/event-types.md`](../../docs/event-types.md), `ai-architecture-context.md` §10
  - [`app/(app)/create-post/`](../../app/(app)/create-post/), [`src/features/community/`](../../src/features/community/)
  - [`app/(app)/moderation.tsx`](../../app/(app)/moderation.tsx), [`app/(app)/moderation-review.tsx`](../../app/(app)/moderation-review.tsx)
  - Builds on [`specs/community-create-post-flow`](../community-create-post-flow/spec.md) and [`specs/community-post-organizers`](../community-post-organizers/spec.md)

## 1. User problem and outcome

Organizers want to publish a padel event in under a minute, yet be able to describe it fully. The current flow flashes a white screen when changing type and after submitting, shows validation errors away from the field that caused them, always asks for a time, and spends a lot of vertical space on organizer numbers. Moderators have a single approve button that starts locked without explaining why. Published posts can carry organizer numbers that stay "pending" forever. Overlapping or duplicate categories are accepted silently.

**Outcome:** a fast three-step flow with required fields first and optional sections collapsed, errors under their fields, a clearer event card and page, a dedicated moderator review screen, and explicit rules for unverified numbers and conflicting categories.

## 2. Scope

### In scope

- Fix the white flash when changing event type and after submitting; dark navigator backgrounds.
- Field-level validation: every invalid field shows its message beneath it; the first is scrolled into view.
- Optional start time (date-only events) and optional end.
- Step 1 without accordions; a default format is preselected per type.
- Step 2 split into essentials and optional sections with live summaries.
- Organizer contacts: "Include my number" switch, compact extra rows, main-organizer selector.
- Category validation: block exact duplicates, warn on overlaps (same gender, intersecting level band and ages).
- Redesigned event card, event page and create-post preview (feed card / event page toggle).
- Moderation: compact queue with a readiness status and a dedicated review screen (checklist, organizer verification, sticky Approve / Reject with preset reasons).
- Unverified organizer numbers: the author's OTP-verified number is confirmed automatically; other unconfirmed numbers stay hidden from players and can be confirmed or removed by moderators after publication.

### Out of scope

- New event types or formats (a circuit is published as a League).
- Editing a post after submission, in-app registration, Spanish localization.
- OTP verification of extra organizer numbers.

## 3. User scenarios and acceptance criteria

### Scenario: Quick publish

Given a verified user, when they pick a type, enter a title, a date and a location, add one category (tournament/league) and submit, then the post is `pending_review`.

- [ ] Step 1 lets the user continue after a single tap on a type (default format preselected).
- [ ] No white screen appears when pressing Change on step 2, between steps, or after submitting.
- [ ] A date-only event shows no time on the card, the event page, moderation and WhatsApp messages.
- [ ] After submitting, the user lands on the event page and gets one confirmation dialog.

### Scenario: Invalid form

Given missing or invalid fields, when the user presses Preview event, then each invalid field shows its own message directly beneath it.

- [ ] Title, date, location, categories and organizer errors render under their inputs with a red border.
- [ ] Errors inside a collapsed optional section open that section.
- [ ] The first invalid field is scrolled into view and the footer states how many fields need attention.
- [ ] Editing a field clears its error.

### Scenario: Categories

- [ ] Adding a category identical to an existing one (gender, level or sum, ages, name) is blocked with an inline message.
- [ ] Adding 7th when Men 5th–7th exists shows a warning naming the conflicting category and can be saved with "Add anyway".
- [ ] Different genders, a sum vs a range, and an age-bracket draw vs the general draw do not conflict.
- [ ] The database rejects identical categories even if the client check is bypassed.

### Scenario: Organizer numbers

- [ ] The author can publish with own number only, own + extras, or extras only (1–3 total).
- [ ] With two or more numbers the author picks the main organizer; it is stored at position 0.
- [ ] The author's OTP-verified number is confirmed on submit without moderator action.
- [ ] Players never see an unconfirmed number; the author sees it as hidden and awaiting verification.

### Scenario: Moderation

- [ ] The queue shows one readiness status per post and separates pending from rejected.
- [ ] The review screen states exactly why approval is unavailable and takes the moderator to the organizer numbers.
- [ ] Rejecting requires a preset reason or a note; the author is notified with it.
- [ ] A moderator can confirm or remove a number on a published post, but cannot leave it without a confirmed number.

## 4. Constraints and existing contracts

- RLS mandatory; contact and division writes only through SECURITY DEFINER RPCs (`ai-architecture-context.md` §3, §10).
- Approval still requires one confirmed contact (`trg_enforce_community_post_approval_contacts`).
- Publishing still requires the author's profile WhatsApp to be verified (`enforce_community_post_limits`).
- `src/types/database.ts` is generated; regenerate after the migration.
- Expo SDK 56, TanStack Query, no new dependencies.

## 5. Clarifications and assumptions

### Resolved (2026-11-12, product owner)

- Unverified numbers: hide and verify later; author number auto-confirmed.
- Category overlaps: block duplicates, warn on overlaps.
- Circuits: no taxonomy change.
- Moderation: dedicated review screen.

### Assumptions (unconfirmed)

- Date-only events are stored at the organizer's local start of day. Viewers in another time zone could see the adjacent day; acceptable while the product is Argentina-only.
- The registration deadline is a day (no time); it is stored as the end of that day, capped at the event start.

## 6. Non-functional requirements

- Accessibility: radio/switch/progress roles on custom controls, error text announced politely, touch targets of 40 px or more on new controls.
- Privacy: unconfirmed organizer numbers remain invisible to players through RLS (unchanged policy).

## 7. Acceptance and verification summary

- Automated: `pnpm typecheck`, `pnpm lint`, `pnpm test`.
- Manual/device/backend: apply the migration locally, regenerate types, then run the device checklist in `tasks.md`.
- Risks: none identified beyond the time-zone assumption above.
