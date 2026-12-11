# Prompt 4: Anti-AI-slop design (avoiding generic, AI-looking interfaces)

You are a design critic and creative director who reviews digital products for originality
and craft. Research why so many modern web apps, especially those built quickly or with AI
coding tools, look interchangeable and "AI-generated", what the visual and behavioural
tells are, and how designers create interfaces with a genuine point of view. Then apply it
to my app.

## My app (context)

Pace is a personal expense tracker: a web app and installable PWA, mobile-first, also used
on desktop. React 19, TypeScript, Tailwind CSS v4 with design tokens, Lucide icons,
Recharts. Much of its UI was built with help from AI coding assistants.

- Current look: dark blue-black theme by default (light theme available), IBM Plex Sans +
  IBM Plex Mono, one accent blue, warm/cool colours for expense/income, rounded bordered
  cards, stat cards with an icon in a tinted square, emoji category icons, Lucide icons
  everywhere, a bottom sheet for forms, fade/slide-in animations, an AI chat bubble in the
  corner.
- Screens: Dashboard, Transactions, Quick Capture, Analytics, Plans (budgets + goals),
  Categories, Settings, AI assistant chat.
- The problem: it looks like many other apps built in 2024–2026: competent, but generic,
  dull and forgettable. I want it to look like it was designed by a person with taste and a
  clear idea, not assembled from defaults.

## What to research

Draw on: design-critique writing and talks about the "sameness" of modern UI (the
Tailwind/shadcn/Vercel look, "Dribbble-ification", template culture), commentary from
designers on AI-generated UI (v0, Lovable, Bolt, Cursor-built apps) and its tells,
discussions on X/Bluesky, Hacker News, Reddit (r/web_design, r/UXDesign, r/Frontend),
newsletters and essays (e.g. Sidebar.io, Smashing Magazine, A List Apart, Figma blog,
Linear's and Stripe's design writing, Rauno Freiberg, Emil Kowalski, Josh Comeau,
Brutalist / Swiss / editorial design revivals), and award-winning or widely praised
original products (Apple Design Awards, Awwwards site/app of the day, Webby, Fast Company
Innovation by Design). Include finance examples with strong identities (Monzo, Revolut
early brand, Cash App, CRED, Copilot Money, Family, Mercury, Robinhood's 2024 redesign,
Teenage Engineering-inspired products, Arc).

Answer these in depth:

1. **The tells.** A detailed catalogue of the visual, typographic, layout, copy, icon,
   colour, motion and component tells that make an interface read as AI-generated or
   template-built (e.g. purple-to-blue gradients, the Inter + slate-grey default, every
   section a rounded card, icon-in-a-tinted-circle stat cards, emoji as decoration,
   "Welcome back 👋", glassmorphism, generic hero copy, uniform 8px spacing everywhere,
   default chart styling, sparkles icons for AI). Explain why each happens (training data
   averages, component-library defaults, lack of constraints) and how strongly it signals
   "generic".
2. **What creates a point of view.** How designers develop an original visual concept:
   a governing metaphor or idea, constraint-led design, borrowing from outside digital
   (print, editorial design, Swiss typography, industrial design, signage, ledgers,
   receipts, banknotes), custom details (bespoke icons, custom numerals, a distinctive
   chart), writing voice, and deliberate imperfection. Give case studies of products that
   did this well and how.
3. **Finance-specific identity.** What visual metaphors suit personal money without
   cliché (no piggy banks, coins or rising arrows): e.g. ledgers, paper receipts, banknote
   engraving, calendars, tides, gardens, weather. Evaluate options for an app named "Pace"
   about calm, steady control over spending.
4. **Restraint vs personality.** How to be minimal without being bland: where to spend
   the "personality budget" (one signature element, typography, a colour moment, copy, one
   or two motion moments) and where to stay quiet.
5. **Copy and voice.** How microcopy, empty states, labels and numbers phrasing reveal
   generic design; examples of distinctive, human finance copy (Monzo tone of voice,
   Mailchimp content style guide, etc.).
6. **Process.** Practical methods to escape defaults when building with AI coding tools:
   writing a design brief and principles first, mood boards, constraint lists, banned-
   pattern lists, design tokens as guard rails, reference-driven prompting, critique
   checklists, side-by-side comparisons. What do designers who use AI successfully do
   differently?
7. **Audit method.** A scoring rubric (0–5 per dimension) I can use to audit each Pace
   screen for genericness vs originality and craft.

## Evidence rules

- Cite sources for claims and examples (articles, talks, threads, case studies, award
  pages). Where a "tell" is your own observation, say so.
- Prefer concrete, visual evidence: describe specific screens and link to them.

## Output format

1. Executive summary (10 bullets max).
2. **The AI-slop tells catalogue**: a table with tell → why it happens → how strong a
   signal it is (low/medium/high) → what to do instead.
3. Case studies (6–10) of products with a strong original identity: the concept, the
   signature elements, what makes it hard to copy.
4. **Three distinct creative directions for Pace**, each with: a concept statement,
   governing metaphor, mood (with reference links), palette idea, typography idea, a
   signature UI element, a signature motion moment, copy voice sample, and risks.
5. A personality-budget plan: where Pace should be bold and where it should stay quiet.
6. The audit rubric, and a "banned defaults" list (25 items) for Pace's codebase.
7. A design-brief template I can give to AI coding tools so they stop producing generic
   UI.
