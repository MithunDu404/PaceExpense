import { ChevronLeft, ChevronRight } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { cn } from '@/shared/lib/cn';
import { periodLabel, shiftPeriod } from '@/shared/lib/cycle';

interface MonthStepperProps {
    /** yyyy-MM */
    month: string;
    /** Settings' cycleStartDay: pay cycles show their date range instead of a month name. */
    startDay: number;
    onChange: (month: string) => void;
    /** Latest month that can be reached (yyyy-MM); omit for no limit. */
    max?: string;
    className?: string;
}

/** ‹ Dec 2026 › — one month at a time, the label announced as it changes. */
export function MonthStepper({ month, startDay, onChange, max, className }: MonthStepperProps) {
    const atMax = max !== undefined && month >= max;
    const arrow = 'h-10 w-10 lg:h-8 lg:w-8 inline-flex items-center justify-center rounded-md text-ink-dim hover:bg-raised hover:text-ink transition-colors disabled:opacity-30 disabled:pointer-events-none';
    return (
        <div className={cn('inline-flex items-center rounded-md border border-line', className)}>
            <button type="button" onClick={() => onChange(shiftPeriod(month, -1))} aria-label="Previous month" className={arrow}>
                <ChevronLeft className="w-4 h-4" strokeWidth={1.75} />
            </button>
            <span className={cn('flex-1 unit-label text-ink text-center', startDay === 1 ? 'min-w-[6.5rem]' : 'min-w-[8.5rem] px-1')} aria-live="polite">
                {startDay === 1 ? format(parseISO(`${month}-01`), 'MMM yyyy') : periodLabel(month, startDay)}
            </span>
            <button type="button" onClick={() => onChange(shiftPeriod(month, 1))} disabled={atMax} aria-label="Next month" className={arrow}>
                <ChevronRight className="w-4 h-4" strokeWidth={1.75} />
            </button>
        </div>
    );
}
