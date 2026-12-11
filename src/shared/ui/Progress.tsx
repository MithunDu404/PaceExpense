import { cn } from '@/shared/lib/cn';

type ProgressTone = 'neutral' | 'accent' | 'income' | 'warn' | 'danger';

interface ProgressProps {
    /** 0-100+. Values above 100 still render a full track (the caller shows the overage as text). */
    value: number;
    tone?: ProgressTone;
    className?: string;
    trackClassName?: string;
    'aria-label'?: string;
}

const fillClass: Record<ProgressTone, string> = {
    neutral: 'bg-ink',
    accent: 'bg-accent',
    income: 'bg-income',
    warn: 'bg-warn',
    danger: 'bg-danger',
};

/** One progress-bar primitive for the whole app — budgets and goals both
 * compute their own tone from their own thresholds and pass it in. */
export function Progress({ value, tone = 'neutral', className, trackClassName, ...rest }: ProgressProps) {
    const pct = Math.min(100, Math.max(0, value));
    return (
        <div
            role="progressbar"
            aria-valuenow={Math.round(value)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={rest['aria-label']}
            className={cn('h-2 w-full rounded-full bg-line overflow-hidden', trackClassName, className)}
        >
            <div
                className={cn('h-full rounded-full transition-[width] duration-300', fillClass[tone])}
                style={{ width: `${pct}%` }}
            />
        </div>
    );
}
