# Design research synthesis (2026-12-10)

Distilled from five research reports, removed from the repo on 2026-12-22 (last in commit
`91d6cc9`, `design-research/reports/`). This file records what they agreed on, where they
conflicted, and the build sequence. `DESIGN.md` is what applies now.

## Consensus (4–5 reports agree)

1. **One hero number replaces the four KPI cards.** Forward-looking: "₹X left · ₹Y/day for
   N days", fixed bills excluded from the daily pace. Secondary totals become one quiet
   hairline-divided strip. (Visual, UX, Data-vis, Anti-slop)
2. **One signature pace visual.** Cumulative spend vs. elapsed days with a "Today" marker,
   thumb-scrubbable, hand-built SVG (not Recharts). Today's daily bars (SpendSpine) become
   a secondary toggle. (Data-vis, Visual, UX, Anti-slop)
3. **Leave the cold blue-black + single blue accent.** Named the strongest "generic" tell.
   (Visual, Anti-slop)
4. **Routine expenses in neutral ink with a real minus (U+2212)**; colour only for income,
   over-budget and warnings. (Visual, Data-vis)
5. **No monospace on balances.** Tabular lining numerals in the UI face; en-IN lakh/crore
   grouping; recessed ₹ and paise; fix `Intl` en-IN compact (T → K/L/Cr). (Visual,
   Data-vis, Anti-slop)
6. **Unbox everything.** No card grid; hairline rules, whitespace and scale for hierarchy;
   shadows only on floating overlays. (Visual, Anti-slop)
7. **Kill the floating AI bubble and sparkles.** AI becomes contextual ("Why did bills
   rise?") and lives under Insights. (UX, Anti-slop, Visual partly)
8. **Motion: subtract first.** No fade-up on mount, no animation on high-frequency actions,
   entrances ≤ 220–250 ms ease-out, Recharts 1500 ms defaults cut, reduced motion =
   "reduce travel, keep state". (Motion, Anti-slop)
9. **Budgets as bullet bars** with a Today pace tick and "₹X left" first; categories as
   ranked horizontal bars, not donuts. (Data-vis, Visual)
10. **Logging speed is the #1 retention factor**: amount-first keypad sheet, top-6
    category chips, templates, ≤ 3 taps, optimistic save + undo. (UX)

## Conflicts to decide

| Topic | Positions | Recommendation |
|---|---|---|
| Direction | Visual: "Warm Mineral Ledger" (warm stone + marigold). Anti-slop: Swiss Ledger / Pocket Chronometer / Tidal Almanac, and warns that cream + serif + terracotta is the 2026 counter-cliché | Pocket Chronometer (bone/graphite, one signal accent). Visual's warm-stone light canvas sits close to the cliché anti-slop warns about |
| Typeface | Visual: Plus Jakarta Sans + Inter. Anti-slop: Inter is a top AI tell; keep Plex if used deliberately | Keep IBM Plex Sans (with tabular nums, 3× scale contrast); Plex Mono only for tiny unit labels and raw SMS. No new font download |
| Category emoji | Visual: keep emoji in tinted squircles. Anti-slop: ban emoji, use monograms/codes | Owner decision |
| AI entry point | Visual: spark icon in header. UX + Anti-slop: no sparkles, AI inside Insights + contextual | UX + Anti-slop |
| Sheet duration | Motion: 460 ms sheet. Anti-slop: ≤ 220 ms everything | Sheets 300–460 ms (they travel far); everything else ≤ 240 ms |

## Claims to verify before acting on them

- India's sub-₹500 bank-SMS alert cutoff in January 2027 (UX report): check bank notices.
- React 19.3 stable `<ViewTransition>` (Motion report): check React release notes.
- Bundle-size and survey numbers come from vendor or single-developer benchmarks.

## Sequence

0. Direction lock: pick a direction, prototype the Home hero in 2 directions behind a
   switcher, write `DESIGN.md` (tokens, ban list, rubric), score current screens as baseline.
1. Foundation: tokens (palette light/dark, Tailwind `--color-*: initial` reset), type scale
   and numerals, money formatting, radii/shadows, icon stroke, delete generic animations
   and stock chart chrome.
2. Home: hero + pace visual + ledger strip + recent; privacy eye; needs a monthly spending
   target in settings (data model gap).
3. Capture: amount-first keypad sheet, templates, undo instead of confirm, review sheet
   with confidence tiers and raw SMS, merchant memory.
4. Navigation: Home / Spend / + / Plan / Insights; Settings behind a profile icon; AI moved.
5. Plans + Insights data-vis: bullet bars, ranked bars, scrubbing, tap-to-filter, same-day
   MoM, lazy Recharts.
6. Motion system: tokens + signature moments (add-transaction loop, number roll, sheet
   physics, month switch, view transitions).
7. Retention: onboarding + demo data, weekly check-in, month-end wrap, salary-day cycle,
   threshold-gated insights.
