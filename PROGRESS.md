# Progress

## Done (foundation pass, 2026-12-10, branch `refactor/foundation`, uncommitted)

- Feature-folder structure (`src/app`, `src/features/*`, `src/shared/*`) with the `@/` alias; old plan documents, screenshot scripts and dead CSS removed.
- Supabase CLI project: full schema as migrations (baseline reconstructed from code), `numeric(14,2)` money, per-transaction currency, and the `monthly_summary` / `record_ai_usage` / `ai_usage_calls_since` SQL functions. Verified on PGlite (Postgres compiled to WASM): migrations apply in order, the baseline re-runs cleanly, RLS isolates users, sums are exact, usage counts are atomic.
- Typed Supabase client (`src/shared/types/database.ts`, hand-written in the generator's format until `npm run db:types` is run).
- Data layer throws instead of swallowing errors, reads past the 1000-row cap page by page, and rounds on write.
- `AppContext` on TanStack Query, with a load-error/retry state.
- TanStack Router with real paths, lazy routes, a redirect for old `#page` links, and a `vercel.json` rewrite.
- Exact money math everywhere amounts are summed; the Budgets page now uses the canonical budget rule.
- AI layer on Vercel AI SDK 7 + Zod (structured capture output, free Gemini 3.5 Flash-Lite, `openrouter/free` fallback); `Deno.serve`; pinned npm imports. The finance context uses exact SQL totals.
- Zod validation of AI responses on the client.
- Vitest (unit tests, including a client/server budget-rule parity test), Playwright (end-to-end tests on the offline build), GitHub Actions CI. Lint is clean.

## Done (audit pass, 2026-12-10)

- Mutations no longer throw into callers that didn't catch: they toast and return `false`. Forms stay open on failure; PIN buttons no longer stick on "working".
- Settings import writes through the data layer (no toast per row); clear/reset now report failures.
- Capture review drops already-saved drafts after a partial failure, so a retry can't duplicate them.
- Free-only AI: Gemini 3.5 Flash-Lite (free tier) + `openrouter/free`; the old OpenRouter default was a paid model. No temperature, low thinking level.
- Income PIN now also hides income from the assistant; the AI context no longer carries the user id; provider errors aren't echoed to the browser.
- Sign-out clears the query cache. Deleting a budget/category updates dependent cached rows, and the offline layer now clears `budgetId` like the cloud FK.
- Shared `callEdgeFunction` client with tests; import-direction rules in ESLint.

## Done (design Phase 0, 2026-12-10)

- `DESIGN.md`: the design contract (direction, AA-verified palette, type and number rules, no emoji, banned defaults, review rubric, baseline scores).
- `/lab` (dev only): Home prototyped as A Instrument, B Ledger and C Mix (recommended), light and dark, on real data.
- `formatMoneyParts` (U+2212 minus, locale grouping, recessed units) and `categoryCodes` (two-letter category marks), both tested.
- Pace now counts only spending inside the month's budgets; bills outside budgets are shown separately.

## Done (design Phases 1–2, 2026-12-10)

- Owner chose direction A "Instrument". `tokens.css` now holds the bone/graphite palette with signal orange (AA-checked on every surface), Tailwind's stock palette is switched off, radii are 4/6/12, motion is 120/180/240 ms.
- `Money` is on `formatMoneyParts` (true minus, lakh grouping, no monospace, hero variant); a header eye hides every amount (`amountsHidden`).
- Emoji gone everywhere: `CategoryMark` codes in lists, names only in selects, the emoji picker is removed from the category form.
- Banned defaults removed: stat tiles (Stat is an unboxed readout), tinted icon squares, heading icons, sparkles, blue-accent text, red routine spending, page fade-ins and row cascades.
- Home rebuilt as direction A: left-to-spend hero, pace dial (drag or arrow keys), In/Out/Net/Saved strip, segmented budget tracks, recent rows. The old KPI grid, SpendSpine, goals card and Home charts are gone (charts stay in Analytics, goals in Plans). `/lab` deleted.

## Done (design Phase 3, 2026-12-10)

- `AddSheet` replaces the full form for the + key and Home's Add: amount first on a keypad (or a physical keyboard), top-6 category chips by use, "log again" repeats built from history (no new data model), category remembered from the description. A typical entry is 3 taps; a repeat is 2. Fits a 390×844 screen without scrolling.
- Undo instead of confirm for transactions: adding and deleting toast with Undo; the delete confirmation sheet is gone. Batch capture saves quietly and reports once.
- Capture review: full raw SMS in mono, missing categories filled from history; the review sheet's private budget-window copy now uses `budgetInterval`.
- `useFormatCurrency` keeps two decimals whenever there are paise (₹45.50, not ₹45.5), matching `<Money>`.

## Done (design Phases 4–7, 2026-12-10)

- Navigation: Home / Spend / + / Plan / Insights; the More sheet is gone. Mobile account sheet behind the avatar (Categories, Settings, theme, income lock, sign out); desktop sidebar has a key-styled Add (`n` shortcut) and Categories/Settings below a seam.
- Assistant: the floating bubble is gone; "Ask Pace" is a sheet opened from Insights with contextual questions (`AssistantSheet`, same query cache and income-lock rule).
- Insights rebuilt without Recharts: weekly check-in (current month) or month wrap (past months), In/Out/Kept, same-day comparison with last month, "Worth a look" notes (threshold-gated), six-month bars with direct labels that switch the month, ranked categories with deltas that open Spend filtered (`?category=&month=`).
- Spend: day groups with day totals on hairlines, filtered total in the header, URL filters; all-time stats removed.
- Plan: budgets as bullet bars with an orange "even pace" tick and ahead/on-pace copy; goals with the same tick and "save ₹X a month to make it".
- Motion: sheet physics (360ms rise, drag to dismiss), hero number roll, new-row flash, month swap.
- Retention: Home offers one-amount "Everyday spending" setup or copying last month's budgets when this month has none; a month-wrap link on days 1–5. No demo data.
- Tests: `shared/lib/insights.test.ts` (8), e2e for quick budget and Insights → Spend filtering (11 e2e total).

## Done (Phase 4–5 second pass, 2026-12-11)

- Primitives: Segmented rebuilt with a sliding thumb (`--color-thumb` token, keyboard arrows move selection and focus, re-measures on resize); disabled primary/key buttons read as disabled; Sheet focuses its panel, not the first field; new `MonthStepper`; `PaceMeter`.
- Spend: search + one Filters button (type, category, period, sort) with removable chips and Clear all; day groups; desktop row actions on hover; mobile Show more.
- Plan: budget and goal rows open their editor; delete moved into the sheet; goal pace maths in `goalPace.ts` (tested).
- Categories grouped Spending / Income / Either with usage counts; Settings on seamed sections with danger actions as text.
- Layout: desktop header removed (eye in the sidebar); AddSheet chips use a colour bar instead of marks.
- Tests: 48 unit, 13 e2e (new: Spend sort + chip reset, budget row → edit → delete).

## Done (Phase 6–7 second pass, 2026-12-11)

- Motion: sheets and toasts animate out (`usePresence`); drag-dismiss slides on from the finger and thins the backdrop; reopening mid-exit works; sheets keep their content while closing; budget bars grow by `scaleX`; Plan swaps months; theme changes cross-fade in a View Transition; reduced motion swaps travel for short fades. Framer Motion removed (toasts are CSS); dead keyframes deleted.
- Pay cycle: `cycleStartDay` setting (migration `20261211120000_cycle_start_day.sql`, `database.ts`, both data layers, backup import), `shared/lib/cycle.ts` (tested), used by budgets, Home pace and chart labels, Insights, Plan, Spend presets and deep links, and the edge function (parity test across start days). Changing it re-keys monthly budgets.
- Retention: first-run setup on Home; one budget-heading-over nudge; last week on Mondays/Tuesdays; Home recent rows open the editor; `useToday` so a PWA left open rolls over at midnight.
- Cleanup: unused calendar hooks removed from `useData.ts`; `PaceMeter` moved to `shared/ui` and fixed to fill from the left.
- Tests: 56 unit, 15 e2e (new: first run + payday re-key, Home row editor).

## Done (phone pass, 2026-12-11)

- Keyboard: sheets read the visual viewport (`useKeyboardInset`) and sit above the on-screen keyboard with the focused field scrolled into view; the transaction form no longer opens the keyboard on touch screens; sheets cap at `100dvh` minus a strip instead of `92vh`.
- Add sheet fits a 360×640 phone without scrolling (compact sheet chrome, `short:`/`tiny:` variants, the category picker folded into the chip grid as "More…", hyphenated chip names). "Paste SMS" lives here now; the separate Quick add buttons on Home and Spend are gone.
- Spend rows open the editor on tap (was: long-press to a separate action sheet, which is removed with `useLongPress`); the editor has Delete with Undo. Filter chips are one 36px tap target.
- Redundant Cancel buttons removed from form sheets; duplicate Settings subtitle removed.
- Touch feedback: themed tap highlight, pressed states on secondary/ghost buttons, no iOS text inflation in landscape.
- Tests: 56 unit, 17 e2e (new: phone add/edit/delete/undo, paste to review).

## Done (toggle + category icons, 2026-12-11)

- `Segmented` `variant="tabs"` (sliding ink underline): Add sheet Expense/Income moved into the sheet header (`Sheet` `heading` prop), Plan's Budgets/Goals on a seam, transaction form, sign-in. The default switch is lighter (no border, hairline thumb, readable inactive labels).
- Category icons: `shared/lib/categoryIcon.ts` (44 keys, name-based guessing, tested) + `shared/ui/CategoryIcon.tsx` (`CategoryIcon`, `CategoryGlyph`). Seeds store keys in `icon`; legacy emoji rows get an icon from their name; codes remain the fallback. Icon picker in the category form. Marks show icons on Home, Spend, Plan (budget rows now have marks), Insights, Categories; chips in the Add sheet, budget form and Spend filter show them too.
- Add sheet: income amounts show `+` in the income colour; chips lost the coloured stripe (DESIGN.md ban #8). Plan's toolbar keeps "New budget" on the first row with the month stepper below on phones.
- Tests: 60 unit, 17 e2e.
- Follow-up: the boxed switch is gone everywhere. `Segmented`'s default is now `pills` (no track or box; the chosen label sits on a sliding `bg-ink/10` pill, sized to content); `--color-thumb` removed. Category icons are drawn in their category colour (`categoryTone`) inside a same-hue hairline outline, no fill; chips and pickers use the coloured glyph.

## Done (offline first + data safety, 2026-12-11)

Direction: single user, mostly offline, AI later through the user's own API keys (OpenRouter, maybe Deepgram); Supabase parked.
- `npm run dev` / `build` / `preview` are now the offline PWA (`dist/`); `dev:cloud` / `build:cloud` keep the Supabase build (`dist-cloud/`). Playwright and CI follow.
- Backups (`BackupContext`, `shared/lib/backup.ts`, `shared/data/backupStore.ts`):
  - "Back up now" shares the file on phones (to Drive, Files, or a chat with yourself) and downloads it on desktop.
  - Desktop Chromium can keep an automatic backup file current after every change; put it in a synced Drive or OneDrive folder.
  - Home reminds you when nothing is backed up or the last backup is a week old.
- Restore from a file replaces everything (atomic in Dexie, ids kept) or adds to it. A copy is taken first, and the toast has Undo.
- On-device snapshots: one a day, plus one before every restore, import, clear or reset (last 10 kept). Clear data and Reset can now be undone.
- Asks the browser for persistent storage; Settings shows the storage state and size.
- Settings: the Account section shows only with accounts; "Your data" became "Backups".
- Tests: 80 unit, 19 e2e (backup → restore → undo, clear → undo).

## Done (AI with own keys, 2026-12-12)

- Settings → AI: OpenRouter key, model and photo model, Deepgram key, voice language. Keys stay on the device.
- Tell Pace: type, speak, paste an SMS, photograph a bill or import a bank CSV; everything goes to review before saving.
- Ask Pace from any page (header, sidebar, `/`): exact answers, and changes as cards with Apply and Undo. "Plan it for me" on Plan and "Review <month> for me" on Insights use it.
- Tidy up on Spend: exact copies, vague bank names and entries under Other; one Undo for all of it.
- Offline code no longer imports the Supabase client. Recharts is gone (chat breakdowns are plain bars).
- Second round: local parser rewritten (splits payments, "1.5k", "1,250.50", dates, bank SMS payees); card statements, "Debit/Credit" columns and "01 Dec, 2026" read correctly; voice survives pauses, drops and a closed sheet; Ask Pace can be stopped and retried and remembers its cards; review shows long imports as rows, adds what is ready, and has Undo; toasts moved off the page's buttons on desktop; native controls follow the Auto theme.
- Not yet tried with real keys: model quality and the live Deepgram service. Voice is tested with a fake microphone and a simulated connection.

## Done (outside code review, 2026-12-12)

- Backup file can't be overwritten with empty data or another backup; tabs stay in step; a snapshot being restored is never the one pruned; merging keeps the month start and budget links.
- Default categories stay deleted; Apply all applies once; card statements with negative payments read right; tidy-up keeps the oldest copy with everyone's notes, tags and budget; ₹0 entries refused; Home's total matches its budget rows with future-dated entries.
- Crash screens for pages and sheets. Stricter backup checks.
- Cloud (parked): migration `20261212120000_review_fixes.sql` (goals cascade, `reserve_ai_call`, pay-cycle `monthly_summary`), generic function errors, recovery only through a real link, AI keys cleared on sign-out.
- Before deploying the cloud build: run that migration, then deploy both functions together (the old ones don't count calls with it). The Gemini fallback sends data to OpenRouter only if `OPENROUTER_API_KEY` is set.

## Done (voice agent, 2026-12-14)

Direction: the owner runs Pace by voice from their phone, so the cloud version is no longer parked. First choice is Claude's voice mode with a custom connector; the same server works for a custom agent.
- `pace-mcp` edge function with 16 tools over the app's own maths (`src/agent/`), keys and an activity list with Undo in Settings, migration `20261214120000_voice_agent.sql`.
- Cloud: restore is all or nothing (`restore_user_data`); the app reloads when the agent or another device changes data.
- `vercel.json` now deploys the cloud build.
- Tests: 143 unit, 15 server tests on PGlite (`npm run agent:test`, also in CI), 44 e2e.
- Not yet tried: a live Supabase project, Claude as the client, voice itself.

## Done (full round before the first deploy, 2026-12-14)

- Online version: no connection is no longer treated as signed out; sign-in is calmer and says what is wrong; expired email links are explained; change password and forgotten income PIN in Settings; works as an installed app; a deploy no longer breaks open tabs; the build stops on missing or secret Supabase values.
- Saving: several rows save together or not at all (new migration `20261214130000_atomic_writes.sql`); retrying after a lost reply can't add an entry twice; a change is not lost to a reload already under way; adding the same backup twice adds nothing.
- Screens: lakh-size figures wrap instead of being cut; Hide amounts covers every figure; search covers categories, tags and amounts; Plan can copy last month and warns about double-covered categories; goals can be corrected; deleting a category can move its entries; one big bill no longer inflates the projection; the made-up 50,000 income goal is gone.
- Checked: unit, server (PGlite) and e2e tests, plus a browser run of the online build against a faked Supabase. Not against a real project yet.

## Done (how an agent uses Pace, 2026-12-14)

- Checked from the agent's side. No AI key of the app is involved: the agent fills in the fields, Pace's code fills the gaps.
- Tokens (a general tokenizer's count, so for comparison): connecting 2,573 → about 1,730, overview 695 → 447, adding one entry 73 → 37, deleting one 62 in two calls → 27 in one. Replies are short text instead of JSON; four delete tools became one.
- The agent passes `kind`, its guess at what a thing is, so a new kind of spending lands in the right category. Notes are only for what the user should hear.
- A card in the chat shows what was saved, with Edit, Delete and Put back; it uses no AI. Checked against the official MCP Apps host library, not yet inside Claude itself.
- Fixed: "sport" matched the Transport category by spelling.
- Not used: forms that ask the user in the middle of a call (MCP elicitation). They need a screen, which is wrong for voice.

## Done (Neon instead of Supabase, 2026-12-14)

Nothing had been deployed, so there was no data to move. Earlier entries in this file that mention Supabase, edge functions, migrations or Deno describe what this replaced.
- Database: one file, `db/schema.sql`, with the same tables, rules and all-or-nothing functions. Sign-in: Neon Auth, email and password, with codes by email instead of links. Both are reached through the app's own address.
- The voice agent's server is now a Vercel function in the same repository, so one push updates everything. It needs no password: it can only call functions that check the agent key.
- Nothing to set on Vercel: Neon's address, which is not a secret, is in `vercel.json`. The first deploy failed because a `vercel.ts` computed them from a setting, and Vercel checks that file before settings exist. The second went out but couldn't sign in: Neon Auth refuses requests that Vercel forwards as they are, so a small function (`server/auth.ts`) passes them on.
- Changes by the agent show up within about 20 seconds (a small check while the app is in use) instead of through Supabase Realtime.
- Removed: the parked online AI (`finance-chat`, `capture-parse`, usage caps), which ran only on Supabase. The AI with your own keys is unchanged. Also gone: the Supabase client, the Supabase CLI and Deno.
- Checked: unit, server and schema tests; Vercel's own build; and the built online app in a browser against a real Better Auth server of the version Neon runs and a small stand-in for the Data API. Not checked: Vercel itself.
- The owner's Neon project is set up (Singapore, Postgres 18): sign-in, Data API and the schema are live in production, with no accounts yet.
- Checked on a temporary branch of the real project, since deleted: sign-up, saving, undo, the agent, password change and reset, sign-out, and that two accounts can't see each other. It found one fault the tests had missed (functions may not call `auth.uid()` on Neon); fixed, and the test database is now as strict.

## Done (phone UX and minimalism pass, 2026-12-15)

Walked every screen at 375×812 on 4½ months of sample data and compared with Cashew, Copilot, Monzo and others.
- Amounts drop ".00" everywhere (₹189, ₹45.50); the Home hero no longer shows paise.
- Home: at most two notices (due bills and backup first); In / Out / Kept instead of a four-column strip that was cut off on phones; a shorter outside-budgets line; "over pace" instead of the misleading "ahead of pace"; recent rows say Today / Yesterday.
- Spend: all-time totals only while filtering; notes and tags as small marks; swipe a row left to delete it, with Undo and a light vibration on Android.
- Plan: toolbar on one line on phones (+ alone, unboxed month stepper); single-category budgets lose the repeated category line; "On pace" is no longer printed, only when off pace.
- Add sheet: the day reads "Today" and opens the phone's own date picker, giving the note field room.

## Done (Gemini from Google AI Studio, 2026-12-15)

Beside OpenRouter, Deepgram and the browser's recognition, which stay the defaults:
- Settings → AI: a Google AI Studio key (checked against the key's model list), OpenRouter or Google per model, a dictation choice (Browser / Deepgram / Gemini), three Gemini Decision switches, and Talk to Pace (voice, language, thinking).
- Gemini dictation (Transcribe Live) over the Live WebSocket with the key; Decision for the category, a photo pre-check and vague names; Talk to Pace with Gemini Live and Ask Pace's lookups, changes still on Apply.
- Checked from the app's page in a browser that Google answers cross-origin calls (decisions, models, the OpenAI endpoint, auth_tokens, the Live socket), so no server route.
- Settings → AI simplified after the owner's first try (like intelligent-ui's): Keys as a list (what each is for, •••• last four, Add / change / remove, saved only once the check passes); Models as one list per use with OpenRouter and Google groups; Voice (dictation, Talk to Pace); Quick checks. Gemini dictation always detects the language.
- Talk to Pace: a tool call that comes before the words that asked for it no longer puts its cards on the previous answer; invalid proposed actions are reported to the model, which may only mention Apply once something was shown.
- Tests: config migration, the dictation and Live protocols against a fake socket, Decision and each use with mocked fetch (429, refused key), Google routing; e2e for Settings, the category pick, a used-up limit and the photo check.

## Next (going online)

1. Owner: README "Put it online" from step 2 (Vercel), then "Voice agent".
2. First check once deployed: the sign-in cookie on an iPhone, an email code arriving, the agent in Claude.
3. Try it by voice; tune tool descriptions and the server instructions from what goes wrong.
4. If Claude's voice mode isn't good enough, build a custom agent against the same server.

## Done (speed, 2026-12-14)

Measured with 5,000 entries over 3 years; the app on a phone-size screen with the processor slowed 4 times, before → after in ms:
- Open Home 1870 → 394, save an entry 1225 → 106, first Plan 3477 → 117, first Spend 626 → 150, first Insights 408 → 145, search key 256 → 24.
- Voice agent, server time per call: overview 829 → 6, search 135 → 3, budgets 771 → 5, add an entry 800 → 25; one database trip per read instead of two, and no data sent when nothing changed. Answers checked equal to the old server's.
- How: integer date maths and cached lookups, one load request with revisions (`20261214140000_fast_reads.sql`), a copy on the device for the online app, pages loaded ahead, closed sheets idle, TanStack Table removed, fewer fonts in the offline files.
- Not measured: real network and the database's own start-up time, until it is deployed.

## Next (AI)

1. Try each feature with the owner's real keys; adjust prompts and pick a better free model if `openrouter/free` is uneven.
2. PDF and Excel statements (needs a package; CSV only for now).

## Done (history-based suggestions, 2026-12-11)

No model, no new packages:
- Add sheet:
  - Typing a note offers matching past entries; tapping one fills the description and category, plus the amount if none is typed.
  - A picked category with no amount offers its usual amounts.
  - The hint beside the amount says what the entry leaves in its budget, or how far it takes it over; "Outside your budgets" otherwise.
  - The hint warns about a likely duplicate (same amount that day) or a slipped zero.
  - Chips and repeats are ranked by recency (half-life 60 and 30 days), so changed habits fade.
- The category is guessed by words when there is no exact match ("uber to the office" goes to Transport). The full transaction form now does this too, without overriding a category the user picked.
- Home: monthly bills and salary that are due (3+ months running, about 30 days apart, amounts within 10%) show with one-tap "Log it" (Undo toast). Overdue ones get the accent dot. Income is hidden while the PIN is locked.
- Budget form and the first-run quick budget suggest a limit from the last 3 budgeting months' spend, rounded, with a one-tap "Use ₹X".
- Tests: 73 unit (13 new), 17 e2e; driven in a phone browser on the sample data.

## Done (landing page, 2026-12-17, `landing/`, branch `landing-page`)

- A static landing page in plain HTML, CSS and JS (no framework, no packages): the dial as a horizon in the hero, a pinned five-figure tour with callouts, a draggable dial, a working keypad with a stopwatch, Tell Pace's four modes, Ask Pace, the privacy map, the pay cycle, the voice agent, and a light "daybreak" with a wall of screens.
- Every screen is the real app on seeded sample data (`landing/tools/capture.mjs`), in both themes, phone and desktop. The page's figures match those screens.
- Follows `DESIGN.md`: IBM Plex fonts (bundled), graphite and bone, one orange accent, no emoji, light/dark toggle, hide amounts, reduced motion.
- Checked at 1440 and 375 wide: no sideways scroll, no console errors.

- Review pass (2026-12-17):
  - Scroll motion reads positions only when the page's size changes, so a scroll frame does no layout reads.
  - Moving parts use transforms only. The horizon glow has no blur filter, and the grain has no blend mode (and is off on touch screens).
  - Phones get a section menu, a swipeable tour (one screen instead of a 4,200px pinned scroll) and 44px tap targets. The Tell tabs and the bank statement no longer clip or break words.
  - Everything above the finale uses the sample day (Wed 16 Dec, day 16/31). The finale, pay cycle and footer use the visitor's date.
  - Fig. 2 spotlights the dial instead of zooming, which had cut off ₹13,539.
  - The nav turns bone over the daybreak section.
  - The dial is scrubbable: tap or drag, and its trace rewinds with a dotted projection.
  - Other motion: the hero loads without JS and its cards count up, the voice agent's reply arrives word by word, packets travel the privacy map, and the pay-cycle bars and the footer ruler animate.

- Minimal redesign (2026-12-17, after the commit above):
  - Cut to 7 sections and 443 words of copy (was 11 and 1,094). The tour, Ask Pace, pay cycle, voice agent, colophon, pledges and spec line are gone; the tech stack is one line in the footer.
  - The idea is one day: ember light on the night horizon warms through the page and breaks into daylight at the end. Every gradient is that light, never decoration (DESIGN.md bans gradient text and glow blobs).
  - New centrepiece, "One number": a pinned gauge scrubbed by scroll. The budget fills with what's spent, what's left splits into 16 day slices, and today's slice lights up as ₹846.
  - Parallax, the sunrise arc, the wall, the laptop lid, the privacy line's word-by-word reveal and the nav progress run on CSS scroll-driven timelines (`@supports`, so older browsers show the still page). JS only drives the nav state and the gauge.
- Template-look pass: no status pill, floating stat cards, numbered eyebrows, pill tags, pulsing CTA, grain, blueprint hairlines, accent-coloured key words or "·"-joined mono strings; copy is plain sentences. A fixed `.sky` behind the page warms from oxblood to amber with scroll, headings rack-focus in (blur to sharp, scroll-linked), and a sun rises inside daybreak's horizon. Anything wide inside `.dawn__sky` must stay clipped (`overflow: clip`), or phones scroll sideways.

## Next (landing)

- Shipped with the app at `/welcome/` (the cloud build copies it in); the sign-in screen links to it ("What is Pace?"). Once deployed, check `/welcome` redirects to `/welcome/` and a shared link shows the `og.jpg` preview.

## Next (design)

1. Weekly check-in as a notification (needs push or email; the PWA has neither yet).

## Next (engineering)

- Assistant: streaming replies.
- Decide the offline build's future (separate product vs. offline cache of the cloud app).

## Decisions

- Kept the React + Vite SPA (no Next.js). Postgres on Neon, not Supabase (owner's choice, 2026-12-14). Kept the offline build for now.
- Money: `numeric(14,2)` in the DB, integer cents in client math.
- Code-based TanStack Router (no file-based codegen plugin).
