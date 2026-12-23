# AGENTS.md

Full architecture notes: `CLAUDE.md`. This file is the short version.

## Commands

```bash
npm ci                  # install (Node 22+)
npm run dev             # offline app (Dexie/PWA, no backend) on :5173: the default
npm run dev:cloud       # online version, on the real Neon project
npm run lint            # must stay at zero errors
npm run typecheck       # tsc -b (app, server, configs)
npm test                # vitest: unit tests, plus the agent's server and db/schema.sql on an in-memory Postgres
npm run test:e2e        # playwright on the offline build (first run: npx playwright install chromium)
npm run build && npm run build:cloud   # dist/ (offline PWA) and dist-cloud/ + server/build (what vercel.json deploys)
npx vite landing --port 5191   # the static landing page (no build; any static server will do)
node landing/tools/capture.mjs http://localhost:5174   # re-shoot its screens (iPhone status bar baked in, clock fixed to 16 Dec 2026) into landing/tools/out and rewrite landing/js/entries.js (add `dark` or `light` for one theme); then ffmpeg to WebP in landing/assets/shots: phones 1080 wide q90, small copies `-sm` 640 wide q85, desktop full size q90
```

## Gotchas

- Imports use `@/` for `src/`. Feature code lives in `src/features/<name>/`; shared code in `src/shared/`. ESLint blocks `shared/` importing `features/`/`app/`.
- Never add/subtract/reduce money with raw `+`: use `src/shared/lib/money.ts`.
- Budget membership only via `resolveTransactionBudget` (`src/shared/lib/budgets.ts`).
- Data-layer functions throw; never return `[]` on error. Online, everything is read by one SQL function (`my_data`); never read a list with a plain select (PostgREST 1000-row cap).
- Changes to several rows go through one all-or-nothing data-layer call (an SQL function in the cloud); an Undo reads the query cache, never a render's lists.
- `AppContext` mutations never throw: they toast the error and resolve to `false`. Check the result before closing a form.
- New DB field: `db/schema.sql` (including `put_user_row` and `user_data`; also a script for the live database) + `src/shared/types/database.ts` + `src/shared/data/rows.ts` and `local.ts`.
- Voice agent: tools in `src/agent/`, MCP server in `server/`, served by `api/mcp.js`. `server/build/` is generated; never edit it. The server has no password: it is Neon's `anonymous` role, and only the `agent_*` functions, which check the key, are granted to it.
- Online requests go through `/api/auth` and `/api/data` on our own address (`vercel.json`, Vite's proxy), never straight to Neon: Safari would drop the sign-in cookie. Sign-in passes through `server/auth.ts`, because Neon refuses Vercel's `x-forwarded-host`. No Neon client library; `shared/lib/session.ts` and `neon.ts` are all there is.
- Nothing here may hold a database password or connection string. The Neon address in `vercel.json` is not a secret; the `DATABASE_URL` that `neon env pull` writes to `.env.local` is one. `vercel.json` must stay plain text: Vercel checks it before any setting exists, so a computed address fails the deploy.
- In `db/schema.sql`, functions call `public.signed_in_user()`, never `auth.uid()`: on Neon that is refused at run time.
- CI is pinned to `ubuntu-24.04`: Playwright 1.60 can't install Chromium on 26.04. `e2e/safety.spec.ts` covers ways to lose data; extend it when touching backups or seeding.
- AI uses the owner's own keys from Settings: call models only through `completeJson` in `src/shared/ai/openrouter.ts` (it sends to OpenRouter or Google's OpenAI-style endpoint by `textProvider`/`visionProvider`; pass `use: 'vision'` for photos, never a model id), gate UI on `useAiReady()`, and keep defaults free (OpenRouter, browser dictation, every Gemini switch off).
- Never fall back to another provider: a missing key or model, or a Google failure, is said where the feature is. Google's OpenAI endpoint rejects OpenRouter's `HTTP-Referer`/`X-Title` headers and sends errors as `[{error}]`.
- Gemini (Google AI Studio key, `geminiKey`): dictation in `shared/hooks/geminiVoice.ts`, Decision in `shared/ai/decision.ts` (input parts are `{type:'image',mime_type,data}`, not inlineData), Talk to Pace in `features/assistant/live.ts` + `liveTools.ts`. The Live WebSocket takes the key as `?key=`; audio goes only after `setupComplete`. Mic/speaker PCM lives in `shared/lib/pcm.ts`. Tests drive these with a fake socket and mic (`SocketLike`, `GeminiDeps`, `LiveDeps`).
- `src/features/capture/captureParse.ts` decides when the AI is skipped. If it might be wrong, it must return low confidence; add a test for every phrase you teach it.
- Backups/restore/snapshots live in `src/shared/context/BackupContext.tsx`; a new data-layer function must exist in both `cloud.ts` and `local.ts`.
- The offline build (default) swaps implementations via the `@data-impl` / `@auth-impl` aliases; keep both sides compiling.
- `landing/` is a separate static page: figures written into `index.html` and `js/lib.js` must match the captured sample data, so re-shoot and re-check them together. `main.js` only imports; each scene has a file in `landing/js/`, drawn by the one loop in `lib.js` (`scene`, `job`, `painter`); read element positions in `onLayout`, not while scrolling. Pinned scenes run on `playhead` (the scroll sets the beat, the clock plays it) and demos start through `onSettle` (a visitor who stopped), so nothing is tied to scroll speed. Motion rules: `DESIGN.md` §12. `html.motion` turns the pinned layouts on; check the page without it too (reduced motion, a phone on its side).
- The cloud build copies `landing/` (without `tools/`) into `dist-cloud/welcome/` (`pace-landing-page` in `vite.config.ts`), so it is live at `/welcome/`. Keep its paths relative, keep `welcome/` out of `vercel.json`'s catch-all and in the service worker's `navigateFallbackDenylist`, and keep `/welcome` redirecting to `/welcome/` (relative paths break without the slash). Its link previews use absolute addresses (`og:*`, `assets/og.jpg`). `npx vite preview --port 5192` serves a cloud build to check it.
- Styling: follow `DESIGN.md` (contract + review rubric); semantic tokens from `src/styles/tokens.css` only; primitives from `src/shared/ui/`.
