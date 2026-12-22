# Progress

What is built is described in `README.md` (features) and `CLAUDE.md` (how it works). The full
build log up to 2026-12-20 is in git: `git show 91d6cc9:PROGRESS.md`.

## Now: cleanup from the code audit (2026-12-22)

Done:
- Unused code, files, images and the `@neon/env` package removed; no feature changed.
- Raw design research removed; its conclusions are in `design-research/SYNTHESIS.md` and `DESIGN.md`.
- The audit's bugs fixed, with tests. The database half is in `db/schema.sql` and `db/2026-12-safer-changes.sql`; the published code works before and after that script.

Next, in this order:
1. Once the script has been run on the live database: merge the branch `after-safer-changes-sql` (deleting 100+ entries and Tidy up as one all-or-nothing call; it needs the script's functions).
2. Merge the low-risk duplicates: grouping and totals, AI network calls, voice agent input types, `Input.tsx` wrappers, `cn.ts`, route wrappers.
3. Add tests for Budgets, Goals, the income PIN and the online data code, then merge the riskier duplicates (offline database rows, theme colours, PIN forms).

Waiting on the owner:
- Run `db/2026-12-safer-changes.sql` in Neon's SQL Editor, then "Refresh schema cache" on the Data API page.
- Has `db/2026-12-agent-sign-in.sql` been run on the live database? If so, it, its test and its README mention can go.
- Is email sign-up turned off in Neon?

## Later

- Going online: check the sign-in cookie on an iPhone, an email code arriving, and the agent in Claude; then tune the tool descriptions from what goes wrong by voice. If Claude's voice mode isn't good enough, build a custom agent against the same server.
- AI: try each feature with real keys, and pick a better free model if `openrouter/free` is uneven. PDF and Excel statements (needs a package). Streaming replies.
- Landing: check that `/welcome` redirects to `/welcome/` and that a shared link shows the `og.jpg` preview.
- Weekly check-in as a notification (needs push or email).
- Decide the offline build's future: separate product, or offline cache of the online app.

## Decisions

- Kept the React + Vite SPA (no Next.js). Postgres on Neon, not Supabase (owner's choice, 2026-12-14). Kept the offline build for now.
- Money: `numeric(14,2)` in the DB, integer cents in client math.
- Code-based TanStack Router (no file-based codegen plugin).
- Design direction A "Instrument" (owner's choice, 2026-12-10).
- AI runs on the user's own keys, with free defaults; no AI on the server.
- No MCP elicitation (forms in the middle of a call): it needs a screen, which is wrong for voice.
