# PaceExpense

PaceExpense is a personal finance application for tracking income, expenses, budgets, categories, and savings goals in one place. It is built with React, TypeScript, Vite, Tailwind CSS, and Neon, with a responsive UI that works across desktop and mobile.

The app is designed to answer a simple question: where is your money going, and how can you control it better? It gives you a dashboard view of your finances, detailed transaction tools, visual analytics, budget tracking, goal planning, and secure authentication.

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white) ![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white) ![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white) ![Neon](https://img.shields.io/badge/Neon-Postgres-00E599) ![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-38BDF8?logo=tailwindcss&logoColor=white)

---

## What the app does

PaceExpense is not just a list of transactions. It is a small finance system with a complete workflow:

1. Sign in or create an account with email and password.
2. Add income and expense transactions.
3. Organize transactions with categories.
4. Create monthly or custom-range budgets.
5. Track savings goals and manually contribute toward them.
6. View analytics and trends to understand spending patterns.
7. Lock income visibility with a PIN if needed for privacy.

By default the app is offline: your data stays in this browser and there is no account. The online version keeps it in a Neon database, tied to your account, so the phone, the laptop and a voice agent share it.

---

## Main features

### Dashboard

The dashboard is the landing page after login. It summarizes:

- Monthly income
- Monthly expenses
- Net balance
- Savings rate
- Recent transactions
- Income vs expense charts
- Category spending breakdown

It is built to give a quick financial snapshot without making you dig through multiple pages.

### Transactions

The transactions area is where you add and manage your financial activity. You can:

- Create income or expense entries
- Edit existing transactions
- Delete entries you no longer need
- Filter and review your history
- Attach categories and budgets where relevant

This is the core data-entry surface of the app.

### AI with your own keys

Optional. Add an [OpenRouter](https://openrouter.ai/keys) key in Settings (free models work) and you can:

- Say, type or paste what you spent, photograph a bill, or import a bank statement (CSV)
- Ask Pace questions, have it plan your month, or tell it to add and change things; nothing is saved until you tap Apply
- Tidy up duplicates and bank-style names

A Deepgram key is optional, for sharper voice input. Keys stay in your browser, and each feature sends only what it needs to the service you chose.

### Categories

Categories help organize your transactions into meaningful groups such as food, rent, travel, and salary. The app supports custom categories for both income and expenses, so the financial breakdown stays personal to your usage.

### Budgets

Budgets help you control spending in a structured way. PaceExpense supports:

- Monthly budgets
- Custom date-range budgets
- Category-based allocation
- Progress tracking against each budget
- Budget summaries for the current view

This makes it easier to see whether a category is under control or trending over budget.

### Analytics

Analytics provides charts and breakdowns so you can see patterns over time. This includes:

- Income versus expenses across months
- Category-wise spending distribution
- Trend-based financial summaries

The goal is to move beyond raw transaction lists and toward actual insight.

### Savings Goals

Goals let you save toward targets such as an emergency fund, trip, gadget, or any personal milestone. You can:

- Create a goal with a target amount and deadline
- Contribute money manually over time
- Mark a goal complete
- Track active, completed, and expired goals
- See progress and completion status at a glance

### Authentication

The online version signs in with email and password through Neon Auth:

- Sign up, confirmed with a code by email if you turn that on in Neon
- Sign in and sign out, per device
- Password reset with a code by email
- Change password in Settings

### Income privacy lock

The app includes an income lock feature with PIN protection. This is useful if you want to hide income values on shared screens while still keeping expense data visible.

---

## User experience

The UI is intentionally responsive and polished:

- A branded login page with the full logo
- A compact app icon in the shell and browser tab
- Glass-style cards and panels
- Mobile navigation with a bottom tab bar
- Desktop sidebar navigation
- Animated feedback for loading and state changes

The experience is optimized for both desktop review and mobile day-to-day use.

---

## Tech stack

| Layer | Technology |
|---|---|
| Language | TypeScript (strict) everywhere: app, server, tests |
| UI | React 19, Tailwind CSS v4 (token design system), Lucide icons |
| Build | Vite 7 |
| Routing | TanStack Router (type-safe, path-based, lazy routes) |
| Server state | TanStack Query |
| Validation | Zod (AI responses) |
| Database | Neon Postgres with Row Level Security, read and written through Neon's Data API |
| Auth | Neon Auth (Better Auth) |
| AI | OpenRouter and Deepgram from the browser with your own keys |
| Offline variant | Dexie (IndexedDB) + vite-plugin-pwa |
| Tests | Vitest (unit), Playwright (end-to-end) |
| CI | GitHub Actions |
| Hosting | Vercel (app and the voice agent's server), Neon (database and sign-in) |

---

## Project structure

```
src/
├── app/              # App shell: router, layout, nav, toasts, PWA prompts
├── features/         # One folder per feature, holding its pages, components and logic
│   ├── analytics/  assistant/  auth/  capture/  categories/
│   ├── dashboard/  plans/ (budgets, goals)  settings/  transactions/
├── shared/
│   ├── ui/           # Design-system primitives (Card, Button, Money, Sheet, …)
│   ├── context/      # Auth, app data and theme providers
│   ├── data/         # Data layer: Neon (online) and Dexie (offline) implementations
│   ├── lib/          # money, budgets, currency, sign-in and data requests, utilities
│   ├── hooks/        # Derived-data hooks
│   ├── ai/           # OpenRouter client and settings
│   └── types/        # Domain types and database rows
├── agent/            # The voice agent's tools
└── styles/           # Design tokens
server/               # The voice agent's MCP server
api/                  # The Vercel functions: the MCP server, and the way to Neon's sign-in
db/schema.sql         # The complete online database
vercel.json           # Hosting: build, forwarding to Neon, headers
neon.ts               # Which Neon services the project uses
e2e/                  # Playwright tests
```

Imports use the `@/` alias for `src/`.

---

## How the app works

### Auth flow

Auth state is managed globally through `AuthContext`.

The sign-in is a cookie that no script can read. From it the app gets a token for the data that lasts 15 minutes and is renewed as needed. Both go through the app's own address (`/api/auth` and `/api/data`, forwarded to Neon), because Safari blocks sign-in cookies from other sites.

### App state

`AppContext` is the central source of truth for transactions, categories, budgets, goals and settings. It loads each through TanStack Query once auth resolves, updates the query cache after every successful save, and shows an error state with a retry button if loading fails.

### Data access

All database access goes through `src/shared/data/` (`cloud.ts` for Neon, `local.ts` for the offline build). Errors are thrown, never swallowed. Online, one SQL function sends everything in one request, so the PostgREST row limit (1000 by default) never truncates a list, and sends nothing when nothing changed. The last data seen is kept on the device until you sign out, so the app opens at once.

### Money

Amounts are stored as `numeric(14,2)` in Postgres and summed in whole cents on the client (`src/shared/lib/money.ts`), so totals never pick up floating-point drift.

---

## Local development

### Prerequisites

- Node.js 22 or newer
- Nothing else for the default offline app (data stays in the browser)
- For the online version only: a Neon project

### 1. Clone the repository

```bash
git clone https://github.com/MithunDu404/PaceExpense.git
cd PaceExpense
```

### 2. Install dependencies

```bash
npm install
```

### 3. Point it at your Neon project (online version only)

The offline app needs nothing. For `npm run dev:cloud`, put your project's address in `vercel.json`, as [Put it online](#put-it-online) describes. Signing in from your own computer works while "Allow Localhost" is on in Neon. It uses the same data as the published app.

### 4. Run the app locally

```bash
npm run dev
```

Open `http://localhost:5173` in your browser.

---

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

---

## Voice agent

Pace can be run by voice from Claude, or any agent that speaks MCP: ask what you spent, add entries, change budgets and goals, undo. The server is part of the app on Vercel, at `/api/mcp`. It runs the app's own calculations and no AI, so its figures always match the app.

No AI key is needed here. The agent you talk to understands the sentence and fills in the amount, name and date; Pace picks the category from your past entries, works out the budget and saves. The OpenRouter and Deepgram keys in Settings are only for the AI inside the app.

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

### Check it

`npm test` runs the real server and `db/schema.sql` against an in-memory Postgres; nothing needs to be installed or deployed.

---

## Branding and icons

The app includes two logo assets in `src/assets/`:

- `icon_full.png` for large branding surfaces like the login page
- `icon.png` for compact surfaces like the app shell and favicon

The browser icon and Apple touch icon are served from `public/` so they work in both development and production.

---

## Important notes

- Currency formatting is handled through the app’s currency hook, so amounts stay consistent across the UI.
- Navigation uses TanStack Router with real paths (`/transactions`, `/budgets`, …); old `/#page` links are redirected.
- Neon's free database sleeps when nobody uses it, so the first request after a pause takes a moment longer.

---

## License

This project is open source and available under the [MIT License](LICENSE).
