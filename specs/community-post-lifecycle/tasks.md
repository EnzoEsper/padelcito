# Tasks: Community post lifecycle

- **Spec:** [spec.md](./spec.md)
- **Plan:** [plan.md](./plan.md)

## Tasks

- [x] T1 Migration `20261116231730_community_post_shape_validation_fix` + SQL check: moderator unpublishes a post that has rules images.
- [x] T2 Migration `20261116231734_community_post_lifecycle`: columns, `protect_community_post_fields` rewrite, trusted-write flag, report fix, notification payloads, contacts on approved posts, `update_community_post` RPC + SQL checks.
- [x] T3 Migration `20261116231736_community_post_bump`: `feed_ranked_at`, `bump_community_post`, `nearby_community_posts(p_sort)`, index + SQL checks.
- [x] T4 Regenerated `src/types/database.ts` (formatted with prettier; also picks up the previously missing `event_start_has_time`).
- [x] T5 `use-posts.ts`: `useModeratePost` (reason required), `useUpdatePost` → RPC, `useBumpPost`, `sort` on the feed hooks; `post-lifecycle.ts` + tests.
- [x] T6 `moderation-review.tsx`: Unpublish action, takedown sheet copy, review-reason chip.
- [x] T7 Create-post edit mode (`?editId=`, `create-post-edit.ts`, `edit-post-save.tsx`), entry points in `my-posts.tsx` / `post-detail.tsx`, confirmation before a critical edit.
- [x] T8 Bump UI (`post-author-actions.tsx` on post detail and My posts), "Recently posted" sort chip, "Edited"/"Bumped" labels, moderator link on live posts.
- [x] T9 Notification copy (app + `push` Edge Function) for unpublished and edited/resubmitted/reported.
- [x] T10 Docs: `docs/context/community-posts.md`, `docs/decisions.md`, `ai-architecture-context.md` §10.
- [x] T13 Follow-up: "Renew post" wording, shown only when allowed; edit opens on details with type/format locked (migration `20261117002041_community_post_lock_event_identity`); self-healing edit loader (fixes stuck spinner).
- [x] T14 Fix false "event changed" conflicts: edit sessions keyed per opening (`isEditSessionLoaded`, `useFreshPost`), form cleared on save/discard, "newer version" dialog. Saved organizer numbers are fixed (remove/add only).
- [x] T15 Organizers section (edit): creator listed by profile name with remove / "Add my number" instead of a switch; same name on event page, preview and moderation. Create keeps the switch.
- [ ] T11 Device checks (acceptance criteria in the spec).
- [ ] T12 Developer: redeploy the `push` Edge Function; apply migrations to the remote project.

### Evidence

| Check | Result / evidence |
|---|---|
| `pnpm typecheck` | Passed (2026-11-16) |
| `pnpm lint` | Passed, 0 warnings (2026-11-16) |
| `pnpm test` | 14 suites, 130 tests passed (2026-12-13) |
| SQL checks (`verify.sql`) | 43 checks passed against local DB (2026-12-13) |
| No-op full-patch save keeps an approved post live | Passed (ad hoc psql, 2026-11-16) |
| Migrations applied locally | Yes (`supabase migration up --local`) |
| Remote migrations / Edge Function deploy | Not run |
| Device checklist | Not run |
