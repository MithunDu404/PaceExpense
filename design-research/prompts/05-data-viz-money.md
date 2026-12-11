# Prompt 5: Data visualisation and financial information design

You are an information designer and data-visualisation specialist who has designed money
views for consumer finance products. Research how the best finance apps present numbers,
budgets, trends and insights so people understand their money at a glance and trust what
they see, and turn it into chart and number specs for my app.

## My app (context)

Pace is a personal expense tracker: a web app and installable PWA, mobile-first, also used
on desktop. React 19, TypeScript, Tailwind CSS v4 with design tokens, Recharts for charts.
Dark theme by default with a light theme. Indian users first (INR ₹, Indian digit grouping
1,00,000 and lakh/crore are familiar), but any currency is supported. Amounts are exact to
the paisa/cent.

- Current visuals: a "SpendSpine" strip of daily-spend bars for the current month with a
  budget-pace line; stat cards for income, expenses, net balance (with change vs last
  month) and savings rate (with 3-month average); an income-vs-expense chart; category
  breakdowns (pie/donut and bars) on Analytics; budget progress bars (spent / left);
  savings-goal progress with deadlines; an AI assistant that can reply with small pie or
  bar charts. An income-hiding PIN masks income figures.
- The problem: charts look like library defaults, numbers lack hierarchy, and screens show
  data without telling the user what it means or what to do.

## What to research

Study current (2024–2026) money views in Copilot Money, Monarch Money, YNAB, Lunch Money,
Actual Budget, Revolut, Monzo, Emma, Cleo, Rocket Money, Apple Card's spending view,
Robinhood, Stripe Dashboard, Mercury, and Indian apps (CRED, Jupiter, Fi, Groww). Use
data-vis authorities: Edward Tufte, Stephen Few (dashboard design, bullet graphs), Cole
Nussbaumer Knaflic (Storytelling with Data), Datawrapper Academy, the Financial Times
Visual Vocabulary, Observable/Plot guidance, IBM Carbon and Material data-vis guidelines,
research on pie vs bar perception and on mobile chart comprehension, and accessible
data-vis guidance (Chartability, W3C).

Answer these in depth:

1. **The hero number.** How top apps choose and present the main figure (spent this month,
   safe-to-spend, left in budget, net). Typography of big money numbers: size, weight,
   tabular figures, currency-symbol treatment, decimals (show or hide paise/cents),
   negative values, compact formats (₹1.2L, 12.4k), Indian vs international grouping.
2. **Spending over time.** The best ways to show this month vs pace vs last month on a phone
   (cumulative line vs daily bars vs burn-down, pace lines, projections). Evaluate my
   daily-bars-plus-pace-line idea against alternatives.
3. **Budgets and goals.** Bullet graphs, progress bars, rings, envelopes, "safe to spend
   per day": which communicates status fastest and with least anxiety? Overspend states.
4. **Category breakdown.** Donut vs bar vs treemap vs ranked list for 5–15 categories on
   mobile; how to handle "Other"; colour assignment for many categories that stays
   distinguishable and colour-blind safe.
5. **Comparisons and trends.** Month-over-month, income vs expense, savings rate:
   chart types that avoid misleading readers (axes, baselines, dual-axis pitfalls).
6. **Insight layer.** How the best apps add plain-language annotations ("You spent 18% less
   on food than usual") on or next to charts; rules for when an insight is worth showing.
7. **Interaction.** Touch tooltips/scrubbing on mobile, tap-to-filter (chart → filtered
   transaction list), month switching, zoom, desktop hover; how to keep charts usable one-
   handed.
8. **Style.** How to make charts look bespoke and part of the brand rather than library
   defaults: gridlines, axis labels, direct labelling vs legends, line weights, bar corner
   radius, gaps, colour, dark-mode chart design. Concrete specs.
9. **Trust and privacy.** Showing exactness and data freshness; masking values (privacy
   mode) while keeping charts meaningful; empty and sparse-data states (first week of use,
   one transaction).
10. **Accessibility.** Screen-reader summaries of charts, data tables as alternatives,
    non-colour encodings, WCAG 2.2 for graphics (1.4.11 non-text contrast).
11. **Implementation with Recharts.** What Recharts can do well, its limits, and whether
    a hand-built SVG or a lighter library (e.g. visx, Observable Plot, uPlot) would serve a
    bespoke, performant look better on mobile. Bundle-size and performance notes.

## Evidence rules

- Cite every claim with sources (research papers, guidelines, product screens, articles).
- Separate perception research findings from style opinion.
- Do not invent product details; flag what you could not verify.

## Output format

1. Executive summary (10 bullets max).
2. Findings per question with named examples and sources.
3. A "which chart for which question" table for the questions Pace's users ask (How much
   have I spent? Am I on track? Where did it go? Is this normal? Will I make my goal?).
4. **Specs for Pace**: hero-number typography; money formatting rules (INR and
   international); a chart style guide (colours with values for light and dark, strokes,
   radii, gridlines, labels, tooltips, motion on load); redesigned Dashboard money module,
   Analytics page and budget/goal progress components described in detail.
5. Top 15 recommendations ranked by impact vs effort, mapped to Pace screens.
6. Data-vis anti-patterns common in finance apps.
