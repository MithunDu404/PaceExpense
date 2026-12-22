# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Commands

```bash
npm run dev            # the offline app (Dexie, PWA) on 5173; dev:cloud for the online one
npm run build          # tsc -b + offline build into dist/; build:cloud → dist-cloud/ and the agent's server. Both are PWAs
npm run lint           # eslint (whole repo); clean, keep it at zero
npm run typecheck      # tsc -b (src, server and the configs)
npm test               # vitest: src and server, the database included (db/schema.sql on an in-memory Postgres, PGlite)
npm run test:e2e       # playwright against the offline build (no secrets needed)
npm run agent:build    # bundle server/ and src/agent into server/build/mcp.js (git-ignored)
```

CI (`.github/workflows/ci.yml`) runs lint, typecheck, unit tests, both builds and Playwright.

## Environment

There is nothing to set, here or on Vercel. Neon's address is written out in `vercel.json` (its `/api/data` rewrite);
`server/neon.ts` reads it from there, works out the sign-in one, and gives both to the functions
in `api/` and to Vite's proxy, so `npm run dev:cloud` works on the real data.
They are not secrets. Keep that file plain: Vercel checks it before any setting or code exists, so a `vercel.ts` that computes
them fails the deploy. No code here reads a database password; keep it so. (`neon env pull` writes `DATABASE_URL` to the
git-ignored `.env.local`. That is for the `neon` tool and you; never print it, and never give it to Vercel.)

## Architecture

**Stack:** React 19, TypeScript (strict, with `noUnusedLocals` / `noUnusedParameters`),
Tailwind CSS v4 via `@tailwindcss/vite`, Vite 7, TanStack Router (code-based routes),
TanStack Query, Zod, date-fns for date math (plain `yyyy-MM-dd` arithmetic from `shared/lib/days.ts` wherever it runs once per entry). Imports use `@/`
for `src/`.

### Folder structure

- `src/app/`: shell. `router.ts` (route tree), `routes.tsx` (route components), `paths.ts`
  (`PAGE_PATHS`, `useGoToPage`), `Layout`, toasts, PWA prompts.
- `src/features/<feature>/`: everything specific to one feature (pages, components, parser).
  A page may compose another feature's component (the dashboard renders `TransactionModal`;
  `Layout` renders `AddSheet` and `QuickCapture`); anything non-UI that two features need moves to `shared/`.
  ESLint enforces the direction: `shared/` never imports `features/` or `app/`, and
  `features/` never import `app/`.
- `src/shared/`: `ui/` primitives, `context/` providers, `data/` data layer, `lib/` (money,
  budgets, currency, session, neon), `hooks/`, `ai/`, `types/`.
- `src/agent/`, `server/`, `api/`: the voice agent's tools, its MCP server with the way to Neon's sign-in, and the Vercel functions that serve them.
- `db/schema.sql`: the whole online database (the dated scripts beside it bring a live one up to it). `vercel.json`: hosting, and the forwarding to Neon.
- The **offline build is the default** (single user, data in IndexedDB, no backend; the
  owner runs it that way for now). Build-mode aliases `@data-impl`, `@auth-impl`
  (vite.config.ts and tsconfig.app.json) swap Neon for Dexie / local auth in
  `--mode offline`; the cloud build (`dev:cloud`, `build:cloud`) must keep compiling.

### Data flow

- `AuthContext` (`src/shared/context/AuthContext.tsx`) wraps auth: `user`, `isLoading`, `isOffline`. No connection is never
  treated as signed out. Sign-out is for this device only. `user` keeps its identity through token refreshes.
- `AppContext` (`src/shared/context/AppContext.tsx`) is the single source of truth for
  transactions, categories, budgets, goals and settings. One `load` query reads all of it
  (`DataLayer.loadUserData`) and fills a cache entry per list (keys `[entity, userId]`). Mutations persist
  first, then update the query cache (including dependent entities: deleting a budget clears
  `budgetId` on its transactions, deleting a category clears it on goals and takes it out of budgets). They never throw:
  a failure shows an error toast and the mutation resolves to `false`, so callers only
  decide whether to close their form. A change to several rows is one data-layer call that applies fully or not at all
  (`addTransactions`, `saveTransactions`, `deleteTransactions`, `addBudgets`, `deleteCategory(id, moveTo)`, `saveCycleStart`, `restoreUserData`).
  Anything kept for later (an Undo) must read the query cache, not its render's lists. Forms make an entry's id when they open,
  so saving again after a lost reply can't add it twice. Saving an edit fails when the entry was deleted meanwhile, instead of bringing it back. `loadError` (nothing to show) drives the retry screen in `Layout`;
  `reloadError` (older data is still shown) a thin notice; `isCurrent` is false while only the device's saved copy is shown.
  Toasts are added here but kept in their own context (`useToasts`), so one coming or going redraws nothing else.
  Every change tells other open tabs (`BroadcastChannel`) to reload, so none writes stale data over a backup.
  Adding or deleting a transaction toasts with an **Undo** action (`Toast.action`) instead
  of asking first; callers that report by themselves pass `{ quiet: true }`.
- `BackupContext` (`src/shared/context/BackupContext.tsx`, inside `AppProvider`) protects data
  that lives only in this browser. Everything it keeps is per user id, since several accounts may share a browser
  (`App` keys the providers on it):
  - It remembers the last backup (`localStorage` `pace-last-backup`: time plus a `fingerprint`
    of the data) and works out `due` (`shared/lib/backup.ts`, tested): 5+ entries and never
    backed up, or a week old and changed since. Home shows the reminder in the offline build.
  - "Back up now" writes the automatic file if one is connected, opens the share sheet on
    touch devices (so the file can go to Drive) and downloads otherwise.
  - Automatic file (desktop Chromium, File System Access): the user picks a file once. Its
    handle lives in the separate `pace_backups` Dexie database (`shared/data/backupStore.ts`),
    and the file is rewritten 2 s after the data settles. After a reload the browser may need
    an "Allow" (Home and Settings show it). It is never written while a load has failed, the server
    hasn't answered yet (`isCurrent`) or the app is empty, and a chosen file that holds entries the app doesn't is left alone unless confirmed.
  - Snapshots, in the same database: one a day, and one before every restore, import, clear
    or reset; the last 10 are kept. Those actions toast **Undo**, which restores the snapshot.
  - It calls `navigator.storage.persist()` once there is data.
  - Restore either replaces everything through `DataLayer.restoreUserData` (all or nothing: one Dexie
    transaction, ids kept, `createdAt` stamped in order) or merges (`mergeBackup`: categories matched by
    name, rows matched by id, so adding a file twice adds nothing). `validateBackup` reads v1 and v2 files.
  Categories, budgets and goals still confirm before deleting because their deletes cascade.
- `watchChanges` (data layer) reloads the app when the voice agent or another device changed something:
  when the tab comes back into view, and every 20 s while it is in use. It stops after 10 idle minutes, so an open tab doesn't
  keep Neon's free database awake. Offline it does nothing.
- `src/shared/data/cloud.ts` holds every online query; `rows.ts` is the **only** place snake_case
  columns map to camelCase app types; `local.ts` is the Dexie twin behind the same
  `DataLayer` interface. Adding a field means editing the type in `src/shared/types/index.ts`,
  `db/schema.sql` (and the live database), `database.ts`, and both mappers in both layers. Entries travel online as one list per column, so a new one also goes into `user_data` and `toTransactions`.
- Data functions throw `DataError`; never return `[]` on error. Read lists through an SQL function that returns
  one JSON value, as `my_data` does: PostgREST silently caps a plain select at max-rows (1000 by default).
- Online, `data_revisions` holds a number per user that triggers move with every change. `my_data(p_known)` (and
  `agent_snapshot`, both through `user_data`) sends only that number back when the reader is still current, so coming
  back to the tab is one tiny request. A new table the app reads needs those three triggers and a line in `user_data`.
- Neon, without any client library: `shared/lib/session.ts` signs in through Neon Auth (Better Auth) at `/api/auth` and keeps the
  15-minute data token; `shared/lib/neon.ts` speaks PostgREST to the Data API at `/api/data`. Both go through our own address
  (`vercel.json`; Vite's proxy in dev), because Safari drops the sign-in cookie when it comes from another site.
  Data is a plain rewrite. Sign-in goes through `server/auth.ts`, since Vercel adds `x-forwarded-host` and Neon Auth then refuses (INVALID_HOSTNAME).
  `checkUser` throws when the server can't be reached; only an answer of "nobody" signs someone out.
- The online app opens from a copy of the last data on this device (`shared/data/savedCopy.ts`, Cache storage) and the
  user in `localStorage` `pace-user`, then checks with the server. Signing out removes both. Raise its `VERSION` when `UserData` changes.
- `loadUserData` seeds 15 default categories and settings behind a keyed in-flight
  promise guard (StrictMode double-mount used to race two seeds); preserve that guard. It seeds
  categories only on a first run (no settings row) or when there are none, so deleted defaults stay deleted.

### Money

DB amounts are `numeric(14,2)`. Never `+`/`-`/`reduce` raw amounts: use `sumMoney`,
`addMoney`, `subtractMoney`, `roundMoney` from `src/shared/lib/money.ts` (integer cents).
The data layer rounds on write. `Transaction.currency` (ISO code) is stamped from settings
on create; null in the DB means "the user's settings currency".

### Routing

Path-based routes: `/`, `/transactions`, `/analytics`, `/budgets`, `/goals`, `/categories`,
`/settings`. `/budgets` and `/goals` both render `PlansPage` (tab shell, titled "Plan").
Navigation is Home / Spend / + / Plan / Insights (bottom bar on mobile, sidebar on desktop
with Categories and Settings below); on mobile Categories, Settings, theme, income lock and
sign-out live in the account sheet behind the header avatar. The header is mobile-only; on
desktop the hide-amounts eye sits in the sidebar footer. `n` opens `AddSheet` and `/`
opens Ask Pace anywhere.
Spend filters (type, category, period, sort) sit behind one Filters button and show as removable
chips; their totals show only while filtering. Transaction, budget, goal and category rows open their edit sheet on tap; delete lives in
that sheet (a finger can also swipe a Spend row left to delete it with Undo, `useSwipeAction`; pointer devices get hover edit/delete).
Rows show the category and marks for a note or tags, not their text. Home shows at most two notices (actions first). Form sheets have no
Cancel button: the ×, Escape, the backdrop and a drag down already close them.
`/transactions` takes `?category=&month=` and `/analytics` takes `?month=`, validated in
`shared/lib/searchParams.ts` (Insights category rows deep-link into a filtered Spend). Pages are lazy (`app/pages.ts`): the
one being opened loads beside the data, the rest once the app is idle. Old `/#page` links are
rewritten by `migrateLegacyHashUrl` in `main.tsx`. `vercel.json` rewrites all other paths to
`index.html`.

The router only mounts for a signed-in user. Confirming an email and resetting a password use codes typed into
`AuthPage`, never links. A page that
throws shows `PageCrash` in its place, and `SheetGuard` contains the app-wide sheets (`app/CrashScreen.tsx`).

### Budget resolution

A transaction's budget is not a plain foreign key. `resolveTransactionBudget()`
(`src/shared/lib/budgets.ts`): an explicit `budgetId` wins, otherwise the first budget (in
creation order, which is why budgets load ordered by `created_at`) whose `categoryIds`
contains the category *and* whose timeline contains the date. Income never auto-resolves.
Use this helper rather than re-deriving the rule.

### Pay cycle (budgeting month)

`settings.cycleStartDay` (1–28, `cycle_start_day` in the DB) is the day the budgeting month
starts; 1 means calendar months. `src/shared/lib/cycle.ts` owns the maths: a period key is the
`yyyy-MM` of the month the period *starts* in (`periodOf`, `periodBounds`, `inPeriod`,
`dayOfPeriod`, `periodLabel`, which prints `25 Nov – 24 Dec` for pay cycles). Monthly budgets,
Home's pace, Insights, Spend's month presets and `?month=` all follow it, so
`budgetInterval` / `resolveTransactionBudget` / the insights functions take `startDay` as a
required argument. Change the day only through
`AppContext.setCycleStartDay`: it re-keys monthly budgets by `periodShift` so this month's
budgets stay this month's.

### Income PIN

`settings.incomePinEnabled` + `incomePinHash` (hashed in `src/shared/lib/security.ts`) gate
income visibility. `AppContext` remembers an unlock only for the current user + PIN hash, so
changing either re-locks without an effect. Masking renders exclusively through
`<Money masked />`; don't invent a second masking treatment. Separately, the header eye
toggles `amountsHidden` (AppContext, per device in `localStorage` `pace-hide-amounts`),
which makes every `<Money>` render masked.

### Key hooks

`src/shared/hooks/useData.ts`: `useFormatCurrency` (masked with the header eye; `{ always: true }` for a figure
being typed or approved), `useFilteredTransactions`. Plus
`useCategoryCodes` (two-letter fallback codes for category marks), `useTween`, `useKeyboardInset` (how much the
on-screen keyboard covers; `Sheet` uses it to sit above the keyboard), `useToday` (today
at midnight; rolls over at midnight and on refocus, so use it instead of `new Date()` in
renders), `usePresence` (keeps something mounted through its exit animation), and `usePaceModel` (`features/dashboard`: this
month's budgets, pace, envelopes and recent rows for Home). Pace counts only spending that
resolves to this month's budgets; bills outside budgets are reported separately. Derive
from these rather than recomputing in components.
`shared/lib/insights.ts` (pure, tested) holds the Insights maths: same-day month comparison
(this month to today vs the same days last month), category ranks, the Monday-to-today weekly
check-in, `lastWeekReview`, month wrap, and `notes()`, which only speaks past a threshold (a
category ≥25% and ≥500 ahead, a budget projected >5% over from day 5, one entry ≥30% of the
month). Home shows at most a budget heading over (from `notes`), the last month's wrap on
days 1–5, and last week on Mondays and Tuesdays. Before the first entry Home shows
`FirstRun` (month start, one-amount budget, first expense; real data only, no demo rows).
Pages open the Add sheet through `useOpenAddEntry()` (`shared/context/AddEntryContext`).

### Speed

The history is thousands of entries on a phone, so anything that runs per entry on each render, key press or save shows.
- No `date-fns`, `Intl` construction or `new Date` per entry: use `days.ts`, the integer maths in `cycle.ts` and the cached formatters in `currency.ts`.
- Something mounted but closed must not work through the history: give it an empty list while closed (`TidySheet`), or `useDeferredValue` (`AddSheet`, the backup fingerprint).
- Typing updates the field at once and its results through `useDeferredValue`; long rows are `memo` with stable callbacks.
- Sheets that need Zod or the AI code load lazily (`QuickCapture`, `AssistantSheet`), which keeps them out of the first script.
- No `backdrop-blur` on anything that stays on screen while scrolling.

### AI with the user's own keys (default)

The user enters an OpenRouter key and optionally a Deepgram key in Settings → AI. They live in
`localStorage` `pace-ai` (`shared/ai/aiConfig.ts`), never in a backup or a log, and the browser
calls both services directly. Gate UI on `useAiReady()` (`own`: there is a key; `voice`).

- `shared/ai/openrouter.ts` is the only client-side text model call. Use `completeJson(schema, name,
  opts)` (Zod, one repair retry, one retry when busy, typed `AiError`); `use: 'vision'` picks the photo model. Settings
  choose OpenRouter or Google (`textProvider`, `visionProvider`; Google through its OpenAI-compatible endpoint with
  `geminiModel`/`geminiVisionModel` from the key's own model list). It never falls back to the other provider. Give schema fields a
  `.default()` where you can: free models leave out empty ones. The default is `openrouter/free`; any default
  must stay free. `AiError` lives in `shared/ai/errors.ts`; Google's errors are read in `shared/ai/gemini.ts`.
- Google AI Studio key (`geminiKey`, optional, cleared on sign-out like the others) adds, each off by default:
  - Gemini dictation (`voiceEngine: 'gemini'`, `shared/hooks/geminiVoice.ts`): Transcribe Live over the Live WebSocket with
    the key in the address (the key is already in the browser, so a one-use token adds a round trip and protects nothing).
    Audio is 16 kHz PCM from an AudioWorklet (`shared/lib/pcm.ts`), sent only after `setupComplete`; the language is always auto
    (Settings hides the language choice for it). Old saved settings without `voiceEngine` mean Deepgram if a Deepgram key is saved.
  - Gemini Decision (`shared/ai/decision.ts`, three switches): the category for a typed entry when `captureParse` read
    everything but the category (`categoryOnly`, pick used at ≥0.6, `features/capture/decideCapture.ts`); a photo pre-check
    (below 0.3 it isn't read, with "Read it anyway"); vague names in Tidy up (`features/transactions/vagueCheck.ts`, 50 newest
    distinct names, answers kept for the session). Every failure is shown where the feature is.
  - Talk to Pace (`features/assistant/live.ts`, `liveTools.ts`): Gemini Live with the same lookups as Ask Pace and a
    `propose_changes` tool whose actions become the usual cards; nothing is written before Apply. Transcripts are chat turns;
    a tool call and the spoken answer after it stay one bubble.
- Voice (`shared/hooks/useVoice.ts`): Deepgram over its WebSocket (its REST API blocks browsers),
  otherwise the browser's SpeechRecognition, restarted after each pause. `onInterrupted` must keep
  what was heard when listening breaks off. `vercel.json` must keep `microphone=(self)`.
- `vercel.json` also holds the Content-Security-Policy, which `vite preview` and so the browser tests use: a new outside service goes
  into `connect-src`, and changing an inline script in `index.html` or `landing/index.html` changes its hash there (a test checks).
- "Tell Pace" (`features/capture/QuickCapture.tsx`): text, voice, photo or bank CSV →
  `aiCapture.ts` → `CaptureReviewSheet`. `captureParse.ts` (pure, tested) reads text first and is all
  there is offline: when it is sure the model is skipped, so it must never be sure and wrong; if the
  model fails, its reading is offered instead. `statement.ts` reads the CSV in code; the model sees only
  descriptions, plus the first rows with long numbers blanked when the columns can't be guessed.
- Ask Pace (`features/assistant/`): `context.ts` sends exact totals the app computed and runs the
  model's lookups over every entry, so the model never adds up. `actions.ts` validates proposed
  changes and applies them through `AppContext`, one card at a time, each with Undo; nothing is
  written before the user taps Apply. Income is left out of everything while the PIN is locked.
  Cards read the query cache, so several applied in a row see each other's changes. Messages said
  while income was visible are hidden, and not sent, once it locks. `Layout` mounts the sheet lazily;
  pages open it with `useAskPace()` (null when there is no AI).
- Tidy up (`features/transactions/tidy.ts` + `TidySheet`): duplicates (never ticked by default: two equal fares can be real) and vague
  names are found in code; `shared/ai/names.ts` suggests names. It takes a `before-tidy` snapshot first.
- `e2e/ai.spec.ts` mocks OpenRouter, so it tests the app's side, not a model's quality.

### Voice agent (MCP server)

An outside agent (Claude's voice mode, or any MCP client) runs Pace through one Vercel function, `api/mcp.js`, at
`/api/mcp`. No model runs there.

- The tools live in `src/agent/` (pure TypeScript, so they reuse `shared/lib`): `context.ts` (names and
  dates as spoken), `reads.ts`, `writes.ts`, `say.ts` (a reply as short text), `card.html`, `index.ts` (tool list, schemas, instructions),
  `contract.ts` (the shared types). `server/mcp.ts` only reads the key, keeps the last data and speaks MCP; `server/rpc.ts` calls the
  database. `npm run agent:build` bundles it all.
- The server has no database password. It calls the `agent_*` SQL functions as Neon's `anonymous` role, and each of them
  checks the agent key itself and does nothing without one. Never grant `anonymous` anything else.
- Each call is one `agent_snapshot`, which checks the key and sends data only if it changed since the last call to this
  instance, plus one `agent_commit` for a write. `buildCtx` reads that data once per change, so tools must never edit its lists.
- The calling model fills in the fields; code here fills the gaps (category: past entries, then the model's `kind`, then keywords).
  The tool list and instructions are read in every chat and each reply once, so both are capped by tests (8,500 and 1,500
  characters): replies are text from `say()`, not JSON, and a write's reply says enough that nothing needs looking up after it. Never make the model add up.
- `card.html` (MCP Apps, no library) shows the entries `add_entries` and `update_entries` saved, with Edit, Delete and Put back. Its data goes in the
  result's `_meta`, or `structuredContent` of the app-only `entry_card`: never put it in `structuredContent` of a tool the model calls, because some
  clients then give the model that instead of the text. Its frame allows no forms and no network. `e2e/card.spec.ts` covers it.
- A tool throws `AgentError` with words the model can act on. Writes return a `Plan`: either `ask`
  (deleting more than three entries, or a budget, goal or category, until `confirm: true`) or a `commit` with its changes and reply.
- `agent/changes.ts` cuts each change to the fields it alters and adds what they held (`was`). When one has moved on, `agent_commit`
  saves nothing and says `stale`, and the tool runs again on fresh data.
- `agent_commit` applies everything or nothing and logs each row before and after in `agent_changes`;
  `undo_agent_change` restores only the fields that change touched and refuses if they were edited since.
  Give a commit a `fingerprint` only when running it twice would count something twice.
- Gemini takes no key, only OAuth. `server/oauth.ts` (`api/oauth.js`, with the `/.well-known/oauth-*` rewrites) tells it where to sign in;
  `/authorize` (`features/agent-sign-in`, rendered by `App` outside the router) asks the user and saves a five-minute code in `agent_codes`;
  `agent_exchange` swaps that code, checked with PKCE, for an ordinary agent key, which is also its own refresh token. No secret and no client
  is stored. `isGemini` (`shared/lib/agentSignIn.ts`) is the only list of who may ask: a code goes to that address, so keep it exact.
- Keys are made in Settings (`AgentSection`, through the data layer's `agentAccess`, null offline); only a
  SHA-256 is stored. `show_income` off must hide income from every reply: check `ctx.incomeHidden`, and use
  `ctx.allTransactions` only for checks. The database enforces it too: income entries then arrive with only their category and budget.
- A new field on a table also needs `put_user_row` (SQL) and `shared/data/rows.ts`.

### Adding entries

- Quick Capture reads text with the **local parser first** (`features/capture/captureParse.ts`); the model is asked only when
  that isn't fully sure. Prefer extending the parser over adding model calls. Drafts with no category get one from
  the user's history (`categoryForDescription`, `shared/lib/categoryGuess.ts`).
- Manual entry is `features/capture/AddSheet.tsx` (the + key and Home's Add): amount-first
  keypad, the day as words (`DayButton`, opening the device's date picker) that also takes a physical keyboard, frequent-category chips, "log again" repeats,
  and a category remembered from the description. Its rules live in `captureMemory.ts`
  (pure, tested). `TransactionModal` remains the full form for editing and the Spend page.
- History-based suggestions are plain code, no model. All pure and tested; derive from them rather
  than adding ad-hoc heuristics in components:
  - `captureMemory.ts`: recency-weighted chips and repeats; `matchDescriptions` (typing a note
    offers past entries); `usualAmounts` (amounts a category usually takes); and `checkEntry`
    (same amount already logged that day, or an expense ≥4× the category median and ≥1.5× its max).
  - `categoryGuess.ts`: an exact description match first, then words that nearly always meant
    one category. It is used by the Add sheet, the full form (only while the category was
    auto-picked) and the capture review.
  - `shared/lib/patterns.ts`:
    - `dueRecurring`: 3+ monthly entries with a stable amount. Home offers "Log it" from 3 days
      before to 7 days after the usual day.
    - `typicalSpend`: the average spend over the last 3 budgeting months. It feeds the limit
      suggestion in the budget form and in `QuickBudget`.
  - The Add sheet's hint beside the amount shows the warning, then the budget effect.
  - The effect uses `resolveTransactionBudget` over every budget, the same as Plan's
    `spentByBudget`.

## Design system ("Pace")

**`DESIGN.md` is the design contract** (direction, palette, type, banned defaults, review
rubric). Read it before any UI work. Direction A "Instrument" is live in the tokens.

**Read `src/styles/tokens.css` before touching any styling.** It defines two layers:
primitives (never referenced outside that file) and semantic aliases exposed as Tailwind
utilities via `@theme`, which also switches Tailwind's stock palette off (`--color-*:
initial`), so `bg-white` / `text-gray-500` don't exist. Dark (graphite) is the default; light overrides the same custom properties under
`prefers-color-scheme` and `[data-theme]`, so utilities repaint automatically. `ThemeContext`
writes `data-theme` on `<html>` and persists to `localStorage` under `pace-theme`
(`'system'` removes the attribute).

Semantic utilities to use: `bg-canvas` / `bg-well` / `bg-surface` / `bg-raised` /
`bg-overlay`; `text-ink` / `text-ink-dim` / `text-ink-faint`; `border-line` (1px seams) /
`border-line-strong` (input borders, 3:1); `action` (the neutral high-contrast key);
`accent` (signal orange, graphics only: Today needle, capture key, over-pace/over-budget,
focus), `accent-ink` (its text-safe form) and `on-accent` (text on it); `income` (green);
routine spending is plain ink on purpose, never red; `warn`, `danger`.
The type scale is `text-hero`, `text-display`, `text-title-lg`, `text-title`, `text-body`,
`text-label`, `text-micro`, `text-unit` — don't use raw Tailwind `text-sm`/`text-lg` for new
work. `.unit-label` is the mono instrument label (dates, axis ticks); never for amounts.

The old `primary-*` / `surface-*` / `finance-*` ramps and `glass-panel` are gone; every
component is on the semantic tokens. Don't reintroduce raw palette colours.

**Primitives:** build from `src/shared/ui/` (import each from its own file, e.g. `@/shared/ui/Button`) — `Button`,
`Money`, `Stat`, `Field` (marks `optional` fields; needed ones carry no asterisk), `Input`/`Textarea`/`Select`/`PasswordInput` (44px tall below `lg`), `AmountField` (`large`: the boxless hero figure of a form), `DayButton` and `DayChoice` (`ui/DateField.tsx`: the day in words, and Today / Yesterday / another day), `CategoryPicker` (categories as one tap each, most used first), `choiceClass` (`ui/choice.ts`, the look of every tappable option in a form),
`Chip`, `CategoryMark`, `Sheet`, `Segmented`, `MonthStepper`, `PaceMeter` (spans only, so it
can sit inside a row button; Home's envelopes and Plan share it), `EmptyState`, `Skeleton`.
`Segmented` is the only toggle, and neither look draws a box or track. `variant="pills"`
(default): bare labels, the chosen one on a soft `bg-ink/10` pill that slides; for settings
and filters, sized to content (don't `fill` pills). `variant="tabs"`: bare labels over a sliding ink underline, for switching what a page
or sheet shows (Plan, the Add sheet header via `Sheet`'s `heading` prop, the transaction form).
`Stat` is an unboxed readout (seam + unit label + figure), not a tile; put them in a `flex flex-wrap gap-y-3` row
so a long figure wraps instead of being cut. Amounts are typed into `AmountField` (text, never `type=number`). Categories render as
`CategoryMark` (a Lucide line icon in the category colour inside a same-hue hairline outline,
no fill) or `CategoryGlyph` (the bare coloured icon, for chips), never emoji. Colour goes
through `categoryTone()`, which mixes it toward ink so it reads on both themes. The category `icon` column holds a key from
`shared/lib/categoryIcon.ts` (picked in the category form; seeds use keys). Older rows hold
emoji there, so the name picks the icon (`categoryIconKey`), and the two-letter code is the
fallback when nothing fits. Pass `icon` and `name` to every mark. There is no card primitive;
the one shadow (`shadow-raised`) is for genuinely floating surfaces. Compose classes with `cn()` from `src/shared/lib/cn.ts`.

**Currency:** render amounts through `<Money>` (or `useFormatCurrency()` when you need a raw
string). `Money` uses `formatMoneyParts`: locale grouping, a true minus (U+2212), tabular
numerals, `variant="hero"` to recess the symbol and paise; whole amounts drop ".00" by default (`trimZero={false}` keeps it). Never hardcode `₹` or any symbol in JSX — currency and locale come from `settings`
via `src/shared/lib/currency.ts`.

**Icons:** Lucide React only.

**Motion:** CSS only (no animation library). The classes in `src/index.css` are the whole
vocabulary: `animate-fade-in` (floating prompts), `animate-scale-in`/`-out` (desktop dialogs),
`animate-sheet-up`/`-down`, `animate-backdrop-in`/`-out`, `animate-toast-in`/`-out`,
`animate-swap` (month changes on Insights and Plan), `animate-row-new`. Pages and rows don't
animate on mount, and tab or filter changes never animate. `Sheet` and toasts animate out
(`usePresence`), and `Sheet` keeps showing its last open content during the exit, so callers
may clear state on close. Bars (`PaceMeter`) grow by `scaleX` when a value changes. The Home
hero rolls (`useTween`); the row just added flashes once (`justAddedId`). The theme switch
cross-fades in one View Transition. Reduced motion: one blanket media query plus per-class
overrides that swap travel for a ≤150ms fade; don't gate animations in components.

**Focus:** one global `:focus-visible` rule in `src/index.css` (it doesn't change radius;
dialog panels take focus on open without a ring). Don't add bare `focus:outline-none`.

**Safe areas:** use the `.safe-bottom` class on sheet/modal footers so actions clear the iOS
home indicator.

**Phones:** form controls stay at 16px below `lg` (iOS zooms into anything smaller, including a
raw `<select>`). Don't autofocus a field when a sheet opens on a touch screen; the keyboard
would cover the form (`TransactionModal` checks `pointer: coarse`). `short:` / `tiny:` variants
(`max-height` 700px / 600px, in `src/index.css`) compact dense sheets such as `AddSheet`, whose
keypad must fit without scrolling from 640px tall up.

## Database (Neon)

`db/schema.sql` is the whole database: tables, row-level security, SQL functions and grants. A new project gets it by pasting
the file into Neon's SQL Editor once the Data API with Neon Auth is on (that makes the `authenticated` and `anonymous` roles and
`auth.uid()`). Once a database is live, a change goes in two places: this file, and a small SQL script for the owner to run there;
afterwards "Refresh schema cache" on Neon's Data API page. Run new SQL before the code that needs it is published.

- The owner's project is linked by `.neon` (git-ignored); `neon.ts` lists its services. Try a schema change on a branch first
  (`neon branches create --name x`, `neon psql x -- --single-transaction -f …`, `neon data-api refresh-schema --branch x`), then delete it.
  Don't `neon branches reset` one: its Data API then refuses every token ("jwk not found"), so make a new branch instead.
- Signed-in users may not use the `auth` schema. A policy or a default may say `auth.uid()`; a function must call `public.signed_in_user()`.
- The Data API grants new tables to everyone signed in, so the file ends by revoking everything and granting only what is used.
  A new table or function needs its own grant there, and a table needs its row-level security policy.
- `user_id` has no foreign key to Neon Auth's own tables, so deleting an account there leaves its rows here.
- Neon answers a sign-in only from its trusted domains; a new web address for the app must be added there.
