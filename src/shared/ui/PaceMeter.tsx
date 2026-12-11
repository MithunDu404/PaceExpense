import { cn } from '@/shared/lib/cn';

interface PaceMeterProps {
    value: number;
    max: number;
    /** Where an even pace would be now, 0–1; null outside the period. */
    tick: number | null;
    tone?: 'ink' | 'over' | 'done';
    label: string;
    valueText: string;
}

/** A bullet bar: the fill is what's spent or saved, the orange tick is where
 * an even pace would put it today. The fill grows (never on mount) when a new
 * entry lands. Spans only, so it can sit inside a row button. */
export function PaceMeter({ value, max, tick, tone = 'ink', label, valueText }: PaceMeterProps) {
    const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
    return (
        <span
            className="relative block h-1.5 bg-well rounded-[1px]"
            role="meter"
            aria-label={label}
            aria-valuemin={0}
            aria-valuemax={max}
            aria-valuenow={Math.min(value, max)}
            aria-valuetext={valueText}
        >
            <span
                className={cn('absolute inset-0 rounded-[1px]', tone === 'over' ? 'bg-accent' : tone === 'done' ? 'bg-income' : 'bg-ink')}
                style={{ transform: `scaleX(${pct / 100})`, transformOrigin: 'left center', transition: 'transform var(--dur-slow) var(--ease-pace), background-color var(--dur-base) linear' }}
            />
            {tick !== null && (
                <span className="block absolute -top-[5px] -bottom-[5px] w-0.5 bg-accent" style={{ left: `calc(${tick * 100}% - 1px)` }} aria-hidden="true" />
            )}
        </span>
    );
}
