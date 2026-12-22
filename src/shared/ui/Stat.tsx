import { type ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';

type StatTone = 'neutral' | 'income' | 'over';

interface StatProps {
    label: string;
    value: ReactNode;
    /** Colours the value: income for money in, over for an exceeded limit. */
    tone?: StatTone;
}

const toneClass: Record<StatTone, string> = {
    neutral: 'text-ink',
    income: 'text-income-ink',
    over: 'text-accent-ink',
};

/** An unboxed instrument readout: a seam, a unit label, then the figure. Put them in a
 * `flex flex-wrap gap-y-3` row, where a long figure moves to its own line instead of being cut. */
export function Stat({ label, value, tone = 'neutral' }: StatProps) {
    return (
        <div className="border-t border-line pt-3 flex-[1_1_30%] pr-3">
            <p className="unit-label text-ink-faint mb-1.5 truncate">{label}</p>
            <p className={cn('num font-medium break-words text-title', toneClass[tone])}>{value}</p>
        </div>
    );
}
