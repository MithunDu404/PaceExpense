import type { ReactNode } from 'react';
import { Check, Plus } from 'lucide-react';
import { useOpenAddEntry } from '@/shared/context/AddEntryContext';
import { Button } from '@/shared/ui/Button';
import { CycleStartPicker } from '@/features/settings/CycleStartPicker';
import { cn } from '@/shared/lib/cn';

function Step({ n, done, title, children }: { n: number; done: boolean; title: string; children: ReactNode }) {
    return (
        <li className="grid grid-cols-[28px_minmax(0,1fr)] gap-x-3 py-4 border-b border-line">
            <span
                className={cn(
                    'h-7 w-7 rounded-full flex items-center justify-center num text-label font-semibold',
                    done ? 'bg-ink text-canvas' : 'border border-line-strong text-ink-dim',
                )}
                aria-hidden="true"
            >
                {done ? <Check className="w-3.5 h-3.5" strokeWidth={2.5} /> : n}
            </span>
            <div className="min-w-0">
                <p className={cn('text-body font-medium pt-0.5', done ? 'text-ink-dim' : 'text-ink')}>
                    {title}
                    {done && <span className="sr-only"> (done)</span>}
                </p>
                <div className="mt-2">{children}</div>
            </div>
        </li>
    );
}

/** Home before the first entry: when the month starts, what it can hold, the
 * first expense. Real data only; it goes away once something is logged. */
export function FirstRun({ hasBudget, startDayChosen, onSettings }: { hasBudget: boolean; startDayChosen: boolean; onSettings: () => void }) {
    const openAdd = useOpenAddEntry();
    return (
        <section aria-label="Getting started">
            <h2 className="text-body font-semibold text-ink">Getting started</h2>
            <p className="text-label text-ink-faint mt-1">Three steps, about a minute. All of it can change later.</p>
            <ol className="mt-2 border-t border-line">
                <Step n={1} done={startDayChosen || hasBudget} title="When does your month start?">
                    <CycleStartPicker id="first-run-cycle" />
                </Step>
                <Step n={2} done={hasBudget} title="Decide what the month can hold">
                    <p className="text-label text-ink-faint">
                        {hasBudget ? 'Set. Split it into envelopes any time in Plan.' : 'Type one amount under “Spent this month”. Pace turns it into a daily figure.'}
                    </p>
                </Step>
                <Step n={3} done={false} title="Log your first expense">
                    <Button variant="key" onClick={openAdd} aria-keyshortcuts="N">
                        <Plus className="w-4 h-4" /> Add an expense
                    </Button>
                    <p className="text-label text-ink-faint mt-2 hidden lg:block">Press N anywhere to add one.</p>
                </Step>
            </ol>
            <p className="mt-4 text-label text-ink-faint">
                Moving from another device?{' '}
                <button type="button" onClick={onSettings} className="text-ink-dim underline underline-offset-4 decoration-line-strong hover:decoration-ink">
                    Import a backup
                </button>{' '}
                in Settings.
            </p>
        </section>
    );
}
