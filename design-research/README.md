# Design research

Prompts for Gemini Deep Research, one per area. Each is self-contained (it carries the
app context), so run them in separate sessions.

| # | File | Area |
|---|---|---|
| 1 | `prompts/01-ui-visual-design.md` | Layout, colour, typography, minimalism, visual craft |
| 2 | `prompts/02-ux-flows.md` | Flows, usability, everyday interactions |
| 3 | `prompts/03-motion-micro-interactions.md` | Motion system and micro-interactions |
| 4 | `prompts/04-anti-ai-slop.md` | Avoiding generic, AI-looking interfaces |
| 5 | `prompts/05-data-viz-money.md` | Charts, numbers and financial information design |

How to run: paste the whole file (everything below its title) into Gemini Deep Research,
review the research plan it proposes, and start it. Export each report as Markdown (or PDF)
and save it into `reports/` with the same number, e.g. `reports/01-ui-visual-design.md`.

Run order if you can't do all at once: 4 → 1 → 3 → 2 → 5. Prompt 4 sets the bar the
others are judged against.
