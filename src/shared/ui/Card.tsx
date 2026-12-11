import { type HTMLAttributes } from 'react';
import { cn } from '@/shared/lib/cn';

type CardPadding = 'none' | 'sm' | 'md' | 'lg';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
    /** Raised = the one real shadow, reserved for genuinely floating surfaces
     * (sheets, popovers, the FAB). Every ordinary card stays flat (border only). */
    raised?: boolean;
    padding?: CardPadding;
}

// Padding steps down on narrow viewports so dense card grids keep usable
// interior width for long currency values instead of clipping them.
const paddingClass: Record<CardPadding, string> = {
    none: '',
    sm: 'p-3 sm:p-4',
    md: 'p-4 sm:p-5',
    lg: 'p-5 sm:p-6',
};

export function Card({ raised = false, padding = 'md', className, children, ...rest }: CardProps) {
    return (
        <div
            className={cn(
                'rounded-lg bg-surface',
                raised ? 'shadow-raised border border-transparent' : 'border border-line',
                paddingClass[padding],
                className,
            )}
            {...rest}
        >
            {children}
        </div>
    );
}
