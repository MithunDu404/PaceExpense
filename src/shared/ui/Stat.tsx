import { type ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';

type StatTone = 'neutral' | 'income' | 'over';

interface StatProps {
    label: string;
    value: ReactNode;
    sub?: ReactNode;
    /** Colours the value: income for money in, over for an exceeded limit. */
    tone?: StatTone;
    /** One of three across: put these in a `flex flex-wrap gap-y-3` row, where
     * a long figure moves to its own line instead of being cut. */
    dense?: boolean;
    className?: string;
}

const toneClass: Record<StatTone, string> = {
    neutral: 'text-ink',
    income: 'text-income-ink',
    over: 'text-accent-ink',
};

/** An unboxed instrument readout: a seam, a unit label, then the figure. */
export function Stat({ label, value, sub, tone = 'neutral', dense = false, className }: StatProps) {
    return (
        <div className={cn('border-t border-line pt-3', dense ? 'flex-[1_1_30%] pr-3' : 'min-w-0', className)}>
            <p className="unit-label text-ink-faint mb-1.5 truncate">{label}</p>
            <p className={cn('num font-medium break-words', dense ? 'text-title' : 'text-title-lg', toneClass[tone])}>{value}</p>
            {sub && <p className="text-label text-ink-dim mt-1">{sub}</p>}
        </div>
    );
}
