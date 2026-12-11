import { type ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';

interface EmptyStateProps {
    icon?: ReactNode;
    title: string;
    description?: string;
    action?: ReactNode;
    className?: string;
}

export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
    return (
        <div className={cn('flex flex-col items-center justify-center text-center py-12 px-6', className)}>
            {icon && (
                <div className="w-11 h-11 rounded-lg bg-raised border border-line flex items-center justify-center text-ink-faint mb-4">
                    {icon}
                </div>
            )}
            <p className="text-body font-medium text-ink">{title}</p>
            {description && <p className="text-label text-ink-faint mt-1 max-w-xs">{description}</p>}
            {action && <div className="mt-4">{action}</div>}
        </div>
    );
}
