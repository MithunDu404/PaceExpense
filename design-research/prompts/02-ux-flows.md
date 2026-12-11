# Prompt 2: UX design (flows, usability, everyday interactions)

You are a senior UX researcher and interaction designer specialising in personal finance
products. Research what makes the user experience of the best expense trackers effortless
enough that people keep using them every day, and turn it into specific flow and
interaction recommendations for my app.

## My app (context)

Pace is a personal expense tracker: a web app and installable PWA, mobile-first but also
used on desktop. Indian users first (INR ₹ by default, bank SMS and UPI payments are
common), but it works with any currency. There is no bank-account sync: every transaction
is entered by the user or parsed from pasted text.

- Screens and features: Dashboard (current month, daily-spend strip vs budget pace,
  income / expenses / net / savings rate, income-vs-expense chart, goals preview);
  Transactions (search, filters by type/category/date, sort, edit, delete, long-press
  actions on mobile); an add/edit sheet (type, amount, category, description, date, optional
  notes/tags/budget); Quick Capture (type "coffee 120" or paste several bank SMS lines → a
  local parser plus an AI parser produce drafts → a review sheet where the user fixes and
  confirms); Plans (envelope budgets per month or custom range, multi-category; savings goals
  with contributions); Categories (emoji + colour, income/expense/both); Settings (currency,
  theme, income-hiding PIN, export/import JSON, clear data); an AI finance-assistant chat.
- Navigation: mobile bottom nav (Home / Spend / big + / Plans / More), desktop sidebar,
  real URLs per page.
- The problem: everything works, but it feels like a form-based admin tool. Logging an
  expense takes too many taps and decisions, insights are passive numbers rather than
  helpful, and nothing makes a user want to come back tomorrow.

## What to research

Study current versions (2024–2026) of: Copilot Money, Monarch Money, YNAB, Lunch Money,
Actual Budget, Revolut, Monzo, Cleo, Emma, Rocket Money, Spendee, Toshl, BudgetBakers
Wallet, Money Manager (Realbyte), Splitwise, and Indian apps (CRED, Jupiter, Fi, Axio /
Walnut, Google Pay / PhonePe spend views). Use NN/g, Baymard, Apple HIG, Material 3,
academic HCI research on self-tracking and personal finance (lapse and abandonment in
self-tracking, behaviour change), app reviews (App Store / Play Store / Reddit
r/personalfinance, r/ynab, r/IndiaInvestments) to see what real users praise and hate.

Answer these in depth:

1. **Logging speed.** Benchmark the number of taps and seconds to log a typical expense
   in each app. What patterns make it fastest: smart defaults, last-used category, amount
   first, natural-language entry, keypad design, recurring templates, widgets, share sheet,
   notification actions, SMS/UPI parsing? What is the ideal add-expense flow for a mobile
   PWA without bank sync?
2. **Review and correction.** How do the best apps handle reviewing auto-categorised or
   parsed transactions (inbox / to-review queues, bulk edit, rules, undo)? Best practice for
   a "review parsed drafts" sheet.
3. **Habit and retention.** Why do people abandon expense trackers (cite research)? What
   genuinely helps them keep going without dark patterns: weekly reviews, gentle nudges,
   streaks (do they help or hurt here?), summaries, notifications, ending-the-month rituals?
4. **Budgeting UX.** Envelope vs category vs "safe to spend" models. How the best apps show
   "how am I doing this month" in one glance, handle overspending without shame, and roll
   budgets over.
5. **Insights that help.** What makes an insight useful instead of noise? Patterns for
   anomalies, recurring-bill detection, subscription surfacing, month-over-month
   comparisons, and forecasts.
6. **Navigation and IA.** The best information architecture for an expense tracker with
   transactions, budgets, goals, analytics and an AI assistant. What belongs on Home? What
   belongs under the + button? Bottom nav vs other patterns; how many tabs.
7. **Everyday interactions.** Search and filter design, date pickers, amount input
   (Indian numbering 1,00,000 vs international), swipe actions vs long-press, undo vs
   confirm dialogs for deletion, pull-to-refresh, keyboard shortcuts on desktop, command
   palette, empty states and first-run onboarding that gets to value in under a minute.
8. **Privacy and trust UX.** Hiding balances in public (income PIN, privacy blur), data
   export, clear offline/sync status, and how top apps communicate safety without
   friction.
9. **AI in the flow.** Where AI genuinely helps in finance UX (natural-language entry,
   categorisation, Q&A) and where it annoys. Patterns for showing confidence, letting
   users correct AI, and keeping AI optional.
10. **Accessibility.** Screen-reader treatment of amounts and charts, motor accessibility
    for one-handed use, cognitive load.

## Evidence rules

- Cite every factual claim (research papers, guidelines, product pages, reviews, case
  studies). Quote user reviews where they reveal a real pain or delight.
- Give numbers where they exist (tap counts, completion times, retention data, study
  results) and say how they were measured.
- Separate evidence from opinion; flag anything unverified. Do not invent statistics.

## Output format

1. Executive summary (10 bullets max).
2. Findings per question with named-product examples and sources.
3. A benchmark table: app × (taps to log an expense, entry method, review pattern,
   budgeting model, standout UX idea, main user complaint).
4. **Redesigned flows for Pace**, written step by step: (a) log an expense in ≤ 3 taps,
   (b) Quick Capture paste → review → save, (c) first-run onboarding, (d) weekly or
   monthly review ritual, (e) checking "how am I doing" in under 3 seconds.
5. Recommended information architecture and navigation for mobile and desktop.
6. Top 20 UX recommendations ranked by impact vs effort, each mapped to a Pace screen.
7. UX anti-patterns to avoid in finance apps (with reasons).
