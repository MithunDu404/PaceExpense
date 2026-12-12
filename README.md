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
| Tables | TanStack Table |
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

The app checks the browser URL for recovery parameters and shows the reset-password screen when a user comes from a recovery email.

### App state

`AppContext` is the central source of truth for transactions, categories, budgets, goals and settings. It loads each through TanStack Query once auth resolves, updates the query cache after every successful save, and shows an error state with a retry button if loading fails.

### Data access

All database access goes through `src/shared/data/` (`cloud.ts` for Supabase, `local.ts` for the offline build). Errors are thrown, never swallowed. Lists are read page by page, so the PostgREST row limit (1000 by default) never truncates them silently.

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

You can find both values in the Supabase dashboard under **Project Settings → API**.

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
| `npm run functions:deploy` | Deploy the edge functions |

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

- **Site URL:** `https://expense-tracker-seven-liart-65.vercel.app`
- **Redirect URLs:** `https://expense-tracker-seven-liart-65.vercel.app/**`

If you use both local development and deployment, include both sets of URLs in the allow list.

---

## Deployment

The app is ready to deploy on Vercel or any static hosting provider that supports Vite apps.

### Vercel steps

1. Push the repository to GitHub.
2. Import the project into Vercel.
3. Add the environment variables:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Deploy the app.
5. Update the Supabase Auth URL configuration with your production domain.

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
