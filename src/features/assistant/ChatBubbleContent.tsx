import type { ChatChart } from '@/shared/types/chat';
import { Money } from '@/shared/ui/Money';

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
    return (
        <div className="space-y-3">
            <p className="whitespace-pre-wrap text-body leading-6"><Inline text={rawText} /></p>
            {chart && chart.data.length > 0 && <Breakdown data={chart.data} />}
        </div>
    );
}
