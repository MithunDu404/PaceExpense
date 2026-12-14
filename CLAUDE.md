# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev                  # the offline app (Dexie, PWA) on 5173; dev:cloud for Supabase
npm run build                # tsc -b + offline build into dist/; build:cloud → dist-cloud/ (stops if the Supabase values are missing or secret). Both are PWAs
npm run lint                 # eslint (whole repo); clean, keep it at zero
npm run typecheck            # tsc -b (src only)
npm run typecheck:functions  # deno check of the edge functions (via npx, nothing installed)
npm test                     # vitest: src/**/*.test.ts and supabase/functions/**/*.test.ts
npm run test:e2e             # playwright against the offline build (no secrets needed)
npm run agent:build          # bundle src/agent into pace-mcp/core.js, and server.ts with its library into server.js (git-ignored)
npm run agent:test           # deno: the real MCP server + migrations on an in-memory Postgres (PGlite)
npm run agent:deploy         # build and deploy the voice agent's server
npm run db:types             # regenerate src/shared/types/database.ts (needs supabase link)
```

`tsc -b` only covers `src`. Edge functions are checked by `typecheck:functions`; it passes
`--no-lock --node-modules-dir=none` so Deno uses its own npm cache, not the repo's
`node_modules`. Deno refuses npm versions younger than 24 h, so pin edge-function deps to a
version at least a day old.

CI (`.github/workflows/ci.yml`) runs lint, typecheck, unit tests, both builds, the Deno
check, Playwright, and `supabase db start` + `db lint` on a fresh database.

## Environment

Client `.env`:
```
VITE_SUPABASE_URL=...
VITE_SUPABASE_ANON_KEY=...
```

Edge functions additionally need, as Supabase function secrets rather than `.env`:
`GEMINI_API_KEY`, optionally `GEMINI_MODEL`, `OPENROUTER_API_KEY` (+ `OPENROUTER_MODEL`), plus the
auto-provided `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.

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
  budgets, currency, supabase client), `hooks/`, `ai/` adapters, `types/`.
- The **offline build is the default** (single user, data in IndexedDB, no backend; the
  owner runs it that way for now). Build-mode aliases `@data-impl`, `@auth-impl`, `@ai-impl`
  (vite.config.ts and tsconfig.app.json) swap Supabase for Dexie / local auth / AI stub in
  `--mode offline`; the cloud build (`dev:cloud`, `build:cloud`) must keep compiling.

### Data flow

- `AuthContext` (`src/shared/context/AuthContext.tsx`) wraps auth: `user`, `isLoading`, `isOffline`, `isRecovery`. No connection is never
  treated as signed out. Sign-out is for this device only. `user` keeps its identity through token refreshes.
- `AppContext` (`src/shared/context/AppContext.tsx`) is the single source of truth for
  transactions, categories, budgets, goals and settings. One `load` query reads all of it
  (`DataLayer.loadUserData`) and fills a cache entry per list (keys `[entity, userId]`). Mutations persist
  first, then update the query cache (including dependent entities: deleting a budget clears
  `budgetId` on its transactions, deleting a category clears it on goals and takes it out of budgets). They never throw:
  a failure shows an error toast and the mutation resolves to `false`, so callers only
  decide whether to close their form. A change to several rows is one data-layer call that applies fully or not at all
  (`addTransactions`, `saveTransactions`, `deleteTransactions`, `deleteCategory(id, moveTo)`, `saveCycleStart`, `restoreUserData`).
  Anything kept for later (an Undo) must read the query cache, not its render's lists. Forms make an entry's id when they open,
  so saving again after a lost reply can't add it twice. `loadError` (nothing to show) drives the retry screen in `Layout`;
  `reloadError` (older data is still shown) a thin notice; `isCurrent` is false while only the device's saved copy is shown.
  Toasts are added here but kept in their own context (`useToasts`), so one coming or going redraws nothing else.
  Every change tells other open tabs (`BroadcastChannel`) to reload, so none writes stale data over a backup.
  Adding or deleting a transaction toasts with an **Undo** action (`Toast.action`) instead
  of asking first; callers that report by themselves pass `{ quiet: true }`.
- `BackupContext` (`src/shared/context/BackupContext.tsx`, inside `AppProvider`) protects data
  that lives only in this browser:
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
- `watchChanges` (data layer) reloads the app when the voice agent changes something (Supabase Realtime on
  `agent_changes`) and when the tab comes back into view; offline it does nothing.
- `src/shared/data/cloud.ts` holds every Supabase query; `rows.ts` is the **only** place snake_case
  columns map to camelCase app types; `local.ts` is the Dexie twin behind the same
  `DataLayer` interface. Adding a field means editing the type in `src/shared/types/index.ts`,
  a migration, `database.ts`, and both mappers in both layers. Entries travel online as one list per column, so a new one also goes into `user_data` and `toTransactions`.
- Data functions throw `DataError`; never return `[]` on error. Read lists through an SQL function that returns
  one JSON value, as `my_data` does: PostgREST silently caps a plain select at max-rows (1000 by default).
- Online, `data_revisions` holds a number per user that triggers move with every change. `my_data(p_known)` (and
  `agent_snapshot`, both through `user_data`) sends only that number back when the reader is still current, so coming
  back to the tab is one tiny request. A new table the app reads needs those three triggers and a line in `user_data`.
- The online app opens from a copy of the last data on this device (`shared/data/savedCopy.ts`, Cache storage) and the
  user in the stored session, then checks with the server. Signing out removes both. Raise its `VERSION` when `UserData` changes.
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
chips. Transaction, budget, goal and category rows open their edit sheet on tap; delete lives in
that sheet (pointer devices also get hover edit/delete on Spend rows). Form sheets have no
Cancel button: the ×, Escape, the backdrop and a drag down already close them.
`/transactions` takes `?category=&month=` and `/analytics` takes `?month=`, validated in
`shared/lib/searchParams.ts` (Insights category rows deep-link into a filtered Spend). Pages are lazy (`app/pages.ts`): the
one being opened loads beside the data, the rest once the app is idle. Old `/#page` links are
rewritten by `migrateLegacyHashUrl` in `main.tsx`. `vercel.json` rewrites all paths to
`index.html`.

The router only mounts for a signed-in user. `ResetPasswordPage` shows only after Supabase's
`PASSWORD_RECOVERY` event (`isRecovery` from `useAuth`), never from the URL alone. A page that
throws shows `PageCrash` in its place, and `SheetGuard` contains the app-wide sheets (`app/CrashScreen.tsx`).

### Budget resolution

A transaction's budget is not a plain foreign key. `resolveTransactionBudget()`
(`src/shared/lib/budgets.ts`): an explicit `budgetId` wins, otherwise the first budget (in
creation order, which is why budgets load ordered by `created_at`) whose `categoryIds`
contains the category *and* whose timeline contains the date. Income never auto-resolves.
Use this helper rather than re-deriving the rule. The edge-function copy
(`resolveBudgetId` in `_shared/finance-context.ts`) has a parity test against it.

### Pay cycle (budgeting month)

`settings.cycleStartDay` (1–28, `cycle_start_day` in the DB) is the day the budgeting month
starts; 1 means calendar months. `src/shared/lib/cycle.ts` owns the maths: a period key is the
`yyyy-MM` of the month the period *starts* in (`periodOf`, `periodBounds`, `inPeriod`,
`dayOfPeriod`, `periodLabel`, which prints `25 Nov – 24 Dec` for pay cycles). Monthly budgets,
Home's pace, Insights, Spend's month presets and `?month=` all follow it, so
`budgetInterval` / `resolveTransactionBudget` / the insights functions take `startDay` as a
required argument (and so does the edge copy). Change the day only through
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
calls both services directly. Gate UI on `useAiReady()` (`own`: there is a key; `text`: own key or
the cloud functions; `voice`), not on `FEATURES.ai`.

- `shared/ai/openrouter.ts` is the only client-side model call. Use `completeJson(schema, name,
  opts)` (Zod, one repair retry, one retry when busy, typed `AiError`). Give schema fields a
  `.default()` where you can: free models leave out empty ones. The default is `openrouter/free`; any default
  must stay free. `AiError` lives in `shared/ai/errors.ts`: never import `edgeFunction.ts` from
  code the offline build reaches, because it loads the Supabase client.
- Voice (`shared/hooks/useVoice.ts`): Deepgram over its WebSocket (its REST API blocks browsers),
  otherwise the browser's SpeechRecognition, restarted after each pause. `onInterrupted` must keep
  what was heard when listening breaks off. `vercel.json` must keep `microphone=(self)`.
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

An outside agent (Claude's voice mode, or any MCP client) runs Pace through one edge function,
`supabase/functions/pace-mcp`. No model runs there.

- The tools live in `src/agent/` (pure TypeScript, so they reuse `shared/lib`): `context.ts` (names and
  dates as spoken), `reads.ts`, `writes.ts`, `say.ts` (a reply as short text), `card.html`, `index.ts` (tool list, schemas, instructions). Vite bundles
  them into `core.js`; `server.ts` only checks the key, keeps the last data and speaks MCP. `contract.ts` is the shared types.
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
- `agent_commit` applies everything or nothing and logs each row before and after in `agent_changes`;
  `undo_agent_change` restores only the fields that change touched and refuses if they were edited since.
  Give a commit a `fingerprint` only when running it twice would count something twice.
- Keys are made in Settings (`AgentSection`, through the data layer's `agentAccess`, null offline); only a
  SHA-256 is stored. `show_income` off must hide income from every reply: check `ctx.incomeHidden`, and use
  `ctx.allTransactions` only for checks.
- A new field on a table also needs `put_user_row` (SQL) and `shared/data/rows.ts`.

### AI surfaces (cloud build, parked)

Off unless `VITE_CLOUD_AI=1` at build time, and used only when there is no own key. Two Supabase Edge Functions (Deno) under
`supabase/functions/`, called with the user's access token:

| Surface | Client | Function |
|---|---|---|
| Finance assistant chat ("Ask Pace") | `shared/ai/financeChat.ts` → `AssistantSheet` | `finance-chat` |
| Quick Capture text parsing ("Paste SMS" in the Add sheet) | `shared/ai/captureApi.ts` → `QuickCapture` → `CaptureReviewSheet` | `capture-parse` |

- `_shared/llm.ts` is the only place a model or provider is named. It is built on the
  Vercel AI SDK (`generateText`; `generateStructured` = `Output.object` + a Zod schema).
  Defaults are free: Gemini `gemini-3.5-flash-lite` (free tier) primary, `openrouter/free`
  fallback, overridable with the `GEMINI_MODEL` / `OPENROUTER_MODEL` secrets. No
  temperature is sent (Google's Gemini 3 guidance) and thinking is set to `low`, because
  thinking tokens count against `maxOutputTokens`. Never call a provider API from a
  function body. Provider errors are logged server-side; clients get a generic message.
- Both clients go through `shared/ai/edgeFunction.ts` (`callEdgeFunction`: auth, fetch,
  error-code mapping, Zod validation). Use it for any new endpoint.
- When the income PIN is locked, the sheet sends `hideIncome: true` and `finance-chat`
  strips every income figure with `withoutIncome()` before the model sees it. The context
  carries no user id.
- Edge-function imports are pinned `npm:` specifiers (`npm:ai@x.y.z`); `Deno.serve`, not std.
- `_shared/finance-context.ts` builds the prompt JSON: exact month totals, trend and
  category spend from the `monthly_summary` SQL function (by pay cycle, up to the client's own date), and exact budget spend over every
  transaction in each active budget's range. `tx` is only a 60-row sample for flavour; the
  prompt forbids summing it.
- `_shared/rate-limit.ts` enforces per-user daily caps and a global monthly ceiling via
  `ai_usage`. `reserveCall` counts a call in the `reserve_ai_call` SQL function before the model
  runs, and **fails closed** on any error; `recordUsage` then only adds its tokens.
- Clients validate every response with Zod and surface typed error codes (`unauthenticated |
  rate_limited | invalid_input | refused | provider_error | network`). Keep new AI endpoints
  on the same shape.
- Quick Capture runs a **local heuristic pre-pass** first (`features/capture/captureParse.ts`);
  the edge function is called only when the local parse isn't fully high-confidence. Prefer
  extending the local parser over adding LLM calls. Drafts with no category get one from
  the user's history (`categoryForDescription`, `shared/lib/categoryGuess.ts`).
- Manual entry is `features/capture/AddSheet.tsx` (the + key and Home's Add): amount-first
  keypad that also takes a physical keyboard, frequent-category chips, "log again" repeats,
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
`expense` is ink on purpose (routine spending is never red); `warn`, `danger`.
The type scale is `text-hero`, `text-display`, `text-title-lg`, `text-title`, `text-body`,
`text-label`, `text-micro`, `text-unit` — don't use raw Tailwind `text-sm`/`text-lg` for new
work. `.unit-label` is the mono instrument label (dates, axis ticks); never for amounts.

The old `primary-*` / `surface-*` / `finance-*` ramps and `glass-panel` are gone; every
component is on the semantic tokens. Don't reintroduce raw palette colours.

**Primitives:** build from `src/shared/ui/` (import each from its own file, e.g. `@/shared/ui/Card`) — `Card`, `Button`,
`Money`, `Stat`, `Progress`, `Field`, `Input`/`Textarea`/`Select`, `AmountField`, `DateField`,
`Chip`, `CategoryMark`, `Sheet`, `Segmented`, `MonthStepper`, `PaceMeter` (spans only, so it
can sit inside a row button; Home's envelopes and Plan share it), `EmptyState`, `Skeleton`.
`Segmented` is the only toggle, and neither look draws a box or track. `variant="pills"`
(default): bare labels, the chosen one on a soft `bg-ink/10` pill that slides; for settings
and filters, sized to content (don't `fill` pills). `variant="tabs"`: bare labels over a sliding ink underline, for switching what a page
or sheet shows (Plan, the Add sheet header via `Sheet`'s `heading` prop, the transaction form).
`Stat` is an unboxed readout (seam + unit label + figure), not a tile; `dense` ones sit in a `flex flex-wrap gap-y-3` row
so a long figure wraps instead of being cut. Amounts are typed into `AmountField` (text, never `type=number`). Categories render as
`CategoryMark` (a Lucide line icon in the category colour inside a same-hue hairline outline,
no fill) or `CategoryGlyph` (the bare coloured icon, for chips), never emoji. Colour goes
through `categoryTone()`, which mixes it toward ink so it reads on both themes. The category `icon` column holds a key from
`shared/lib/categoryIcon.ts` (picked in the category form; seeds use keys). Older rows hold
emoji there, so the name picks the icon (`categoryIconKey`), and the two-letter code is the
fallback when nothing fits. Pass `icon` and `name` to every mark. `Card` is the card
primitive — flat (border only) by default; `raised` is the one real shadow, reserved for
genuinely floating surfaces. Compose classes with `cn()` from `src/shared/lib/cn.ts`.

**Currency:** render amounts through `<Money>` (or `useFormatCurrency()` when you need a raw
string). `Money` uses `formatMoneyParts`: locale grouping, a true minus (U+2212), tabular
numerals, `variant="hero"` to recess the symbol and paise, `trimZero` for summaries. Never hardcode `₹` or any symbol in JSX — currency and locale come from `settings`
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

## Supabase schema notes

The complete schema is `supabase/migrations/` (Supabase CLI project, `supabase/config.jsonc`).
`20260101000000_baseline.sql` was reconstructed from the code because the original tables
were created by hand. On the existing hosted project, the first four migrations are marked
applied with `supabase migration repair` rather than run (see README "Database"). Run
`supabase db pull` once Docker is available and fold any drift into a new migration.
Apply migrations before deploying edge functions that depend on new SQL functions.

Auth redirect URLs must be allow-listed in the Supabase dashboard for the reset-password flow
to work (see README for the dev/prod URL pairs).
