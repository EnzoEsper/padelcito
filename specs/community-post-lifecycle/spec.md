# Feature specification: Community post lifecycle (takedown, author edit, feed bump)

- **Status:** Implemented (device checks pending)
- **Owner/date:** 2026-11-16
- **Related docs/code:**
  - [`docs/context/community-posts.md`](../../docs/context/community-posts.md), [`docs/event-types.md`](../../docs/event-types.md), `ai-architecture-context.md` §10
  - [`app/(app)/moderation-review.tsx`](../../app/(app)/moderation-review.tsx), [`app/(app)/my-posts.tsx`](../../app/(app)/my-posts.tsx), [`app/(app)/post-detail.tsx`](../../app/(app)/post-detail.tsx), [`src/features/community/use-posts.ts`](../../src/features/community/use-posts.ts)
  - Follow-up to [`specs/moderation-unconfirmed-contacts`](../moderation-unconfirmed-contacts/spec.md)

## 1. User problem and outcome

1. **Takedown.** Moderators cannot unpublish a live event. The review screen hides Reject once a post is `approved`, so the only lever is banning the author.
2. **Author edit.** Authors cannot fix anything after publishing. No edit UI exists, and `protect_community_post_fields` blocks all author edits to approved posts.
3. **Bump.** Organizers who announce a tournament weeks ahead have no way to resurface it without deleting and reposting.

**Outcome:**
- Moderators can unpublish a live event with a mandatory reason, and the author is notified.
- Authors can edit their events. Safe edits keep the event live; critical edits send it back to review.
- Authors can bump an eligible event to the top of a new "Recently posted" sort, with a cooldown and a cap.

## 2. Decisions (clarified 2026-11-16)

- Critical edits to an approved post **unpublish it to `pending_review`** until it is re-approved. Shadow revisions are out of scope.
- Bump surfaces in a new **"Recently posted"** sort mode only. The default nearby (distance) and all-events (event date) orders are unchanged.
- (2026-11-17) Bump is shown to users as **"Renew post"**. The action only appears when the post can be renewed; no countdown or remaining-count text. Editing **keeps the event type and format**: the editor opens on the details step, and the database rejects type/format changes on the edit path (create a new event instead).

## 3. State machine

| From → To | Actor | Notes |
|---|---|---|
| insert → `pending_review` | author | existing limits; moderators notified |
| `pending_review` → `approved` | moderator | ≥1 confirmed contact |
| `pending_review` / `approved` → `rejected` | moderator | reason **required**; author notified; leaves the feed |
| `rejected` → `pending_review` | author (edit RPC) | `published_at` kept |
| `approved` → `pending_review` | author (edit RPC, critical edit) | `review_reason = 'edited'` |
| `approved` → `approved` | author (edit RPC, safe edit) | `edited_at` set |
| any non-archived → `archived` | author | terminal |
| `archived` → any | nobody (admin excepted) | blocked |

## 4. Field classification (server-side)

- **Safe (stays approved):** `description`, `rules_note`, `tags`, `golden_point`, `guaranteed_matches`, `registration_deadline` (≤ `event_start`), organizer contacts (new numbers start unconfirmed and hidden; ≥1 confirmed must remain).
- **Locked (cannot change when editing):** `type`, `subtype`, `subtype_note`.
- **Critical (→ `pending_review`):** `title`, `event_start`, `event_start_has_time`, `event_end`, `location`, `venue_name`, `formatted_address`, `image_path`, `rules_image_paths`, `entry_fee`, `fee_unit`, `scoring_format`, divisions.
- No edits once `event_start <= now()`, except archive. At most 3 critical resubmits per post per 24 h.

## 5. Bump rules

- Eligible only when all of these hold:
  - `status = 'approved'`
  - `event_start > now()`
  - `coalesce(registration_deadline, event_start) >= now()`
  - `bump_count < 3`
  - `coalesce(bumped_at, published_at) <= now() - 72 h`
- Cooldown and count survive takedown → re-approval. Resubmitting no longer resets `published_at`, so re-approval cannot act as a free bump.

## 6. Acceptance criteria

- **Given** an approved event, **when** a moderator taps Unpublish, picks a preset or writes a note and confirms, **then** the post is `rejected`, disappears from both feeds without a manual refresh, its contacts are hidden from players, and the author gets an "unpublished" notification with the reason.
- An unpublish or reject with an empty reason is rejected by the database.
- A moderator can approve, reject or unpublish a post that has rules flyer images (fixes the existing `validate_community_post_shape` bug).
- **Given** an approved event, **when** the author edits only the description, **then** it stays live and shows "Edited".
- **Given** an approved event, **when** the author changes the date, **then** the app warns before submitting, and afterwards the post is `pending_review`, out of the feed, and in the moderation queue with a moderator notification.
- **Given** a rejected event, **when** the author saves any edit, **then** it returns to `pending_review`.
- A direct client `UPDATE` of content columns by an author fails. Only the edit RPC can change content.
- If the event changed after the author opened the editor (moderator decision, report takedown, another device), the save fails with a "newer version" dialog that offers to load the latest version (`p_expected_updated_at`).
- Closing and reopening the editor always starts from the server's current row: consecutive saves never conflict with the author's own earlier save, and discarded edits do not come back.
- Saved organizer numbers cannot be edited in place, verified or pending. The author can remove them, add others, rename them and pick the main one. These changes keep a live event live; new numbers stay hidden until a moderator verifies them.
- The last verified number of a live event cannot be removed (no remove button in the form, rejected by the database).
- Creating keeps the "Include my number" switch (nothing is locked yet; publish validation requires one number). When editing, the event creator is listed among the organizers under their profile name, with no on/off switch. They can be removed or added back like anyone else; "Remove" only shows when another number can take over. Event page, preview and moderation use the same name; the main organizer keeps its "Main" badge.
- "Renew post" moves the post to the top of "Recently posted". The action is hidden while the post cannot be renewed (no countdown shown). The server rejects ineligible renewals, including from non-authors and banned users.
- Opening Edit lands on the details step with the type and format shown as fixed; a type or format change is rejected by the database.
- Archived posts cannot be revived.

## 7. Non-functional requirements

- Every rule is enforced in Postgres. Client checks only mirror them for UX, using constants such as `COMMUNITY_POST_BUMP_COOLDOWN_H` and `COMMUNITY_POST_MAX_BUMPS`.
- Edits are atomic: the row, divisions and contacts change in one RPC transaction.
- The "Recently posted" sort uses an expression index on `coalesce(bumped_at, published_at)`.
- Cache invalidation uses the `postKeys.all` prefix, and realtime keeps open screens current.

## 8. Out of scope

- Shadow or pending revisions, and an edit-history view.
- Paid or featured placement.
- Changing the default feed ranking.
- Notifying players who saved or contacted an event about edits.
