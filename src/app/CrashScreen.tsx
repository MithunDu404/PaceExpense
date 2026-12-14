import type { ReactNode } from 'react';
import { CatchBoundary, type ErrorComponentProps } from '@tanstack/react-router';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Sheet } from '@/shared/ui/Sheet';

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Shown in place of a page that failed to draw; the rest of the app stays. */
export function PageCrash({ error, reset }: ErrorComponentProps) {
    return (
        <EmptyState
            icon={<AlertTriangle className="w-5 h-5" />}
            title="This page ran into a problem"
            description={`${reason(error)}. Your data is still saved.`}
            action={<Button onClick={reset}>Try again</Button>}
        />
    );
}

/** Keeps a failing sheet from taking the page down with it. */
export function SheetGuard({ onClose, children }: { onClose: () => void; children: ReactNode }) {
    return (
        <CatchBoundary
            getResetKey={() => 'sheet'}
            errorComponent={({ error, reset }: ErrorComponentProps) => (
                <Sheet isOpen title="Something went wrong" onClose={() => { onClose(); reset(); }}>
                    <p className="px-5 py-4 text-body text-ink-dim">{reason(error)}. Your data is still saved; close this and try again.</p>
                </Sheet>
            )}
        >
            {children}
        </CatchBoundary>
    );
}
