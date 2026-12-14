import { useMemo } from 'react';
import { z } from 'zod';
import type { ChatChart } from '@/shared/types/chat';
import { Money } from '@/shared/ui/Money';

const CHART_TAG = /\[CHART_DATA:\s*(\{.*\})\s*\]/s;

const chartSchema = z.object({ data: z.array(z.object({ name: z.string(), value: z.coerce.number() })) });

/** The cloud function still sends its breakdown as a tag inside the text. */
function liftChartTag(text: string): { text: string; chart: ChatChart | null } {
    const tag = text.match(CHART_TAG);
    if (!tag) return { text, chart: null };
    try {
        return { text: text.replace(CHART_TAG, '').trim(), chart: chartSchema.parse(JSON.parse(tag[1])) };
    } catch (err) {
        console.warn('Unreadable chart in a reply', err);
        return { text: text.replace(CHART_TAG, '').trim(), chart: null };
    }
}

/** Plain text with **bold** spans; the assistant is told not to use more markdown. */
function Inline({ text }: { text: string }) {
    return (
        <>
            {text.split(/(\*\*[^*\n]+\*\*)/g).map((part, i) =>
                part.startsWith('**') && part.endsWith('**') && part.length > 4
                    ? <strong key={i} className="font-semibold text-ink">{part.slice(2, -2)}</strong>
                    : part)}
        </>
    );
}

function Breakdown({ data }: ChatChart) {
    const max = Math.max(...data.map(d => d.value));
    if (!(max > 0)) return null;
    return (
        <ul className="space-y-2.5 border-t border-line pt-3" aria-label="Breakdown">
            {data.map((d, i) => (
                <li key={`${d.name}-${i}`} className="space-y-1">
                    <span className="flex items-baseline justify-between gap-3 text-label">
                        <span className="min-w-0 truncate text-ink">{d.name}</span>
                        <Money amount={d.value} trimZero className="text-ink-dim" />
                    </span>
                    <span className="block h-1.5 bg-well" aria-hidden="true">
                        <span className="block h-full bg-ink" style={{ width: `${Math.max(0, d.value / max) * 100}%` }} />
                    </span>
                </li>
            ))}
        </ul>
    );
}

export default function ChatBubbleContent({ rawText, chart }: { rawText: string; chart?: ChatChart | null }) {
    const parsed = useMemo(() => liftChartTag(rawText), [rawText]);
    const shown = chart ?? parsed.chart;
    return (
        <div className="space-y-3">
            <p className="whitespace-pre-wrap text-body leading-6"><Inline text={parsed.text} /></p>
            {shown && shown.data.length > 0 && <Breakdown data={shown.data} />}
        </div>
    );
}
