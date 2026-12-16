# AI Agents Global Instructions

## 🏆 The Prime Directive

The immutable baseline for this project is `ai-architecture-context.md`. **You must read and internalize `ai-architecture-context.md` before generating or modifying any code.** Deviations from those rules are regressions.

## 🚨 Expo SDK 56 (CRITICAL)

**Expo HAS CHANGED.** You must read the exact versioned docs at `https://docs.expo.dev/versions/v56.0.0/` before writing any frontend code. Do not hallucinate deprecated React Native or Expo Router APIs.

## 🛑 Guardrails & Limitations

1. **No Autonomous Destructive Commands:** Do not autonomously execute `pnpm install`, `supabase db reset`, or `git reset`. Provide the exact commands in markdown blocks for the human developer to run.
2. **Package Manager:** `pnpm` is the ONLY acceptable package manager. Do not generate `npm install` or `yarn add` commands.
3. **No Custom Backends:** Do not generate Express, NestJS, or any custom Node.js backend code. All backend logic is handled natively in PostgreSQL via Supabase (RPCs, Triggers, RLS).

## 🏗️ Architectural Reminders

- **Data Fetching:** Use TanStack Query.
- **Padel-only MVP:** Client flows manage padel matches only — use `PADEL_SPORT_SLUG` / `fetchPadelSport()` from `src/lib/padel-sport.ts`.
- **Security:** RLS is mandatory on every table. Cross-table checks go through `SECURITY DEFINER` helper functions.
- **TypeScript:** Strict mode is on. No `any`. No non-null assertions (`!`).
- **Maps & Places:** Read `docs/places-setup.md`. Edge Functions `places-search`, `push`, and `verify-phone` are the only allowed custom backend surfaces (Google Places key proxy; Expo push delivery proxy; Bird OTP verification proxy). Discover map reads coords from `nearby_matches` — never call Places on Discover. Push setup: `docs/push-setup.md`.

## ⚡ Token-Efficient Context & Memory Protocol

To minimize token waste across sessions and agents (Claude, Gemini, Codex, Cursor):

1. **On-Demand Domain Context (`docs/context/`):** After reading `ai-architecture-context.md` (§1–§7 core rules + §8–§13 summary index), load **only** the domain module relevant to the current task:
   - Matches & roster lifecycle (§8): `docs/context/matches-lifecycle.md`
   - Trust, notifications, push & ratings (§9): `docs/context/trust-notifications-ratings.md`
   - Community posts, divisions, contacts & moderation (§10): `docs/context/community-posts.md` (plus `docs/event-types.md` when touching event taxonomy)
   - Location, Google Places & Discover map (§12–§13): `docs/context/location-places-discover.md`
2. **Active Feature Continuity (`specs/<feature-slug>/`):** When resuming work on an in-progress feature (e.g., `specs/community-event-refinement/`), read `spec.md`, `plan.md`, and `tasks.md` first instead of scanning the entire codebase or migration history.
3. **Never Read Generated Files in Full:** Do not read `src/types/database.ts` (77 KB+) or scan all 66 SQL migrations sequentially; use `grep` / targeted symbol searches and read only the matching line ranges.
4. **Structural Graph & Cross-Agent Handoffs (MCP):**
   - If **GitNexus** MCP is available, query symbol callers/callees and blast-radius impact before reading large screen or hook files.
   - Keep durable product/architecture truth in `specs/<feature-slug>/`, `docs/decisions.md`, and `ai-architecture-context.md`. If **Engram** MCP is active, use it strictly for tactical session handoffs between agents.

## Incremental Spec-Driven Development

This repository adopts SDD incrementally for new user-facing features and changes with meaningful product, data, security, or cross-screen impact. Do not backfill specifications for existing app areas.

- Read `.specify/memory/constitution.md` and the relevant existing sources it links to before proposing a feature. `ai-architecture-context.md` remains the canonical baseline; this Constitution indexes and operationalizes that baseline rather than replacing or copying it.
- Keep each feature's working artifacts together in `specs/<feature-slug>/`: `spec.md`, `plan.md`, and `tasks.md`, using `.specify/templates/`. Do not create or update a feature spec for unrelated maintenance unless it materially changes a product or system contract.
- Follow **Specify → Clarify → Plan → Tasks → Implement → Verify/Converge**. Record user outcomes and acceptance criteria first; resolve material ambiguity before committing to a plan; plan against the current code and existing docs; make tasks small and verifiable; implement only within the agreed scope; then record verification evidence, deviations, and any durable decisions.
- Preserve existing conventions and the architecture documented in `ai-architecture-context.md`, `ARCHITECTURE.md`, `docs/decisions.md`, `DESIGN.md`, setup guides, control checklists, migrations, and code. Link to those sources instead of duplicating them. Update a canonical doc only when the feature changes a durable contract.
- Use the project's existing checks: `pnpm typecheck`, `pnpm lint`, and `pnpm test`, selecting relevant checks for the change and recording any not run. There is currently no checked-in GitHub Actions workflow; do not imply CI ran. Manual, device, Supabase, and EAS checks must be called out when applicable.
- Never treat an artifact's presence as approval to expand scope. Follow the user's authorization and existing guardrails before changing functional code, data, configuration, or running destructive commands.

<!-- gitnexus:start -->
# GitNexus — Code Intelligence

This project is indexed by GitNexus as **padelcito** (6240 symbols, 13470 relationships, 397 execution flows).

> Index stale? Run `node .gitnexus/run.cjs analyze --index-only` from the project root — it auto-selects an available runner. No `.gitnexus/run.cjs` yet? Bootstrap with `npx`, `bunx`, or `pnpm dlx` — e.g. `bunx gitnexus@latest analyze` (npm 11 npx crash; #1939).

## Always Do

- **MUST run impact before editing.** Use `impact({target: "symbolName", direction: "upstream"})` or `node .gitnexus/run.cjs impact "symbolName" --direction upstream --repo .`; report callers, processes, and risk. Never substitute grep for graph analysis.
- **MUST analyze graph changes before committing.** Use `detect_changes({scope: "all"})` (MCP) or `node .gitnexus/run.cjs detect-changes --scope all --repo .` (CLI fallback). `partial: true` or `truncated: true` is not a clean check — a zero means unseen, not unaffected; re-run it. For regression review: `detect_changes({scope: "compare", base_ref: "main"})` or `node .gitnexus/run.cjs detect-changes --scope compare --base-ref "main" --repo .`.
- MUST warn on HIGH/CRITICAL `risk` pre-edit; never use `riskSharedAxes` to waive a HIGH/CRITICAL `risk` warning. Compare File/symbol: MCP File omits axes; Graph-RAG expands File.
- **MUST treat `risk: UNKNOWN` as unresolved, not as low.** An empty caller set is not evidence the symbol is unused — it can also mean the callers are not resolvable by the index (plain-object property access, dynamic dispatch, cross-language calls). `impact` pairs `UNKNOWN` with a `riskNote` saying so. Confirm with a text search before treating the symbol as safe to change or delete; do not proceed on the strength of a zero.
- **MUST use `query({search_query: "concept"})` for concepts/flows, `context({name: "symbolName"})` for a named symbol, or `impact` for blast radius, on read-only callers, dependencies, imports, or execution flow.** Graph first; text search only for empty/`UNKNOWN`/literals.
- For security review, `explain({target: "fileOrSymbol"})` lists taint findings (source→sink flows; needs `analyze --pdg`).

## Never Do

- NEVER edit a function, class, or method before MCP/CLI impact analysis.
- NEVER ignore HIGH or CRITICAL risk warnings from impact analysis, and never read `UNKNOWN` as an all-clear — it means the walk could not answer, which is the one verdict that requires confirming by other means.
- NEVER rename symbols with find-and-replace — use `rename` which understands the call graph.
- NEVER commit before MCP/CLI graph change analysis.

## Resources

| Resource | Use for |
| --- | --- |
| `gitnexus://repo/padelcito/context` | Codebase overview, check index freshness |
| `gitnexus://repo/padelcito/clusters` | All functional areas |
| `gitnexus://repo/padelcito/processes` | All execution flows |
| `gitnexus://repo/padelcito/process/{name}` | Step-by-step execution trace |

## CLI

| Task | Read this skill file |
| --- | --- |
| Understand architecture / "How does X work?" | `.claude/skills/gitnexus-exploring/SKILL.md` |
| Blast radius / "What breaks if I change X?" | `.claude/skills/gitnexus-impact-analysis/SKILL.md` |
| Trace bugs / "Why is X failing?" | `.claude/skills/gitnexus-debugging/SKILL.md` |
| Rename / extract / split / refactor | `.claude/skills/gitnexus-refactoring/SKILL.md` |
| Tools, resources, schema reference | `.claude/skills/gitnexus-guide/SKILL.md` |
| Index, status, clean, wiki CLI commands | `.claude/skills/gitnexus-cli/SKILL.md` |

<!-- gitnexus:end -->
