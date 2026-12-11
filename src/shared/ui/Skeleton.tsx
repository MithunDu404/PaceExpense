import { cn } from '@/shared/lib/cn';

export function Skeleton({ className }: { className?: string }) {
    return <div aria-hidden="true" className={cn('animate-skeleton rounded-md bg-line', className)} />;
}

/** A skeleton shaped like a Card, for page-level loading states. */
export function SkeletonCard({ className }: { className?: string }) {
    return (
        <div className={cn('rounded-lg border border-line bg-surface p-4 sm:p-5 space-y-3', className)}>
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-3 w-1/2" />
        </div>
    );
}

/**
 * Page-level loading placeholder. Every screen here is "title, then a row of
 * summary tiles, then one tall content block", so mirroring that shape keeps the
 * swap to real content from shifting the layout — a flat grid of four equal cards
 * matched no page and jumped on every load.
 */
export function PageSkeleton({ stats = 3 }: { stats?: number }) {
    return (
        <div className="space-y-4" role="status" aria-label="Loading page">
            <div className="space-y-2">
                <Skeleton className="h-7 w-40" />
                <Skeleton className="h-3 w-56" />
            </div>
            <div className={cn('grid gap-3', stats === 4
                ? 'grid-cols-2 lg:grid-cols-4'
                : 'grid-cols-2 sm:grid-cols-3')}>
                {Array.from({ length: stats }).map((_, i) => (
                    <SkeletonCard key={i} className={cn(stats === 3 && i === 2 && 'col-span-2 sm:col-span-1')} />
                ))}
            </div>
            <div className="rounded-lg border border-line bg-surface p-4 sm:p-5 space-y-3">
                <Skeleton className="h-4 w-1/4" />
                <Skeleton className="h-40 w-full" />
            </div>
        </div>
    );
}
