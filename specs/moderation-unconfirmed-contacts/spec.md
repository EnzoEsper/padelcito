# Feature specification: Moderation queue for unverified organizer numbers

- **Status:** Verifying
- **Owner/date:** 2026-11-15
- **Related docs/code:**
  - [`docs/context/community-posts.md`](../../docs/context/community-posts.md), `ai-architecture-context.md` §10
  - [`app/(app)/moderation.tsx`](../../app/(app)/moderation.tsx), [`app/(app)/moderation-review.tsx`](../../app/(app)/moderation-review.tsx)
  - Follow-up to [`specs/community-event-refinement`](../community-event-refinement/spec.md)

## 1. User problem and outcome

An event can be approved with a single confirmed organizer number. Extra numbers stay unconfirmed and hidden from players. Once approved, the event leaves the review queue, so moderators cannot find the live events whose extra numbers still need checking.

**Outcome:** a "Numbers" tab in the moderation queue lists live events that have at least one unconfirmed organizer number. Each card opens the existing review screen, where the number can be confirmed or removed.

## 2. Scope

### In scope

- A third queue tab, derived from contact state (no stored flag).
- Upcoming or ongoing approved events only, soonest event first.
- Review screen bar explains that numbers are hidden on a live event.
- A partial index for the unconfirmed-contact lookup.

### Out of scope

- Changes to the moderator badge count (stays `pending_review` only).
- New moderator actions (confirm/remove already exist), RLS changes, notifications.

## 3. Acceptance criteria

- **Given** an approved, upcoming event with one confirmed and one unconfirmed number, **when** a moderator opens Moderation → Numbers, **then** the event is listed with "1 number to verify".
- **When** the moderator confirms or removes the last unconfirmed number, **then** the event leaves the list without a manual refresh.
- Past events, pending/rejected/archived posts and fully confirmed events are not listed.
- Non-moderators cannot load the list (client check plus RLS); players still see only confirmed numbers.
