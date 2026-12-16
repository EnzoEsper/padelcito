# Tasks: Moderation queue for unverified organizer numbers

- **Spec:** [spec.md](./spec.md)
- **Plan:** [plan.md](./plan.md)

## Tasks

- [x] T1 Migration: partial index `idx_community_post_contacts_unconfirmed`.
- [x] T2 `countUnconfirmedContacts` / `formatUnconfirmedContactsLabel` in `post-display.ts` + tests.
- [x] T3 `useUnconfirmedContactsQueue` + `postKeys.moderationUnconfirmedContacts`.
- [x] T4 `moderation.tsx` Numbers tab; `moderation-review.tsx` bar message.
- [x] T5 Docs: `docs/context/community-posts.md`.
- [ ] T6 Developer: apply the migration locally, regenerate types, `EXPLAIN ANALYZE` the semi-join.
- [ ] T7 Device checks (acceptance criteria in spec).

### Evidence

| Check | Result / evidence |
|---|---|
| `pnpm typecheck` | Passed (2026-11-15) |
| `pnpm lint` | Passed, 0 warnings (2026-11-15) |
| `pnpm test` | 9 suites, 93 tests passed (2026-11-15) |
| Migration applied locally | Not run (developer step) |
| Device checklist | Not run |
