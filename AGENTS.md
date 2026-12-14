# AGENTS.md

Full architecture notes: `CLAUDE.md`. This file is the short version.

## Commands

```bash
npm ci                        # install (Node 22+)
npm run dev                   # offline app (Dexie/PWA, no backend) on :5173: the default
npm run dev:cloud             # Supabase build (needs VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY)
npm run lint                  # must stay at zero errors
npm run typecheck             # tsc -b (src only)
npm run typecheck:functions   # deno check of supabase/functions (via npx)
npm test                      # vitest unit tests
npm run test:e2e              # playwright on the offline build (first run: npx playwright install chromium)
npm run build && npm run build:cloud   # dist/ (offline PWA) and dist-cloud/ (what vercel.json deploys)
npm run agent:test            # voice agent server + migrations on an in-memory Postgres
```

## Gotchas

- Imports use `@/` for `src/`. Feature code lives in `src/features/<name>/`; shared code in `src/shared/`. ESLint blocks `shared/` importing `features/`/`app/`.
- Never add/subtract/reduce money with raw `+`: use `src/shared/lib/money.ts`.
- Budget membership only via `resolveTransactionBudget` (`src/shared/lib/budgets.ts`).
- Data-layer functions throw; never return `[]` on error. Online, everything is read by one SQL function (`my_data`); never read a list with a plain select (PostgREST 1000-row cap).
- Changes to several rows go through one all-or-nothing data-layer call (an SQL function in the cloud); an Undo reads the query cache, never a render's lists.
- `AppContext` mutations never throw: they toast the error and resolve to `false`. Check the result before closing a form.
- New DB field: migration (including `put_user_row`) + `src/shared/types/database.ts` (`npm run db:types`) + `src/shared/data/rows.ts` and `local.ts`.
- Voice agent: tools in `src/agent/`, bundled into `supabase/functions/pace-mcp/core.js`, and `server.ts` into `server.js`, by `npm run agent:build` (git-ignored, never edit). Run `npm run agent:test` after touching either, or the migrations.
- Schema changes go in a new file in `supabase/migrations/`; never edit an applied one.
- CI is pinned to `ubuntu-24.04`: Playwright 1.60 can't install Chromium on 26.04. `e2e/safety.spec.ts` covers ways to lose data; extend it when touching backups or seeding.
- Edge functions: pinned `npm:` imports; models named only in `supabase/functions/_shared/llm.ts` (defaults must stay free-tier). Deno rejects npm versions younger than 24 h.
- AI uses the owner's own keys from Settings: call models only through `completeJson` in `src/shared/ai/openrouter.ts`, gate UI on `useAiReady()`, and keep defaults free. Cloud-only endpoints go through `src/shared/ai/edgeFunction.ts` (it loads Supabase: never import it from offline code).
- `src/features/capture/captureParse.ts` decides when the AI is skipped. If it might be wrong, it must return low confidence; add a test for every phrase you teach it.
- Backups/restore/snapshots live in `src/shared/context/BackupContext.tsx`; a new data-layer function must exist in both `cloud.ts` and `local.ts`.
- The offline build (default) swaps implementations via the `@data-impl` / `@auth-impl` / `@ai-impl` aliases; keep both sides compiling.
- Styling: follow `DESIGN.md` (contract + review rubric); semantic tokens from `src/styles/tokens.css` only; primitives from `src/shared/ui/`.
