# Pace

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white) ![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white) ![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white) ![Neon](https://img.shields.io/badge/Neon-Postgres-00E599) ![PWA](https://img.shields.io/badge/PWA-offline-5A0FC8) ![License](https://img.shields.io/badge/license-MIT-blue)

<p align="center">
  <img src="shots/demo.gif" alt="Demo on a phone: Home shows ₹13,539 left and ₹846 a day; a ₹120 Food & Dining spend is logged with the keypad; Home updates to ₹13,419 and ₹838 a day; then Insights opens" width="320">
  <br>
  <sub>The real app, recorded with sample data.</sub>
</p>

Pace is an expense tracker for keeping one month's spending on track. It takes what's left of your budgets, divides it by the days left in the month, and shows one number: what you can spend today. Logging a spend is three taps: amount, category, save.

The default version runs in your browser with no account and no bank login, and keeps your data there. An online version adds an account, so your phone and laptop see the same entries.

**Landing page:** [pace-expense.vercel.app/welcome](https://pace-expense.vercel.app/welcome/) · **The app:** [pace-expense.vercel.app](https://pace-expense.vercel.app) · **Design notes:** [`DESIGN.md`](DESIGN.md)

<p align="center">
  <img src="landing/assets/shots/desk-home-dark.webp" alt="Pace on a desktop: Home with the pace dial, budgets and recent entries" width="880">
</p>

<p align="center">
  <img src="landing/assets/shots/home-dark.webp" alt="Home on a phone: ₹13,539 left, ₹846 a day for 16 days" width="190">
  <img src="landing/assets/shots/add-dark-sm.webp" alt="The Add sheet: amount keypad and frequent categories" width="190">
  <img src="landing/assets/shots/insights-light.webp" alt="Insights: this month against the same days last month" width="190">
  <img src="landing/assets/shots/plan-dark.webp" alt="Plan: budgets with their pace" width="190">
</p>

<sub>Screens are the real app on seeded sample data, captured with [`landing/tools/capture.mjs`](landing/tools/capture.mjs).</sub>

---

## What it does

- **One number for today.** Home shows what is left of this month's budgets and what that means per day. The pace dial draws the month as one tick per day, your spending as a stepped trace against an even-pace line, and an orange needle on today. Drag it to see where you stood on any day.
- **Three taps to log.** The Add sheet opens on a keypad: amount, category, save. It suggests your most-used categories, repeats ones you log often ("Filter coffee · ₹60"), remembers a category from the description, and warns when the same amount is already logged that day or a spend is far above what that category usually takes.
- **Tell Pace.** Type "chai 40, auto 120 and groceries 840 yesterday", say it, photograph a bill or drop in a bank statement (CSV). Pace's own parser reads typed text first and asks an AI model only when it isn't sure. You check every entry before it's saved.
- **Ask Pace.** Ask about your spending or tell it to change things. The app computes the totals and hands the model exact figures, so it never does the maths. Changes come back as cards; nothing is written until you tap Apply, and each one can be undone.
- **Plan.** Monthly or date-range budgets over any set of categories, and savings goals. The budgeting month can start on payday (say the 25th) instead of the 1st.
- **Insights.** This month against the same days last month, category ranks, a Monday check-in on last week, and notes that only speak when something crosses a threshold.
- **Private by default.** The default build works offline with no account and no bank login. AI runs on your own keys (OpenRouter, Google AI Studio, Deepgram), called straight from your browser. Income can be locked behind a PIN, and one tap hides every amount on screen.
- **Hard to lose.** It reminds you to back up, can keep a backup file up to date on its own (desktop Chrome and Edge), takes a snapshot every day and before every restore or import, and undoes a restore with one tap.
- **A voice agent.** Claude or Gemini can read and change your data by voice through Pace's own MCP server, with undo and confirmations for big deletions.
- **An installable app** (PWA) with dark and light themes, built from a small design system with WCAG AA colour pairs.

## Two builds from one codebase

| | Offline (default) | Online |
|---|---|---|
| Data | IndexedDB in this browser (Dexie) | Neon Postgres, per account |
| Account | none | email and password (Neon Auth) |
| Backend | none: a static site | Neon's Data API, plus Vercel functions for sign-in and the voice agent |
| Build | `npm run build` → `dist/` | `npm run build:cloud` → `dist-cloud/` (what Vercel deploys) |

Both builds share every screen. The data layer is one interface with two implementations, swapped at build time through Vite aliases (`@data-impl`, `@auth-impl`).

## Engineering notes

- **Money is counted in whole cents.** Amounts are `numeric(14,2)` in Postgres and summed as integers on the client (`src/shared/lib/money.ts`), so totals never drift.
- **No Neon client library.** The app talks PostgREST to Neon's Data API, and Row Level Security does the access control. Lists are read through one SQL function that returns a single JSON value, which avoids PostgREST's 1,000-row cap. A per-user revision number means coming back to the tab is one tiny request when nothing changed.
- **The server holds no database password.** The voice agent's server calls SQL functions as Neon's `anonymous` role; each one checks the agent key itself. A write applies fully or not at all and logs every row before and after, which is what powers undo.
- **Changes are all-or-nothing.** Restoring a backup, importing a statement or deleting a category and moving its entries is one data-layer call, in one transaction.
- **Fast with years of entries.** Nothing parses dates or builds formatters once per entry; long lists defer their work while you type; the sheets that need Zod or the AI code load only when opened.
- **Tested end to end.** 225 Vitest tests cover the money maths, budgets, the parser, backups and the voice agent's server, which runs against `db/schema.sql` on an in-memory Postgres (PGlite). Playwright drives the offline build, including the ways data could be lost. GitHub Actions runs lint, typecheck, both test suites and both builds on every push to `main` and every pull request.

## Tech stack

| Layer | Technology |
|---|---|
| Language | TypeScript (strict) everywhere: app, server, tests |
| UI | React 19, Tailwind CSS v4 on design tokens, Lucide icons |
| Build | Vite 7, vite-plugin-pwa |
| Routing and data | TanStack Router (path-based, lazy pages), TanStack Query |
| Validation | Zod |
| Offline storage | Dexie (IndexedDB) |
| Database and auth | Neon Postgres with Row Level Security, Neon Data API, Neon Auth (Better Auth) |
| AI | OpenRouter, Google AI Studio (Gemini, including Live voice), Deepgram; all on the user's own keys |
| Voice agent | MCP server on a Vercel function |
| Tests and CI | Vitest, PGlite, Playwright, GitHub Actions |

## Project structure

```
src/
├── app/              # Shell: routes, layout, navigation, toasts, PWA prompts
├── features/         # One folder per feature: pages, components, logic
│   ├── dashboard/  transactions/  capture/  plans/  analytics/
│   ├── assistant/  categories/  settings/  auth/  agent-sign-in/
├── shared/
│   ├── ui/           # Design-system primitives (Card, Money, Sheet, PaceMeter, …)
│   ├── context/      # Auth, app data, backups, theme
│   ├── data/         # Data layer: Neon (cloud.ts) and Dexie (local.ts)
│   ├── lib/          # Money, budgets, pay cycle, insights, parsing, sign-in
│   ├── hooks/        # Derived data, voice, keyboard inset
│   ├── ai/           # Model calls, provider settings
│   └── types/
├── agent/            # The voice agent's tools
└── styles/           # Design tokens
server/               # The voice agent's MCP server and Neon sign-in
api/                  # Vercel functions
db/schema.sql         # The whole online database
landing/              # The landing page: plain HTML, CSS and JS
e2e/                  # Playwright tests
```

---

## Run it locally

Node.js 22 or newer. The default offline app needs nothing else.

```bash
git clone https://github.com/MithunDu404/PaceExpense.git
cd PaceExpense
npm ci
npm run dev
```

Open `http://localhost:5173`. For the online version (`npm run dev:cloud`), point `vercel.json` at your own Neon project as [Put it online](#put-it-online) describes.

The landing page needs no build: `python -m http.server 5190 --directory landing`. The cloud build copies it into `dist-cloud/welcome/`, so it ships with the app at `/welcome/`.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `npm run dev:cloud` | Dev server (offline app, the default / online version) |
| `npm run build` / `npm run build:cloud` | Type-check and production build (`dist/` / `dist-cloud/`) |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript for the app and the server |
| `npm test` | Unit tests (Vitest), with the real agent server and database schema on an in-memory Postgres |
| `npm run test:e2e` | End-to-end tests (Playwright, against the offline build) |
| `npm run agent:build` | Bundle the voice agent's server (part of `build:cloud`) |

## Put it online

Free on both sites, and all of it happens in the browser.

**1. Database and sign-in, on [neon.com](https://neon.com)**

1. Create a project. Region: Singapore (`ap-southeast-1`), where `vercel.json` runs the voice agent's server. Postgres version: 18 or lower.
2. Open Postgres database → Data API. Tick "Use Neon Auth" and click "Enable Data API".
3. Open the SQL Editor, paste everything in `db/schema.sql`, and run it once.
4. Go back to the Data API page and click "Refresh schema cache". Copy the Data API URL; it ends in `/rest/v1`.
5. In `vercel.json`, put that URL in the `/api/data` line, followed by `/:path*`. It is an address, not a secret. Never put the database connection string there.

With the Neon command-line tool the same takes `neon link`, `neon deploy` (it turns on what `neon.ts` lists), `neon psql production -- --single-transaction -f db/schema.sql` and `neon data-api refresh-schema`.

**2. The app, on [vercel.com](https://vercel.com)**

1. Import this GitHub repository and leave the build settings as they are.
2. Deploy, and note the address it gives you, such as `https://your-app.vercel.app`. Every push to GitHub updates it from then on.

**3. Connect the two**

1. In Neon, open Auth → Configuration → Domains and add that address, with `https://` and without a slash at the end. Signing in fails without this.
2. Open the app and create your account.
3. In Neon, under Settings → Better Auth, turn off "Sign-up with Email" so nobody else can make an account, and turn off "Allow Localhost".
4. To bring entries from the offline app: use "Back up now" there, then Settings → Backups → "Restore from a file" here.

For a voice agent nearer to a database in another region, change `regions` in `vercel.json`. The offline version needs none of this: `npm run build` makes a plain static site in `dist/` that any host can serve.

Neon's free database sleeps when nobody uses it, so the first request after a pause takes a moment longer.

---

## Voice agent

Pace can be run by voice from Claude, or any agent that speaks MCP: ask what you spent, add entries, change budgets and goals, undo. The server is part of the app on Vercel, at `/api/mcp`. It runs the app's own calculations and no AI, so its figures always match the app.

No AI key is needed here. The agent you talk to understands the sentence and fills in the amount, name and date; Pace picks the category from your past entries, works out the budget and saves.

### Set it up

First [put the app online](#put-it-online). Then:

1. In Settings → Voice agent, make a key and copy it.
2. In Claude on the web, under Connectors, add a custom connector. Paste the server address from Settings, choose API key, send it as `x-api-key`, and paste the key. The connector then shows up in the phone app too.
3. Open the connector's tool permissions and set the tools you trust to "Always allow", at least the ones that read and "Add spending or income". Otherwise Claude asks before each use, which gets in the way by voice.

**Gemini** needs no key. In its settings, under Connected Apps, add a custom app and paste the server address. Leave Client ID and Client secret empty. Pace opens and asks whether to let Gemini in, and whether it can see income. It then shows up beside your keys in Settings, where you can remove it.

An older database needs `db/2026-12-agent-sign-in.sql` run once first.

Try: "How am I doing this month?", "I spent 200 on an auto and 450 on lunch", "Undo that", "Set a 3,000 budget for transport".

### What it can and can't do

- It can read everything, and add, change and delete entries, budgets, goals and categories, and set the month start and income goal.
- It can't clear all data, restore backups, or see or change the income PIN. Untick "Can see income" to keep income from it.
- In chats that can show it (Claude on the web, desktop and phone), what was saved appears as a card: amount, name, category, date and what is left in the budget, with Edit and Delete. Using the card takes no AI. Elsewhere the same is said in words.
- Up to three entries are deleted straight away, since "undo" brings them back. More than that, or a budget, goal or category, needs a yes first. The latest 20 changes are listed in Settings, each with Undo, unless the same thing was edited since.
- A request repeated within two minutes is saved once.

---

## License

[MIT](LICENSE) © 2026 Mithun Dutta
