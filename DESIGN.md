# Pace design contract

Read before writing or restyling any UI. It overrides habits and library defaults. Research
behind it: `design-research/SYNTHESIS.md`. Chosen direction: **A, "Instrument"** (2026-12-10).
Tokens live in `src/styles/tokens.css`; the reference screen is Home
(`src/features/dashboard`).

## 1. Point of view

- **Product:** a calm, fast personal expense tracker for one person's month.
- **Idea:** Pace is a precision instrument that reads like a ledger. The instrument gives it
  structure (a day dial, ticks, a needle, codes, hairline seams); the ledger gives it a voice
  (plain sentences, ruled lines, exact figures).
- **Feeling:** steady, exact, unhurried. Never anxious, never gamified, never "fintech SaaS".
- **Signature:** the pace dial on Home: one tick per day, cumulative spend inside budgets as a
  stepped trace, an even-pace guide, and the orange Today needle. Drag to read any day.

## 2. Colour

Warm-neutral "bone" light and "graphite" dark (not blue-black, not cream). One accent:
**signal orange**, used only for the Today needle, the primary capture key, and over-pace or
over-budget states. Every pair below passes WCAG AA (text 4.5:1, graphics/controls 3:1).

| Role | Light | Dark | Use |
|---|---|---|---|
| canvas | `oklch(0.945 0.008 85)` | `oklch(0.18 0.005 250)` | page ground |
| well | `oklch(0.912 0.009 85)` | `oklch(0.215 0.006 250)` | recessed areas, chart fill, empty track |
| surface | `oklch(0.965 0.006 85)` | `oklch(0.21 0.006 250)` | inputs, legacy cards |
| raised | `oklch(0.985 0.004 85)` | `oklch(0.245 0.007 250)` | sheets, popovers |
| ink | `oklch(0.2 0.006 250)` | `oklch(0.925 0.006 85)` | text, figures, normal spending |
| dim | `oklch(0.42 0.008 250)` | `oklch(0.76 0.008 85)` | secondary text |
| faint | `oklch(0.5 0.008 250)` | `oklch(0.66 0.008 85)` | meta, labels, paise |
| seam | `oklch(0.82 0.006 85)` | `oklch(0.3 0.006 250)` | 1px hairlines |
| control | `oklch(0.6 0.008 250)` | `oklch(0.55 0.008 250)` | input borders, guides (≥3:1) |
| accent | `oklch(0.62 0.18 40)` | `oklch(0.71 0.17 45)` | needle, capture key, focus (graphics) |
| accent-text | `oklch(0.52 0.15 38)` | `oklch(0.73 0.16 48)` | over-pace words |
| on-accent | ink | canvas | text on the accent key |
| income | `oklch(0.47 0.09 160)` | `oklch(0.77 0.1 160)` | money in, under pace |
| warn | `oklch(0.5 0.095 72)` | `oklch(0.8 0.12 85)` | near a limit (with words) |
| danger | `oklch(0.5 0.18 28)` | `oklch(0.7 0.16 28)` | errors, destructive actions |

In code: control is `line-strong`, seam is `line`, accent-text is `accent-ink`.
Rules: routine spending is **ink** with a minus sign, never red. Category colours appear only as
the stroke of the category icon (and its hairline outline) and as chart series, never as
fills behind text. Status
never relies on colour alone (words, signs, ticks carry it too). Light and dark are designed
together; no `dark:` overrides in JSX.

## 3. Type and numbers

- **IBM Plex Sans** for everything a person reads, including all amounts.
- **IBM Plex Mono**, 11px, uppercase, `letter-spacing: 0.08em`, only for instrument labels:
  dates and day counters (`DEC 2026 · DAY 10/31`), axis ticks, unit tags, raw bank-SMS text.
  Never for amounts, never for headings.
- Hero figure: 52–76px (`clamp`), weight 500, `letter-spacing: -0.04em`, line-height 1.
  Section titles 15px/600. Body 15–16px. Meta 13px. Nothing below 11px.
- All figures: `font-variant-numeric: tabular-nums lining-nums`.
- Money goes through `formatMoneyParts()` (`src/shared/lib/currency.ts`): locale grouping
  (INR in lakhs/crores), true minus U+2212, explicit `+` for income in lists. On hero-size
  figures the symbol and minor units are recessed (0.62em, dim/faint, raised). Whole amounts
  drop ".00" everywhere (`₹189`); paise show only when there are some (`₹45.50`).
- Sentence case everywhere. No all-caps except the mono instrument labels.

## 4. Layout and surfaces

- No card grid, no cards inside cards. Hierarchy comes from scale, space and 1px seams.
- One hero per screen. Secondary totals are ruled ledger lines, not tiles.
- Spacing on a 4px rhythm: 4–8 inside a row, 12–16 between rows, 32–48 between sections.
- Mobile: 20px side margins. Desktop ≥960px: two columns (≈1.35 : 1), 64px gutter, 1120px max.
- Radii by role: 4px codes and segments, 6px keys and inputs, 999px pills; sheets 16px top.
- Shadows only on genuinely floating things (sheets, popovers, toasts). Never on resting
  content.
- Touch targets ≥44px; inputs ≥16px text on mobile.

## 5. Marks and icons

- **No emoji anywhere** (categories included). A category renders as a Lucide line icon
  drawn in the category colour (`categoryTone`, mixed toward ink for contrast) inside a 36px
  outline of the same hue, with no fill (`CategoryMark`). Never a tinted tile. The icon is a key stored in the category's `icon` field (picked in the
  category form, from `shared/lib/categoryIcon.ts`); without one, the name suggests it, and a
  name that suggests nothing falls back to the two-letter code from `categoryCodes()`.
  Pickers and chips show the bare icon (`CategoryGlyph`) beside the name.
- Lucide icons at `strokeWidth={1.5}`, 20px, only where they carry meaning (nav, eye toggle,
  close). No decorative icons beside headings or figures. No icon-in-tinted-square.
- No sparkles glyph for AI.

## 6. Charts

- Every chart is hand-built (SVG or plain bars); there is no chart library.
- One question per chart, one focal series in ink, the accent only for "now"/over states,
  comparison series in control/faint.
- No dashed grid, no boxed legend, no default tooltip. Label directly. A dashed line means
  exactly one thing: the even-pace guide.
- Mobile reading is by scrubbing; the readout sits above the chart, never under the thumb.
- Pace counts only spending inside the month's budgets; bills outside budgets are shown
  separately, never mixed into pace.
- Every chart has an `aria-label` summary; tables are available for data-heavy charts.

## 7. Motion

- Frequency rule: actions done many times a day (typing amounts, filtering, tab taps, keyboard
  shortcuts) get no animation.
- Entrances ≤220ms with `cubic-bezier(0.23, 1, 0.32, 1)`; exits faster than entrances; sheets
  300–460ms with `cubic-bezier(0.32, 0.72, 0, 1)`. Start scales at ≥0.96, never 0.
- No fade-up on mount, no staggered card entrances, no hover lift, no `transition: all`,
  no ambient loops. Animate only `transform` and `opacity` (plus colour for state).
- Reduced motion: remove travel, keep short (≤150ms) opacity/colour changes.
- Tokens: `--ease-pace` with 120/180/240ms; sheets alone use `--ease-sheet` at 360ms.
- Signature moments (all reduced-motion safe): the sheet rises, follows a finger down to
  dismiss (the backdrop thins with it) and sinks faster than it rose; the Home hero rolls to
  its new figure after an add; the new row flashes accent once; budget bars grow to their new
  fill; months swap with a 4px settle (Insights, Plan); the theme cross-fades as one view
  transition. Nothing else animates. Route and tab changes stay instant (frequency rule).
- Reduced motion keeps every state change as a ≤150ms fade with no travel.

## 8. Voice

- Calm, plain, specific. Active voice, under 20 words, real numbers.
- Open screens with state, not greetings: "About ₹727 a day for the next 22 days keeps you on
  plan." Never "Welcome back 👋", "Overview", "Effortlessly", "Supercharge".
- Bad news without drama: "Dining is ₹2,100 over your December plan, with 21 days left."
- Errors say what happened and what's safe: "Couldn't save. Your entry is still here."
- Buttons are verb + object: "Save ₹120", "Add budget", "Hide amounts".

## 9. AI

No floating chat bubble, no sparkles. The assistant lives in Insights and appears in context
as a plain question next to the thing it explains ("Why did bills rise?").

## 10. Banned defaults (each with its replacement)

1. Raw Tailwind palette classes (`bg-slate-*`, `text-gray-*`, `bg-indigo-*`) → semantic tokens.
2. Hex/rgb/oklch literals in components → CSS variables.
3. Blue-black canvas with an electric blue accent → bone/graphite + signal orange.
4. Cream + serif + terracotta "editorial" look → this contract's palette and Plex.
5. Purple/blue gradients, gradient text → solid ink, scale for emphasis.
6. Card grids, rounded bordered boxes around every section → open canvas + seams.
7. Stat tiles with an icon in a tinted square → one hero + ledger lines.
8. Coloured left/top card stripes → words, signs or a small status mark.
9. Glassmorphism and glow blobs on static content → opaque surfaces.
10. Emoji in UI or categories → Lucide line icons in the hairline mark (codes as fallback).
11. Decorative Lucide icons at stroke 2 → meaningful icons at 1.5, or text.
12. Sparkles for AI, corner chat bubble → contextual questions, Insights.
13. Monospace amounts → Plex Sans with tabular numerals.
14. Proportional numerals in figures → `tabular-nums lining-nums`.
15. ALL-CAPS eyebrows over every heading → sentence case (mono instrument labels excepted).
16. Red for normal spending → ink with "−".
17. Recharts defaults (dashed grid, legend box, white tooltip, 1.5s animation) → §6.
18. Donut/pie for categories → ranked horizontal bars.
19. Dual-axis charts → stacked small multiples.
20. Fade/slide-up on every mount, staggered cards → no mount animation.
21. `ease-in` entrances, `scale(0)` pops, >300ms UI transitions → §7.
22. Hover lift on rows/cards → background tint ≤120ms + focus ring.
23. "Welcome back", "Overview", hype adjectives → state statements.
24. Confirm dialogs for routine deletes → undo.
25. Inline `dark:` overrides → token parity in CSS.

## 11. Review gate

Before shipping a screen: screenshot it at 390×844 and 1440×900, light and dark; check text
contrast for any new colour pair; score it below. Block if total < 24 or any dimension ≤ 1.
Target ≥ 32 for Home and Insights, ≥ 28 for utility screens (they score through restraint).

| # | Dimension | 0–1 | 4–5 |
|---|---|---|---|
| 1 | Point of view | could be any template | unmistakably Pace with the name hidden |
| 2 | Surfaces | boxes everywhere, uniform padding | scale, space and seams; radii by role |
| 3 | Type and numbers | flat scale, mono or proportional figures | 3× hero contrast, tabular figures, recessed units |
| 4 | Colour | default palette, red spending | one accent used sparingly, AA verified both themes |
| 5 | Charts | library defaults | one question, direct labels, Pace style |
| 6 | Marks and icons | emoji, tinted icon tiles, sparkles | codes, few meaningful icons |
| 7 | Motion | fade-ups, slow, no reduced motion | frequency rule, ≤220ms, reduced-motion safe |
| 8 | Voice and states | greetings, vague errors, missing states | specific copy; empty, loading, offline, error designed |

**Latest scores** (they started at 12–13 on 2026-12-10): Home 35, Insights 34, Plan 32, Spend 31,
Categories 29, Settings 29.

**Toggles:** `Segmented` has two looks. `tabs` (bare labels over a sliding 2px ink underline)
switches what a page or sheet shows. `pills` (no track or box: the chosen label sits on a soft
ink pill that slides) is for settings and filters.

## 12. The landing page

`landing/` keeps this palette, type and voice, but it is seen once, so §7's frequency rule and time
limits don't apply there. Its own rules:

- One idea carries the page: a light on the horizon and an orange needle marking today. The needle
  explains the sum, becomes the dial's needle, then the stopwatch's hand. Add nothing that moves for its own sake.
- Show the product working instead of describing it. Each demo plays by itself until the visitor
  touches it, then it is theirs.
- Every figure comes from the sample entries behind the screenshots (`js/entries.js`), and every demo
  does only what the app does.
- Say plainly where data lives: the hosted app keeps entries in the user's account, the offline version in the browser.
- The scroll picks the moment and a clock plays it, so a scene moves at one calm speed however fast someone scrolls, and
  a step that was reached is held before the next. The scroll itself is never slowed, stopped or taken over.
- Someone in a hurry still gets the message: nothing they pass is blank or half done. Demos rest in their finished
  state and act it out only for a visitor who stops, the last stretch of the opening always shows the finished sum,
  and what a scene lists (the four captions, the six page names) stays on screen as a list.
- Headings arrive by the needle wipe, or are simply there when the visitor is moving fast.
- Reading time comes from the clock, not from distance: don't make a pinned section longer to slow it down.
- Reduced motion, a phone on its side and no JavaScript get the same content as a plain, unpinned page.
- One loop draws everything (`js/lib.js`), and only while something on screen changes. No library.
