# Tasks: Community event refinement

- **Spec:** [spec.md](./spec.md)
- **Plan:** [plan.md](./plan.md)

## Tasks

- [x] T1 [AC: quick publish] Migration `20261113024006_community_event_refinement.sql` (date-only flag, contact RPCs, division duplicate check).
- [x] T2 [AC: invalid form] Field-level validation (`create-post-validation.ts`) and form state with per-field errors (`use-create-post-form.ts`).
- [x] T3 [AC: categories] `division-validation.ts` and the category editor warnings.
- [x] T4 [AC: organizer numbers] Organizer draft model and compact contact fields.
- [x] T5 [AC: quick publish] Step 1 without accordions, step 2 essentials + optional sections, date-only schedule fields.
- [x] T6 [AC: quick publish] Navigation fixes: Change uses back, session-keyed reset, no reset before leaving, dark navigator backgrounds, exit guard only on the first step.
- [x] T7 [AC: quick publish] Preview step with feed card / event page toggle and organizer visibility.
- [x] T8 [AC: quick publish] Event card, event page and organizer section redesign; `post-detail.tsx` on the shared content component.
- [x] T9 [AC: moderation] Queue redesign and `moderation-review.tsx`.
- [x] T10 Docs: `docs/event-types.md`, `docs/decisions.md`, `ai-architecture-context.md` §10.
- [ ] T11 Developer: apply the migration locally and regenerate `src/types/database.ts`.
- [ ] T12 Device checks below.

## Verification and convergence

- [x] Run relevant existing automated checks; record exact results below.
- [ ] Complete applicable manual/device/backend checks; state anything unavailable or not run.
- [ ] Confirm each acceptance criterion and document any approved deviation.
- [x] Update durable project docs / `docs/decisions.md` only if a lasting contract changed.

### Device checklist (EAS dev client, Android and iOS)

1. Create each of the five types with essentials only. No white flash on Change, between steps, or after submit.
2. Press Preview event with empty title, date, location, categories and an invalid organizer number: each message sits under its field; the first is scrolled into view.
3. Add Men 5th–7th, then Men 7th: overlap warning with "Add anyway". Add an identical category: blocked.
4. Date-only event: no time on the card, event page, moderation queue and WhatsApp message. Add a start time and an end and check both.
5. Organizers: own number only; own + extra; extra only; switch the main organizer.
6. Leave the flow from step 1 with data entered (button and Android back): discard prompt. Step back from step 2 or 3: no prompt, data kept.
7. Moderator: blocked Approve explains why and scrolls to the numbers; confirm a number and approve; reject with a preset; on a published post confirm and remove an extra number; try to unconfirm the last confirmed number (refused).
8. Signed-out or other player: only confirmed numbers are visible on a published event.

### Evidence

| Check | Result / evidence |
|---|---|
| `pnpm test` | 9 suites, 91 tests passed (2026-11-13) |
| `pnpm lint` | Passed, 0 warnings (2026-11-13) |
| `pnpm typecheck` | Fails only on the new column and RPC until types are regenerated; clean when checked against types that include `event_start_has_time` and `remove_community_post_contact` (2026-11-13) |
| Migration applied locally | Not run (developer step) |
| Device checklist | Not run |

### Deviations and follow-ups

- The legacy unused `post-event-details-fields.tsx` was deleted.
- The registration deadline is now a day without a time.
- Follow-up (not in scope): editing a submitted post; returning to the screen the flow was opened from after submitting from "My posts".
