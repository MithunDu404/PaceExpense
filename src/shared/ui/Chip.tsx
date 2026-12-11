import { type ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';

type ChipTone = 'neutral' | 'accent' | 'warn' | 'danger' | 'income' | 'expense';

interface ChipProps {
    children: ReactNode;
    /** A category's own colour, shown as a small mark beside a neutral label (never as a fill behind text). */
    color?: string;
    /** Semantic token tone — for status/type chips owned by the app, not the user's data. */
    tone?: ChipTone;
    size?: 'sm' | 'md';
    className?: string;
}

const toneClass: Record<ChipTone, string> = {
    neutral: 'bg-raised text-ink-dim border-line',
    accent: 'text-accent-ink border-accent/40',
    warn: 'bg-warn/12 text-warn-ink border-warn/25',
    danger: 'bg-danger/12 text-danger-ink border-danger/25',
    income: 'bg-income/12 text-income-ink border-income/25',
    expense: 'bg-raised text-ink border-line',
};

const sizeClass = {
    sm: 'text-micro px-2 py-0.5 gap-1',
    md: 'text-label px-2.5 py-1 gap-1.5',
};

export function Chip({ children, color, tone = 'neutral', size = 'sm', className }: ChipProps) {
    return (
        <span
            className={cn(
                'inline-flex items-center rounded-sm border font-medium whitespace-nowrap',
                sizeClass[size],
                toneClass[color ? 'neutral' : tone],
                className,
            )}
        >
            {color && <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-[1px]" style={{ background: color }} />}
            {children}
        </span>
    );
}
