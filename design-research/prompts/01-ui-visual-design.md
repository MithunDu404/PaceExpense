# Prompt 1: UI and visual design

You are a senior product designer and design researcher who has shipped consumer fintech
apps. Research what makes the visual design of the very best expense trackers and personal
finance apps feel premium, calm, minimal and unmistakably crafted, and turn that into a
concrete, implementable visual direction for my app.

## My app (context)

Pace is a personal expense tracker: a web app and installable PWA, mobile-first but also
used on desktop. Indian users first (default currency INR ₹, locale-aware formatting), but
it supports any currency.

- Stack: React 19, TypeScript, Tailwind CSS v4 with a token-based design system (primitive
  tokens → semantic tokens such as canvas / surface / raised / ink / ink-dim / line /
  accent / income / expense), Lucide icons, Recharts.
- Current look: dark theme by default (blue-black OKLCH neutrals at hue 264), light theme
  available. IBM Plex Sans for UI, IBM Plex Mono for numbers. One reserved accent blue;
  a warm hue for expenses and a cool hue for income. Three radii (6/10/14 px), flat
  bordered cards, one raised shadow. Six-step type scale (display, title-lg, title, body,
  label, micro).
- Screens: Dashboard (month header, a daily-spend bar strip vs budget pace, stat cards for
  income / expenses / net / savings rate, income-vs-expense chart, goals preview);
  Transactions (search, filters, grouped list/table, add/edit bottom sheet); Quick Capture
  (type "coffee 120" or paste bank SMS lines → parsed drafts → review sheet); Analytics;
  Plans (envelope budgets + savings goals); Categories (emoji + colour); Settings; an AI
  finance-assistant chat. Mobile uses a bottom nav (Home / Spend / + / Plans / More);
  desktop uses a sidebar.
- The problem: it looks generic and "AI-generated". Too many same-weight cards in a grid,
  weak hierarchy, little personality, colour that is safe but lifeless, nothing a person
  would remember or screenshot.

## What to research

Study real, current products (2024–2026 versions), and look at their actual screens via
Mobbin, Refero, App Store / Play Store screenshots, product sites, design case studies and
designer write-ups. At minimum: Copilot Money, Monarch Money, YNAB, Lunch Money, Actual
Budget, Revolut, Monzo, Wise, Cleo, Emma, Rocket Money, Spendee, Toshl, BudgetBakers
Wallet, Apple Wallet / Apple Card, plus Indian products (CRED, Jupiter, Fi, Groww, PhonePe,
Axio/Walnut). Also study non-finance products widely praised for visual craft (Linear,
Things 3, Arc, Raycast, Stripe Dashboard, Vercel, Family wallet, Mercury) for transferable
principles.

Answer these in depth:

1. **Hierarchy and layout.** How do the best finance apps decide what is the single most
   important thing on the home screen? How do they avoid the "dashboard of equal cards"
   pattern? Document concrete layout patterns (hero number, timeline/feed, split views,
   progressive disclosure), with grid, spacing and density values where you can measure or
   find them. Mobile vs desktop differences.
2. **Colour.** How do premium finance apps use colour: neutral grounds, a single brand
   colour, semantic colours for money in and out, category colours. How do they keep
   red/green from feeling alarming or cheap? Colour-blind-safe alternatives to red/green.
   How the best dark themes are built (elevation by lightness, avoiding grey mush, OKLCH).
   Give example palettes with values.
3. **Typography.** Which typefaces leading finance and craft-focused products use, and why
   (proportional vs tabular figures, display faces for hero numbers, monospace for amounts:
   when it helps and when it looks "developer-ish"). Type scales, weights and letter-spacing
   for big numbers. Recommend 3 specific type pairings (free or open-licence fonts only,
   e.g. Google Fonts / Fontsource) for Pace, with reasons and trade-offs.
4. **Minimalism without emptiness.** How do great apps stay minimal yet warm and rich?
   Use of whitespace, borders vs shadows vs tonal surfaces, iconography, illustration,
   emoji, texture, imagery and empty states.
5. **Signature elements.** What visual "signature" makes each top app recognisable (e.g. a
   distinctive chart, card treatment, number style, colour moment)? What could an
   original signature for a calm, fast, personal expense tracker be? Propose 3 options.
6. **Components.** Best-in-class treatment of: transaction rows, amount display, category
   chips/icons, budget progress, stat/KPI blocks, bottom sheets, bottom nav, empty states,
   onboarding. Show what the best do differently from the default component-library look.
7. **Light and dark parity.** How top apps make both themes feel designed, not inverted.
8. **Accessibility as craft.** WCAG 2.2 contrast, touch targets, dynamic type, and how
   the best apps meet them without looking clinical.

## Evidence rules

- Cite sources for every factual claim (link the screen, article, case study or guideline).
  Prefer primary sources: product sites, official design blogs, Apple HIG, Material 3,
  WCAG 2.2, NN/g, Baymard, designer interviews.
- Separate clearly what is observed (screens, measured values) from what is opinion.
- Flag anything you could not verify. Do not invent hex values or font names for a product:
  only state them if a source shows them.

## Output format

1. Executive summary (10 bullets max).
2. Per-question findings, each with examples from named products and cited sources.
3. A comparison table: product × (layout pattern, palette approach, typeface, signature
   element, what to steal, what to avoid).
4. **A concrete visual direction for Pace**: palette (light + dark, with values), type
   pairing and scale, spacing and radius system, surface/elevation rules, iconography
   rules, and a written description of the redesigned Dashboard, Transactions and Plans
   screens.
5. Top 15 recommendations, ranked by impact vs effort, each tied to a specific Pace screen
   or component.
6. Anti-patterns list: 15 visual choices that would make Pace look generic.
