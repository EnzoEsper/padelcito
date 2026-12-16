# Implementation plan: Community event refinement

- **Spec:** [spec.md](./spec.md)
- **Status:** Implementing

## Current-state findings

- **White flash on Change:** `details.tsx` pushed `/(app)/create-post`, mounting a second type screen whose mount effect reset the form; `details` then rendered `null` and redirected. Neither Stack nor the Tabs navigator set a background colour.
- **Flash after submit:** `create-post-publish.tsx` reset the form before the success dialog, so `review.tsx` redirected to the type step behind the dialog.
- **Misplaced errors:** validation returned the first failure per section and each section rendered it at its end (below Location for dates, below Match rules for categories). The date defaulted to today, so "required" never read as empty.
- **Discard prompt:** the `beforeRemove` guard fired when stepping back between steps even though the form lives in a provider and nothing is lost.
- **Contacts:** `set_community_post_contact_confirmed` has no status restriction, but the client only offered it while `pending_review`; the author's OTP-verified number still needed a manual moderator confirmation, which is why Approve started locked.
- **Divisions:** no duplicate or overlap check on client or server.

## Proposed approach

Keep the three-step stack and the provider-held form. Replace section-level validation with a field-level error map, make the date nullable and the time opt-in, model organizer contacts as "author switch + extras + main key", add a pure category-conflict module, and move moderation decisions to a dedicated screen that reuses the shared event page body.

## Expected changes

| Area | Expected files/systems | Reason |
|---|---|---|
| Client routes | `app/(app)/create-post/{_layout,index,details,review}.tsx`, `app/(app)/moderation.tsx`, new `app/(app)/moderation-review.tsx`, `app/(app)/post-detail.tsx`, `app/_layout.tsx`, `app/(app)/_layout.tsx` | Flow fixes, new review screen, navigator backgrounds |
| Form logic | `create-post-validation.ts`, `use-create-post-form.ts`, `create-post-organizers.ts`, new `division-validation.ts`, new `create-post-form-utils.ts`, `create-post-form-context.tsx` | Field errors, date-only, contacts model, conflicts |
| Form UI | `post-type-format-step.tsx`, `post-schedule-fields.tsx`, `post-categories-fields.tsx`, `post-contact-fields.tsx`, `post-price-registration-fields.tsx`, `post-more-details-fields.tsx`, `components/{form-field,date-time-sheet-picker,collapsible-form-section,create-post-step-header}.tsx` | Redesign |
| Display | `post-display.ts`, `components/{post-summary-card,post-detail-content,post-event-detail-sections,post-contacts-detail-section}.tsx`, `post-whatsapp.ts` | Card/page redesign, date-only formatting |
| Shared | `src/features/location/location-field.tsx` | Optional inline `error` prop |
| Database | `supabase/migrations/20261113024006_community_event_refinement.sql`, regenerated `src/types/database.ts` | Column, RPC changes |
| Docs | `docs/event-types.md`, `docs/decisions.md`, `ai-architecture-context.md` §10 | Changed contracts |

## Data, security, and lifecycle

- `community_posts.event_start_has_time boolean not null default true`; the registration-deadline check accepts any moment of the event day for date-only events.
- `set_community_post_contacts` confirms the author's number when the profile is OTP-verified (`confirmed_by` stays null to mark self-verification) and still preserves moderator confirmations by phone.
- `set_community_post_contact_confirmed` refuses to unconfirm the last confirmed contact of an approved post.
- New `remove_community_post_contact(uuid)`: SECURITY DEFINER, moderator-only, granted to `authenticated`; keeps at least one contact and, on approved posts, one confirmed contact; re-compacts positions.
- `set_community_post_divisions` rejects identical rows and reports bounds errors with clear messages. Overlaps stay allowed.
- The contacts SELECT policy is unchanged: players read confirmed rows of approved posts only.
- Cache: the new remove mutation invalidates the same post keys as confirm. Rows cached before the migration lack the new flag and are treated as timed (`postHasEventTime`).

## Risks, dependencies, and open decisions

- Typecheck depends on regenerating `src/types/database.ts` after applying the migration (developer step).
- Date-only storage uses the organizer's local midnight (see spec assumptions).

## Verification plan

- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm test`
- [ ] Apply migration locally and regenerate types
- [ ] Device checklist in `tasks.md`

## Alternatives considered

- **Require every number to be verified before approval / drop unverified numbers on approval:** rejected by the product owner in favour of hide-and-verify-later.
- **Block all category overlaps:** rejected; some tournaments run overlapping brackets on purpose.
- **Inline moderation on queue cards:** rejected in favour of a dedicated review screen.
