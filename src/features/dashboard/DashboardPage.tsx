import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { ChevronRight, Receipt } from 'lucide-react';
import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import { useApp } from '@/shared/context/AppContext';
import { useBackup } from '@/shared/context/BackupContext';
import { FEATURES } from '@/shared/lib/mode';
import { useToday } from '@/shared/hooks/useToday';
import { periodEnd, periodLabel, shiftPeriod } from '@/shared/lib/cycle';
import { lastWeekReview, notes } from '@/shared/lib/insights';
import { PaceMeter } from '@/shared/ui/PaceMeter';
import { FirstRun } from '@/features/dashboard/FirstRun';
import { TransactionModal } from '@/features/transactions/TransactionModal';
import type { Transaction } from '@/shared/types';
import { PaceDial } from '@/features/dashboard/PaceDial';
import { usePaceModel, type PaceModel } from '@/features/dashboard/usePaceModel';
import { Money } from '@/shared/ui/Money';
import { Button } from '@/shared/ui/Button';
import { CategoryMark } from '@/shared/ui/CategoryMark';
import { EmptyState } from '@/shared/ui/EmptyState';
import { cn } from '@/shared/lib/cn';
import { formatPercent } from '@/shared/lib/currency';
import { useTween } from '@/shared/hooks/useTween';
import { monthWrap } from '@/shared/lib/insights';
import { QuickBudget } from '@/features/dashboard/QuickBudget';
import { dueRecurring, type DueEntry } from '@/shared/lib/patterns';

function SectionHead({ title, action, onAction }: { title: string; action: string; onAction: () => void }) {
    return (
        <div className="flex items-baseline justify-between mb-1">
            <h2 className="text-body font-semibold text-ink">{title}</h2>
            <button onClick={onAction} className="unit-label text-ink-faint hover:text-ink transition-colors py-2 -my-2">
                {action} →
            </button>
        </div>
    );
}

function Readout({ label, children, tone }: { label: string; children: ReactNode; tone?: 'income' }) {
    return (
        <div className="flex-1 py-3.5 px-3 border-l border-line">
            <span className="unit-label block text-ink-faint mb-1.5">{label}</span>
            <span className={cn('block text-body font-medium', tone === 'income' ? 'text-income-ink' : 'text-ink')}>{children}</span>
        </div>
    );
}

/** One quiet line that leads somewhere: a wrap, a week, a budget heading over. */
function Nudge({ onClick, attention, children }: { onClick: () => void; attention?: boolean; children: ReactNode }) {
    return (
        <button
            onClick={onClick}
            className="w-full flex items-center justify-between gap-3 py-3 border-b border-line text-left hover:bg-raised/60 transition-colors"
        >
            <span className="flex items-baseline gap-2.5 text-body text-ink-dim min-w-0">
                {attention && <span className="h-1.5 w-1.5 shrink-0 rounded-[1px] bg-accent translate-y-[-2px]" aria-hidden="true" />}
                <span>{children}</span>
            </span>
            <ChevronRight className="w-4 h-4 shrink-0 text-ink-faint" strokeWidth={1.5} />
        </button>
    );
}

/** A quiet line with one action on the right (Log it, Back up). */
function ActionNudge({ attention, action, label, onAction, children }: {
    attention?: boolean;
    action: string;
    label?: string;
    onAction: () => Promise<unknown>;
    children: ReactNode;
}) {
    const [busy, setBusy] = useState(false);
    return (
        <div className="flex items-center justify-between gap-3 py-2.5 border-b border-line">
            <span className="flex items-baseline gap-2.5 text-body text-ink-dim min-w-0">
                {attention && <span className="h-1.5 w-1.5 shrink-0 rounded-[1px] bg-accent translate-y-[-2px]" aria-hidden="true" />}
                <span>{children}</span>
            </span>
            <Button
                variant="secondary"
                size="sm"
                loading={busy}
                aria-label={label}
                onClick={async () => {
                    setBusy(true);
                    try { await onAction(); } finally { setBusy(false); }
                }}
            >
                {action}
            </Button>
        </div>
    );
}

/** A monthly bill or income that's due, with a one-tap log for its usual amount
 * (adding toasts with Undo, so a wrong tap costs nothing). */
function DueNudge({ entry, masked, onLog }: { entry: DueEntry; masked: boolean; onLog: () => Promise<boolean> }) {
    const income = entry.type === 'income';
    return (
        <ActionNudge attention={entry.overdue} action="Log it" label={`Log ${entry.description}`} onAction={onLog}>
            <span className="text-ink font-medium">{entry.description}</span>{' '}
            <Money amount={entry.amount} masked={masked} trimZero />{' '}
            {entry.overdue
                ? <>usually {income ? 'lands' : 'goes out'} by {format(entry.expected, 'd MMM')}. Not logged yet.</>
                : <>{income ? 'usually lands' : 'is due'} around {format(entry.expected, 'd MMM')}.</>}
        </ActionNudge>
    );
}

/** Data that lives only in this browser should have a copy elsewhere. */
function BackupNudge() {
    const { due, last, autoFile, backUpNow, reconnectAutoFile } = useBackup();
    const today = useToday();
    if (autoFile?.state === 'needs-permission') {
        return (
            <ActionNudge attention action="Allow" label="Allow the automatic backup" onAction={reconnectAutoFile}>
                <span className="text-ink font-medium">Automatic backup is paused</span> until you allow writing {autoFile.name}.
            </ActionNudge>
        );
    }
    if (!due) return null;
    const days = last ? differenceInCalendarDays(today, parseISO(last.at)) : null;
    return (
        <ActionNudge attention={days === null || days >= 14} action="Back up" label="Back up now" onAction={backUpNow}>
            {days === null
                ? <><span className="text-ink font-medium">Nothing is backed up yet.</span> Your entries live only in this browser.</>
                : <><span className="text-ink font-medium">Last backup {days} days ago.</span> Save a fresh copy.</>}
        </ActionNudge>
    );
}

function Hero({ model, onPlan }: { model: PaceModel; onPlan: () => void }) {
    const spent = useTween(model.spent);
    const left = useTween(Math.abs(model.left ?? 0));
    if (model.left === null) {
        return (
            <>
                <p className="text-body text-ink-dim mt-5">Spent this month</p>
                <p className="text-hero font-medium mt-1.5 mb-3.5"><Money amount={spent} variant="hero" /></p>
                <QuickBudget month={model.monthKey} onAdvanced={onPlan} />
            </>
        );
    }
    const over = model.left < 0;
    const gap = Math.round(model.paceGap ?? 0);
    const days = `${model.daysLeft} day${model.daysLeft === 1 ? '' : 's'}`;
    return (
        <>
            <p className="text-body text-ink-dim mt-5">{over ? 'Over plan by' : 'Left to spend'}</p>
            <p className={cn('text-hero font-medium mt-1.5 mb-3.5', over && 'text-accent-ink')}>
                <Money amount={left} variant="hero" />
            </p>
            <p className="text-body text-ink-dim flex flex-wrap items-baseline gap-x-3.5 gap-y-1.5">
                {over ? (
                    <span>{days} left in {model.monthLabel}</span>
                ) : (
                    <span>
                        <Money amount={Math.floor(model.perDay ?? 0)} trimZero className="text-ink font-semibold" /> a day for {days}
                    </span>
                )}
                <span className={cn('inline-flex items-center gap-1.5', gap > 0 ? 'text-accent-ink' : 'text-income-ink')}>
                    <span className="h-1.5 w-1.5 rounded-[1px] bg-current" aria-hidden="true" />
                    {gap === 0 ? 'On pace' : <><Money amount={Math.abs(gap)} trimZero /> {gap > 0 ? 'ahead of pace' : 'under pace'}</>}
                </span>
            </p>
        </>
    );
}

export function DashboardPage({ onNavigate }: { onNavigate: (page: string) => void }) {
    const { transactions, budgets, categories, isIncomeLocked, justAddedId, settings, addTransaction } = useApp();
    const model = usePaceModel();
    const navigate = useNavigate();
    const today = useToday();
    const [editing, setEditing] = useState<Transaction | null>(null);
    const startDay = model.startDay;
    const lastMonth = shiftPeriod(model.monthKey, -1);
    const firstRun = transactions.length === 0;

    const wrap = useMemo(
        () => (model.day <= 5 ? monthWrap(transactions, budgets, lastMonth, startDay) : null),
        [model.day, transactions, budgets, lastMonth, startDay],
    );
    const week = useMemo(
        () => (today.getDay() === 1 || today.getDay() === 2 ? lastWeekReview(transactions, today) : null),
        [transactions, today],
    );
    const attention = useMemo(
        () => notes(transactions, budgets, model.monthKey, today, startDay).find(n => n.kind === 'budget-projection') ?? null,
        [transactions, budgets, model.monthKey, today, startDay],
    );

    const categoryName = (id: string | null) => (id && categories.find(c => c.id === id)?.name) || 'Uncategorised';
    const recent = model.recent;
    const hasIncome = transactions.some(t => t.type === 'income');
    const showWrap = wrap !== null && wrap.spent > 0;
    const showWeek = !showWrap && week !== null && week.spent > 0;
    const due = useMemo(
        () => dueRecurring(transactions, today).filter(d => d.type === 'expense' || !isIncomeLocked).slice(0, 2),
        [transactions, today, isIncomeLocked],
    );
    const backup = useBackup();
    const showBackup = !FEATURES.cloudSync && (backup.due || backup.autoFile?.state === 'needs-permission');
    const logDue = (d: DueEntry) => addTransaction({
        id: crypto.randomUUID(),
        type: d.type,
        amount: d.amount,
        categoryId: d.categoryId,
        description: d.description,
        date: format(today, 'yyyy-MM-dd'),
    });

    return (
        <div className="mx-auto max-w-[1120px] lg:px-4">
            <h1 className="sr-only">Home</h1>
            <p className="unit-label text-ink-faint">{model.periodText} · Day {model.day}/{model.daysInMonth}</p>

            <div className="grid gap-12 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-16 lg:items-start">
                <section aria-label="This month">
                    <Hero model={model} onPlan={() => onNavigate('budgets')} />
                    {(attention || due.length > 0 || showBackup || showWrap || showWeek) && (
                        <div className="mt-6 border-t border-line">
                            {attention?.kind === 'budget-projection' && (
                                <Nudge attention onClick={() => onNavigate('budgets')}>
                                    <span className="text-ink font-medium">{attention.budgetName}</span>
                                    {attention.already
                                        ? <> is <Money amount={attention.over} trimZero /> over budget.</>
                                        : <> is heading <Money amount={attention.over} trimZero /> over by {format(periodEnd(model.monthKey, startDay), 'd MMM')}.</>}
                                </Nudge>
                            )}
                            {due.map(d => (
                                <DueNudge key={`${d.type}|${d.categoryId}|${d.description}`} entry={d} masked={isIncomeLocked && d.type === 'income'} onLog={() => logDue(d)} />
                            ))}
                            {showBackup && <BackupNudge />}
                            {showWrap && (
                                <Nudge onClick={() => void navigate({ to: '/analytics', search: { month: lastMonth } })}>
                                    <span className="text-ink font-medium">{startDay === 1 ? periodLabel(lastMonth, 1, 'name') : 'Last cycle'} wrap:</span>{' '}
                                    <Money amount={wrap.spent} trimZero /> spent
                                    {wrap.keptPct !== null && !isIncomeLocked && <>, {formatPercent(wrap.keptPct)} kept</>}
                                </Nudge>
                            )}
                            {showWeek && (
                                <Nudge onClick={() => void navigate({ to: '/analytics' })}>
                                    <span className="text-ink font-medium">Last week:</span> <Money amount={week.spent} trimZero /> spent
                                    {week.before > 0 && week.spent !== week.before && (
                                        <>, <Money amount={Math.abs(week.spent - week.before)} trimZero /> {week.spent < week.before ? 'less' : 'more'} than the week before</>
                                    )}
                                    {week.topCategoryId && <>. Most went to {categoryName(week.topCategoryId)}</>}.
                                </Nudge>
                            )}
                        </div>
                    )}
                    {model.target !== null && <PaceDial model={model} />}

                    {!firstRun && (
                    <div className="mt-8 overflow-hidden border-y border-line">
                    {/* Shifted left so the rule before each line's first figure is cut off. */}
                    <div className="flex flex-wrap -ml-[13px]">
                        <div className="flex flex-[1_1_45%]">
                        <Readout label="In" tone="income"><Money amount={Math.round(model.income)} masked={isIncomeLocked} trimZero /></Readout>
                        <Readout label="Out"><Money amount={Math.round(model.spent)} trimZero /></Readout>
                        </div>
                        <div className="flex flex-[1_1_45%]">
                        <Readout label="Net"><Money amount={Math.round(model.net)} masked={isIncomeLocked} signed trimZero /></Readout>
                        <Readout label="Saved">
                            {isIncomeLocked ? <Money amount={0} masked /> : <span className="num">{model.savingsRate === null ? '—' : formatPercent(model.savingsRate)}</span>}
                        </Readout>
                        </div>
                    </div>
                    </div>
                    )}
                    {model.target !== null && model.outsideBudgets > 0 && (
                        <p className="mt-3 text-label text-ink-faint">
                            <Money amount={model.outsideBudgets} trimZero /> of spending sits outside your budgets and doesn't count toward pace.
                        </p>
                    )}
                </section>

                <div className="grid gap-10">
                    {firstRun && (
                        <FirstRun
                            hasBudget={model.target !== null}
                            startDayChosen={settings.cycleStartDay !== 1}
                            onSettings={() => onNavigate('settings')}
                        />
                    )}
                    {model.envelopes.length > 0 && (
                        <section aria-label="Budgets">
                            <SectionHead title="Budgets" action="Plan" onAction={() => onNavigate('budgets')} />
                            {model.envelopes.map(env => (
                                <button
                                    key={env.id}
                                    type="button"
                                    onClick={() => onNavigate('budgets')}
                                    className="w-full grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-x-3 py-3 border-b border-line text-left hover:bg-raised/60 transition-colors"
                                >
                                    <CategoryMark code={env.code} color={env.color} icon={env.icon} name={env.markName} />
                                    <span className="min-w-0">
                                        <span className="block text-body font-medium text-ink truncate">{env.name}</span>
                                        <span className="block text-label text-ink-faint mt-0.5">
                                            <Money amount={env.spent} trimZero /> of <Money amount={env.limit} trimZero />
                                        </span>
                                    </span>
                                    <span className={cn('text-body font-medium text-right', env.left < 0 ? 'text-accent-ink' : 'text-ink')}>
                                        {env.left < 0 ? <><Money amount={-env.left} trimZero /> over</> : <><Money amount={env.left} trimZero /> left</>}
                                    </span>
                                    <span className="col-start-2 col-span-2 mt-2.5">
                                        <PaceMeter
                                            value={env.spent}
                                            max={env.limit}
                                            tick={model.day / model.daysInMonth}
                                            tone={env.left < 0 ? 'over' : 'ink'}
                                            label={`${env.name} budget`}
                                            valueText={`${env.limit > 0 ? Math.round((env.spent / env.limit) * 100) : 0}% used, ${Math.round((model.day / model.daysInMonth) * 100)}% of the month gone`}
                                        />
                                    </span>
                                </button>
                            ))}
                        </section>
                    )}

                    {!firstRun && (
                    <section aria-label="Recent">
                        <SectionHead title="Recent" action="All" onAction={() => onNavigate('transactions')} />
                        {recent.length === 0 ? (
                            <EmptyState
                                icon={<Receipt className="w-5 h-5" />}
                                title={isIncomeLocked && hasIncome ? 'Income entries are hidden' : 'Nothing logged yet'}
                                description={isIncomeLocked && hasIncome ? 'Unlock income to see them.' : 'Add your first expense with the + key.'}
                            />
                        ) : (
                            recent.map(t => (
                                <button
                                    key={t.id}
                                    onClick={() => setEditing(t)}
                                    aria-label={`Edit ${t.description}`}
                                    className={cn(
                                        'w-full grid grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 py-3 border-b border-line text-left hover:bg-raised/60 transition-colors',
                                        t.id === justAddedId && 'animate-row-new',
                                    )}
                                >
                                    <CategoryMark code={t.code} color={t.color} icon={t.icon} name={t.categoryName} />
                                    <span className="min-w-0">
                                        <span className="block text-body font-medium text-ink truncate">{t.description}</span>
                                        <span className="block text-label text-ink-faint mt-0.5 truncate">{t.categoryName} · {format(parseISO(t.date), 'd MMM')}</span>
                                    </span>
                                    <Money amount={t.type === 'income' ? t.amount : -t.amount} signed className="text-body font-medium text-right" />
                                </button>
                            ))
                        )}
                    </section>
                    )}
                </div>
            </div>

            <TransactionModal isOpen={editing !== null} onClose={() => setEditing(null)} transaction={editing} />
        </div>
    );
}
