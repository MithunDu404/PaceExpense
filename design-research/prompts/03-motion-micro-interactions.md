# Prompt 3: Motion design and micro-interactions

You are a motion designer and front-end interaction engineer who designs motion systems for
premium consumer apps. Research how the best finance and craft-focused products use motion
and micro-interactions to feel fast, alive, trustworthy and delightful, and turn that into
a complete, implementable motion system for my app.

## My app (context)

Pace is a personal expense tracker: a web app and installable PWA, mobile-first, also used
on desktop. Built with React 19, TypeScript, Tailwind CSS v4 and Recharts.

- Current motion: a handful of CSS keyframes (fade-in, slide-in, slide-up, scale-in, chat
  bubble in) on one custom easing curve and three durations; Framer Motion used only for
  toasts and the AI chat widget; one global reduced-motion media query; route changes have
  no transitions; charts animate with Recharts defaults; bottom sheets slide up.
- Key moments that could carry motion: adding a transaction (sheet open → save → row
  appears in the list → totals update), deleting with undo, the + button in the bottom nav,
  switching tabs/pages, the daily-spend bar strip and budget progress bars filling,
  big-number changes (month total, savings rate), month switching, Quick Capture parsing
  (text → drafts), reaching a savings goal, toasts, the AI assistant typing/streaming,
  pull-to-refresh, skeleton loading, theme switch, the income PIN lock/unlock.
- The problem: motion is either missing or generic default fades, so the app feels static
  and "template-like". I want motion that feels intentional and physical, but never slow,
  showy or distracting.

## What to research

Study: Apple's motion and HIG guidance (and WWDC sessions on fluid interfaces and
animation), Material 3 motion (easing and duration tokens, container transform, shared
axis), IBM Carbon motion, Microsoft Fluent motion, Disney's 12 principles as applied to UI,
Emil Kowalski's writing and open-source work (Sonner, Vaul, "animations.dev"), Rauno
Freiberg's interaction essays, Linear, Vercel, Family wallet (often cited for motion),
Revolut, Monzo, Copilot Money, Cash App, Robinhood, Apple Wallet / Apple Card, Things 3,
Arc. Look at curated motion collections (Mobbin flows, Rive/Lottie community, Dribbble
case studies) critically. Research the View Transitions API, the Web Animations API, CSS
`linear()` spring easing, scroll-driven animations, Motion (formerly Framer Motion) and
AutoAnimate, with current browser support (2025–2026) and performance (compositor-only
properties, INP, 60/120 Hz, low-end Android).

Answer these in depth:

1. **Principles.** What separates premium UI motion from generic motion? Purpose
   (feedback, orientation, continuity, delight), physicality, interruptibility, and speed.
   What do the best teams say about when NOT to animate?
2. **A motion token system.** Concrete recommended durations, easing curves (cubic-bezier
   values and spring parameters: stiffness/damping/mass or duration/bounce), distances and
   staggers, per interaction type (tap feedback, hover, sheet/modal, page transition, list
   insert/remove, number change, chart entry, toast). Cite where values come from.
3. **Signature micro-interactions in finance apps.** Number tickers and rolling digits,
   balance reveals and privacy blur, swipe-to-delete with undo, add-button morphs,
   progress fills, success confirmations, goal-reached celebrations, haptics (Vibration API
   on the web: support and etiquette). Document the best examples with links and why they
   work.
4. **Navigation and continuity.** Page and tab transitions on mobile web, shared-element
   transitions (list row → detail sheet), bottom-sheet physics (drag, snap points, velocity,
   rubber-banding), and how to do these with the View Transitions API in a React SPA with
   TanStack Router.
5. **Data motion.** How charts and progress should animate on load, on data change and on
   month switch without misleading the reader or slowing things down.
6. **Loading and latency.** Skeletons vs spinners vs optimistic UI; the perceived
   performance research (thresholds of 100 ms / 1 s / 10 s and newer findings); motion for
   AI responses (streaming text, thinking states).
7. **Accessibility and comfort.** `prefers-reduced-motion` best practice (reduce, don't
   remove; what to keep), vestibular safety, WCAG 2.2 (2.2.2, 2.3.3), focus visibility
   during animation.
8. **Implementation.** For React 19 + Tailwind v4: what to do in pure CSS, what needs
   Motion (Framer Motion), what fits View Transitions; bundle-size cost of each; how to keep
   animations on the compositor; how to test motion; how to stop motion from multiplying
   into inconsistency (a small set of reusable primitives).

## Evidence rules

- Cite every claim, with links to guidelines, talks, articles, demos, code or videos.
- Give exact values only when a source provides them; label your own recommended values as
  recommendations.
- Note browser support with dates (caniuse / MDN / web.dev / Baseline status).

## Output format

1. Executive summary (10 bullets max).
2. Findings per question with examples and sources.
3. **A complete motion spec for Pace**: tokens (durations, easings, springs, distances,
   staggers) as a table ready to paste into CSS custom properties, plus a reduced-motion
   variant of each.
4. A choreography table for every key moment listed in the context above: trigger →
   what moves → properties → duration/easing → reduced-motion fallback → implementation
   (CSS / View Transitions / Motion).
5. Five "signature moments" worth investing in, each described frame by frame.
6. Performance and accessibility checklist.
7. Motion anti-patterns that make an app feel cheap or AI-generated.
