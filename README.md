# PaceExpense

PaceExpense is a personal finance application for tracking income, expenses, budgets, categories, and savings goals in one place. It is built with React, TypeScript, Vite, Tailwind CSS, and Supabase, with a responsive UI that works across desktop and mobile.

The app is designed to answer a simple question: where is your money going, and how can you control it better? It gives you a dashboard view of your finances, detailed transaction tools, visual analytics, budget tracking, goal planning, and secure authentication.

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white) ![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white) ![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white) ![Supabase](https://img.shields.io/badge/Supabase-Cloud-3ECF8E?logo=supabase&logoColor=white) ![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-38BDF8?logo=tailwindcss&logoColor=white)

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

All user data is stored in Supabase and is tied to the authenticated user.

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

The app uses Supabase Auth for secure email/password authentication. It includes:

- Sign up
- Sign in
- Password reset by email
- Password update flow for reset links

There is also a recovery flow so reset-password links open the password reset screen instead of the normal login screen.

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
| Language | TypeScript (strict) everywhere: app, edge functions, tests |
| UI | React 19, Tailwind CSS v4 (token design system), Lucide icons |
| Build | Vite 7 |
| Routing | TanStack Router (type-safe, path-based, lazy routes) |
| Server state | TanStack Query |
| Validation | Zod (AI responses on the client and the server) |
| Database | Supabase Postgres with Row Level Security, schema as migrations |
| Auth | Supabase Auth |
| AI | OpenRouter and Deepgram from the browser with your own keys; the cloud build can also use Supabase Edge Functions (Vercel AI SDK) |
| Offline variant | Dexie (IndexedDB) + vite-plugin-pwa |
| Tests | Vitest (unit), Playwright (end-to-end) |
| CI | GitHub Actions |
| Hosting | Vercel (frontend), Supabase (backend) |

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
│   ├── data/         # Data layer: Supabase (cloud) and Dexie (offline) implementations
│   ├── lib/          # money, budgets, currency, supabase client, utilities
│   ├── hooks/        # Derived-data hooks
│   ├── ai/           # AI client adapters (cloud / offline stub)
│   └── types/        # Domain types and generated database types
└── styles/           # Design tokens
supabase/
├── migrations/       # The complete database schema, in order
├── functions/        # Edge functions (finance-chat, capture-parse) and _shared helpers
└── config.jsonc      # Supabase CLI project config
e2e/                  # Playwright tests
```

Imports use the `@/` alias for `src/`.

---

## How the app works

### Auth flow

Auth state is managed globally through `AuthContext`.

- `signUp` creates a new Supabase auth user.
- `signIn` logs in with email and password.
- `sendPasswordReset` requests a reset email.
- `updatePassword` updates the password while the user is in recovery mode.

The reset-password screen shows when Supabase confirms the user came from a recovery email; the URL alone doesn't open it.

### App state

`AppContext` is the central source of truth for transactions, categories, budgets, goals and settings. It loads each through TanStack Query once auth resolves, updates the query cache after every successful save, and shows an error state with a retry button if loading fails.

### Data access

All database access goes through `src/shared/data/` (`cloud.ts` for Supabase, `local.ts` for the offline build). Errors are thrown, never swallowed. Online, one SQL function sends everything in one request, so the PostgREST row limit (1000 by default) never truncates a list, and sends nothing when nothing changed. The last data seen is kept on the device until you sign out, so the app opens at once.

### Money

Amounts are stored as `numeric(14,2)` in Postgres and summed in whole cents on the client (`src/shared/lib/money.ts`), so totals never pick up floating-point drift.

---

## Local development

### Prerequisites

- Node.js 22 or newer
- Nothing else for the default offline app (data stays in the browser)
- For the cloud build only: a Supabase project, and optionally Docker Desktop for a local database

### 1. Clone the repository

```bash
git clone https://github.com/MithunDu404/PaceExpense.git
cd PaceExpense
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables (cloud build only)

The offline app needs none. For `npm run dev:cloud`, create a `.env` file in the project root:

```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

You can find both values in the Supabase dashboard under **Project Settings → API**. `npm run build:cloud` stops if one is missing or if the key is a secret one.

Optional: `VITE_SUPABASE_REGION` (faster voice agent) and `VITE_CLOUD_AI=1` (only if you also deploy `finance-chat` and `capture-parse`; without it the AI features use your own key from Settings).

### 4. Run the app locally

```bash
npm run dev
```

Open `http://localhost:5173` in your browser.

---

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `npm run dev:cloud` | Dev server (offline app, the default / Supabase build) |
| `npm run build` / `npm run build:cloud` | Type-check and production build (`dist/` / `dist-cloud/`) |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript for the app |
| `npm run typecheck:functions` | Deno type-check for the edge functions |
| `npm test` | Unit tests (Vitest) |
| `npm run test:e2e` | End-to-end tests (Playwright, against the offline build) |
| `npm run db:start` / `npm run db:reset` | Local Supabase stack (needs Docker) |
| `npm run db:push` | Apply new migrations to the linked project |
| `npm run db:types` | Regenerate `src/shared/types/database.ts` from the linked project |
| `npm run functions:deploy` | Deploy the two AI edge functions |
| `npm run agent:test` | Test the voice agent's server against an in-memory Postgres |
| `npm run agent:deploy` | Build and deploy the voice agent's server |

## Database

The whole schema lives in `supabase/migrations/`. On a new project, `npx supabase link` followed by `npm run db:push` creates everything.

On the existing project, the first four migrations already exist in the database (they were applied by hand), so mark them as applied once, then push only the new ones:

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase migration repair --status applied 20260101000000 20260101000100 20260101000200 20260824190000
npm run db:push
npm run db:types
```

Apply migrations before deploying the edge functions, because the functions call the SQL functions those migrations create.

---

## Supabase configuration

For password reset and auth redirects to work correctly, configure Supabase Auth URLs carefully.

### Development

- **Site URL:** `http://localhost:5173`
- **Redirect URLs:** `http://localhost:5173/**`

### Production

- **Site URL:** your Vercel address, for example `https://your-app.vercel.app`
- **Redirect URLs:** the same address followed by `/**`

If you use both local development and deployment, include both sets of URLs in the allow list.

---

## Deployment

The app is ready to deploy on Vercel or any static hosting provider that supports Vite apps.

### Vercel steps

`vercel.json` builds the online (Supabase) version, so the phone, the laptop and the voice agent share the same data.

1. Push the repository to GitHub and import it into Vercel. Leave the build settings as they are.
2. Add the environment variables `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_SUPABASE_REGION` (for example `ap-south-1`).
3. Deploy.
4. In Supabase, under Authentication → URL Configuration, set the Site URL to your Vercel address.

To host the offline version instead, change `vercel.json` to `npm run build` and `dist`.

---

## Voice agent

Pace can be run by voice from Claude, or any agent that speaks MCP: ask what you spent, add entries, change budgets and goals, undo. The server is one Supabase Edge Function (`pace-mcp`). It runs the app's own calculations and no AI, so its figures always match the app.

No AI key is needed here. The agent you talk to understands the sentence and fills in the amount, name and date; Pace picks the category from your past entries, works out the budget and saves. The OpenRouter and Deepgram keys in Settings are only for the AI inside the app.

### Set it up

1. Create a free Supabase project. Pick the region closest to you (Mumbai is `ap-south-1`).
2. Put the project's values in `.env`: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (the publishable key, `sb_publishable_…`) and `VITE_SUPABASE_REGION`. Never put the secret key there.
3. Create the tables and the server:
   ```bash
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npm run db:push
   npm run agent:deploy
   ```
4. In Supabase, under Authentication → URL Configuration, set the Site URL to your Vercel address so the confirmation email leads back to the app. Open the app there, create your account and confirm the email. Then turn off new sign-ups in Supabase, under Authentication.
5. To bring entries from the offline app: use "Back up now" there, then Settings → Backups → "Restore from a file" here.
6. In Settings → Voice agent, make a key and copy it.
7. In Claude on the web, under Connectors, add a custom connector. Paste the server address from Settings, choose API key, send it as `x-api-key`, and paste the key. The connector then shows up in the phone app too.
8. Open the connector's tool permissions and set the tools you trust to "Always allow", at least the ones that read and "Add spending or income". Otherwise Claude asks before each use, which gets in the way by voice.

Try: "How am I doing this month?", "I spent 200 on an auto and 450 on lunch", "Undo that", "Set a 3,000 budget for transport".

### What it can and can't do

- It can read everything, and add, change and delete entries, budgets, goals and categories, and set the month start and income goal.
- It can't clear all data, restore backups, or see or change the income PIN. Untick "Can see income" to keep income from it.
- In chats that can show it (Claude on the web, desktop and phone), what was saved appears as a card: amount, name, category, date and what is left in the budget, with Edit and Delete. Using the card takes no AI. Elsewhere the same is said in words.
- Up to three entries are deleted straight away, since "undo" brings them back. More than that, or a budget, goal or category, needs a yes first. The latest 20 changes are listed in Settings, each with Undo, unless the same thing was edited since.
- A request repeated within two minutes is saved once.

### Check it

`npm run agent:test` runs the real server and migrations against an in-memory Postgres; nothing needs to be installed or deployed.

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
- Supabase schema and auth settings must be configured correctly for login, recovery, and persistence to work as expected.

---

## License

This project is open source and available under the [MIT License](LICENSE).
