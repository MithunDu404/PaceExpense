import { type ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';

type ChipTone = 'neutral' | 'warn' | 'danger';

interface ChipProps {
    children: ReactNode;
    tone?: ChipTone;
}

const toneClass: Record<ChipTone, string> = {
    neutral: 'bg-raised text-ink-dim border-line',
    warn: 'bg-warn/12 text-warn-ink border-warn/25',
    danger: 'bg-danger/12 text-danger-ink border-danger/25',
};

export function Chip({ children, tone = 'neutral' }: ChipProps) {
    return (
        <span className={cn('inline-flex items-center rounded-sm border font-medium whitespace-nowrap text-micro px-2 py-0.5 gap-1', toneClass[tone])}>
            {children}
        </span>
    );
}
