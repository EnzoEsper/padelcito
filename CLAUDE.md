# Claude AI Context & Instructions

Read `@AGENTS.md` and `ai-architecture-context.md` before proceeding.

## On-Demand Domain Context

Load only the domain file in `docs/context/` that applies to the current task:
- **Matches & Roster (§8):** `docs/context/matches-lifecycle.md`
- **Trust, Notifications, Push & Ratings (§9):** `docs/context/trust-notifications-ratings.md` (setup: `docs/push-setup.md`)
- **Community Events, Contacts & Moderation (§10):** `docs/context/community-posts.md` and `docs/event-types.md`
- **Location, Places & Discover Map (§12–§13):** `docs/context/location-places-discover.md` (setup: `docs/places-setup.md`, checklist: `docs/m4-control-checklist.md`)

Never read `src/types/database.ts` in full — grep for table/RPC names and read targeted line ranges.

## Claude-Specific Database Workflow

1. **Migrations First:** If asked to modify the database schema, ALWAYS write a new Supabase migration (`supabase migration new <name>`). Do not provide raw SQL to run in a UI.
2. **Type Syncing:** Immediately after writing a migration, you MUST remind the developer to run `npx supabase gen types typescript --local > src/types/database.ts`.
3. **Read-Only States:** Remind the developer that `tournament_standings` and profile aggregates (`rating_avg`, `rating_count`, `reliability_score`, `penalty_count`, `commitment_count`) are trigger-maintained. Never attempt to write to them from the client code.

## Incremental SDD

For a new feature or material behavior/data/security change, follow the feature workflow in `AGENTS.md`. Read `.specify/memory/constitution.md` and the linked current architecture and operational docs. Keep `spec.md`, `plan.md`, and `tasks.md` in `specs/<feature-slug>/`; clarify material open questions before implementation. This workflow supplements the existing project rules and does not authorize scope expansion.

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
