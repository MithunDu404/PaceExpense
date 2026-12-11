import { useMemo, useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { MessageCircleQuestion } from 'lucide-react';
import { useApp } from '@/shared/context/AppContext';
import { useToday } from '@/shared/hooks/useToday';
import { periodLabel, periodOf } from '@/shared/lib/cycle';
import { useCategoryCodes } from '@/shared/hooks/useCategoryCodes';
import { FEATURES } from '@/shared/lib/mode';
import { localeForCurrency } from '@/shared/lib/currency';
import { subtractMoney } from '@/shared/lib/money';
import { cn } from '@/shared/lib/cn';
import { Money } from '@/shared/ui/Money';
import { Stat } from '@/shared/ui/Stat';
import { CategoryMark } from '@/shared/ui/CategoryMark';
import { EmptyState } from '@/shared/ui/EmptyState';
import { MonthStepper } from '@/shared/ui/MonthStepper';
import { AssistantSheet } from '@/features/assistant/AssistantSheet';
import {
    categoryRanks, monthBars, monthComparison, monthWrap, notes, prevMonth, weekCheckIn, type Note,
} from '@/shared/lib/insights';

function Section({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
    return (
        <section aria-label={title}>
            <div className="flex items-baseline justify-between mb-2">
                <h2 className="text-body font-semibold text-ink">{title}</h2>
                {aside}
            </div>
            {children}
        </section>
    );
}

function Delta({ now, before, label }: { now: number; before: number; label: string }) {
    if (before === 0 && now === 0) return null;
    const diff = subtractMoney(now, before);
    if (diff === 0) return <span>Same as {label}</span>;
    return (
        <span>
            <Money amount={Math.abs(diff)} trimZero /> {diff > 0 ? 'more' : 'less'} than {label}
        </span>
    );
}

export function AnalyticsPage() {
    const { transactions, budgets, categories, isIncomeLocked, amountsHidden, settings } = useApp();
    const codes = useCategoryCodes();
    const navigate = useNavigate();
    const search = useSearch({ strict: false });
    const today = useToday();
    const startDay = settings.cycleStartDay;
    const thisMonth = periodOf(today, startDay);
    const monthName = (key: string, form: 'name' | 'short' = 'name') => periodLabel(key, startDay, form);
    const month = search.month && search.month <= thisMonth ? search.month : thisMonth;
    const isCurrent = month === thisMonth;
    const [ask, setAsk] = useState<{ open: boolean; question: string | null }>({ open: false, question: null });

    const setMonth = (next: string) => void navigate({ to: '/analytics', search: { month: next === thisMonth ? undefined : next } });

    const categoryById = useMemo(() => new Map(categories.map(c => [c.id, c])), [categories]);
    const ranks = useMemo(() => categoryRanks(transactions, month, today, startDay), [transactions, month, today, startDay]);
    const comparison = useMemo(() => monthComparison(transactions, month, today, startDay), [transactions, month, today, startDay]);
    const bars = useMemo(() => monthBars(transactions, thisMonth, startDay), [transactions, thisMonth, startDay]);
    const wrap = useMemo(() => monthWrap(transactions, budgets, month, startDay), [transactions, budgets, month, startDay]);
    const week = useMemo(() => weekCheckIn(transactions, today), [transactions, today]);
    const worth = useMemo(() => notes(transactions, budgets, month, today, startDay), [transactions, budgets, month, today, startDay]);

    const compact = useMemo(() => new Intl.NumberFormat(localeForCurrency(settings.currency), { notation: 'compact', maximumFractionDigits: 1 }), [settings.currency]);
    const maxBar = Math.max(...bars.map(b => b.spent), 1);
    const topSpent = ranks[0]?.spent ?? 1;
    const before = monthName(prevMonth(month));
    const nameOf = (id: string | null) => (id && categoryById.get(id)?.name) || 'Uncategorised';

    const questions = [
        ranks[0] && `Why is ${nameOf(ranks[0].categoryId)} my biggest category in ${monthName(month)}?`,
        isCurrent ? 'Am I on track with my budgets this month?' : `How did ${monthName(month)} compare with the month before?`,
        'Where could I cut back next month?',
    ].filter((q): q is string => !!q);

    const noteText = (n: Note) => {
        if (n.kind === 'category-up') {
            return (
                <><strong className="font-semibold text-ink">{nameOf(n.categoryId)}</strong> is <Money amount={n.delta} trimZero /> ({n.pct}%) ahead of {isCurrent ? `the same point in ${before}` : before}.</>
            );
        }
        if (n.kind === 'budget-projection') {
            return n.already
                ? <><strong className="font-semibold text-ink">{n.budgetName}</strong> is already <Money amount={n.over} trimZero /> over.</>
                : <>At this pace <strong className="font-semibold text-ink">{n.budgetName}</strong> ends the month about <Money amount={n.over} trimZero /> over.</>;
        }
        return <><strong className="font-semibold text-ink">{n.description}</strong> (<Money amount={n.amount} trimZero />) is {n.pct}% of {startDay === 1 ? `${monthName(month)}'s spending` : `spending in ${monthName(month)}`}.</>;
    };

    return (
        <div className="mx-auto max-w-[1120px] lg:px-4">
            <div className="flex items-center gap-2 mb-6">
                <h1 className="text-title-lg font-semibold text-ink mr-auto">Insights</h1>
                <MonthStepper month={month} startDay={startDay} onChange={setMonth} max={thisMonth} />
            </div>

            <div key={month} className="animate-swap grid gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:grid-rows-[auto_auto_auto_1fr] lg:gap-x-16 lg:items-start">
                <div className="grid gap-8 lg:col-start-1 lg:row-start-1">
                    {isCurrent ? (
                        <section aria-label="This week">
                            <p className="unit-label text-ink-faint">This week · {week.days} day{week.days === 1 ? '' : 's'}</p>
                            <p className="text-display font-medium mt-1"><Money amount={week.spent} variant="hero" trimZero /></p>
                            <p className="text-body text-ink-dim mt-1">
                                <Delta now={week.spent} before={week.before} label="the same days last week" />
                                {week.topCategoryId && week.topSpent > 0 && <>. Most went to {nameOf(week.topCategoryId)}.</>}
                            </p>
                        </section>
                    ) : (
                        <section aria-label={`${monthName(month)} wrap`}>
                            <p className="unit-label text-ink-faint">{monthName(month)} wrap</p>
                            <p className="text-display font-medium mt-1"><Money amount={wrap.spent} variant="hero" trimZero /></p>
                            <p className="text-body text-ink-dim mt-1">
                                spent{wrap.keptPct !== null && !isIncomeLocked && !amountsHidden && <>, {wrap.keptPct}% of income kept</>}.
                                {wrap.budgeted !== null && (
                                    <> Budgets: <Money amount={wrap.withinBudgets} trimZero /> of <Money amount={wrap.budgeted} trimZero />{wrap.withinBudgets > wrap.budgeted ? ', over plan.' : ', within plan.'}</>
                                )}
                                {wrap.topCategoryId && <> Biggest: {nameOf(wrap.topCategoryId)}.</>}
                            </p>
                        </section>
                    )}

                    <div>
                        <div className="grid grid-cols-3">
                            <Stat dense label="In" tone="income" value={<Money amount={wrap.income} masked={isIncomeLocked} trimZero />} />
                            <Stat dense label="Out" value={<Money amount={wrap.spent} trimZero />} className="pl-3" />
                            <Stat dense label="Kept" value={isIncomeLocked ? <Money amount={0} masked /> : wrap.keptPct === null ? '—' : `${wrap.keptPct}%`} className="pl-3" />
                        </div>
                        <p className="mt-3 text-label text-ink-faint">
                            {comparison.before > 0 ? (
                                <>{isCurrent ? `By day ${comparison.cutoff}: ` : ''}<Delta now={comparison.spent} before={comparison.before} label={isCurrent ? `this point in ${before}` : before} />.</>
                            ) : `Nothing logged in ${before} to compare with.`}
                        </p>
                    </div>
                </div>

                <div className="lg:col-start-1 lg:row-start-2">
                    <Section title="Worth a look">
                        {worth.length === 0 ? (
                            <p className="text-body text-ink-dim">Nothing unusual in {monthName(month)}.</p>
                        ) : (
                            <ul className="divide-y divide-line border-y border-line">
                                {worth.map((n, i) => (
                                    <li key={i} className="py-3 text-body text-ink-dim flex gap-3">
                                        <span className={cn('mt-2 h-1.5 w-1.5 shrink-0 rounded-[1px]', n.kind === 'big-one' ? 'bg-ink-faint' : 'bg-accent')} aria-hidden="true" />
                                        <span>{noteText(n)}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Section>
                </div>

                <div className="lg:col-start-1 lg:row-start-3">
                    <Section title="Six months" aside={<span className="unit-label text-ink-faint">Spent</span>}>
                        <div className="grid grid-cols-6 gap-2 items-end h-44 border-b border-line" role="group" aria-label="Spending by month">
                            {bars.map(b => (
                                <button
                                    key={b.month}
                                    onClick={() => setMonth(b.month)}
                                    aria-pressed={b.month === month}
                                    aria-label={`${monthName(b.month)}: ${amountsHidden ? 'hidden' : compact.format(b.spent)}`}
                                    className="group h-full flex flex-col justify-end items-stretch gap-1.5"
                                >
                                    <span className={cn('num text-micro text-center', b.month === month ? 'text-ink font-medium' : 'text-ink-faint')}>
                                        {amountsHidden ? '••' : `${settings.currencySymbol}${compact.format(b.spent)}`}
                                    </span>
                                    <span
                                        className={cn('w-full rounded-t-sm transition-colors', b.month === month ? 'bg-ink' : 'bg-line-strong/60 group-hover:bg-line-strong')}
                                        style={{ height: `${Math.max(2, (b.spent / maxBar) * 75)}%` }}
                                    />
                                </button>
                            ))}
                        </div>
                        <div className="grid grid-cols-6 gap-2 mt-2">
                            {bars.map(b => (
                                <span key={b.month} className={cn('unit-label text-center', b.month === month ? 'text-ink' : 'text-ink-faint')}>{b.label}</span>
                            ))}
                        </div>
                    </Section>
                </div>

                <div className="grid gap-10 row-start-2 lg:col-start-2 lg:row-start-1 lg:row-span-4">
                    <Section title="Where it went" aside={<span className="unit-label text-ink-faint">vs {monthName(prevMonth(month), 'short')}</span>}>
                        {ranks.length === 0 ? (
                            <EmptyState title={`No spending in ${monthName(month)}`} description="Entries you log for this month will rank here." />
                        ) : (
                            <ul className="border-t border-line">
                                {ranks.map(r => {
                                    const cat = categoryById.get(r.categoryId);
                                    const diff = subtractMoney(r.spent, r.before);
                                    const flagged = r.before > 0 && diff >= Math.max(500, r.before * 0.25);
                                    return (
                                        <li key={r.categoryId}>
                                            <button
                                                onClick={() => void navigate({ to: '/transactions', search: { category: r.categoryId, month } })}
                                                className="w-full grid grid-cols-[28px_minmax(0,1fr)_7.5rem] items-center gap-x-3 gap-y-1.5 py-3 border-b border-line text-left hover:bg-raised/60 transition-colors"
                                            >
                                                <CategoryMark code={codes.get(r.categoryId) ?? '··'} color={cat?.color} icon={cat?.icon} name={cat?.name} size="sm" />
                                                <span className="text-body text-ink truncate">{cat?.name ?? 'Uncategorised'}</span>
                                                <Money amount={r.spent} trimZero className="text-body font-medium text-right" />
                                                <span className="col-start-2 h-1 bg-well relative" aria-hidden="true">
                                                    <span className="absolute inset-y-0 left-0 bg-ink" style={{ width: `${(r.spent / topSpent) * 100}%` }} />
                                                </span>
                                                <span className={cn('text-micro text-right num', flagged ? 'text-accent-ink' : 'text-ink-faint')}>
                                                    {r.before === 0 ? 'new' : diff === 0 ? 'same' : <><Money amount={Math.abs(diff)} trimZero /> {diff > 0 ? 'more' : 'less'}</>}
                                                </span>
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </Section>

                    {FEATURES.ai && (
                        <Section title="Ask Pace">
                            <div className="grid gap-2">
                                {questions.map(q => (
                                    <button
                                        key={q}
                                        onClick={() => setAsk({ open: true, question: q })}
                                        className="flex items-center gap-3 text-left px-3 py-2.5 rounded-md border border-line text-body text-ink hover:bg-raised transition-colors"
                                    >
                                        <MessageCircleQuestion className="w-4 h-4 shrink-0 text-ink-faint" strokeWidth={1.5} />
                                        {q}
                                    </button>
                                ))}
                                <button onClick={() => setAsk({ open: true, question: null })} className="text-left px-3 py-2 text-label text-ink-dim underline underline-offset-4 decoration-line-strong hover:decoration-ink">
                                    Ask something else
                                </button>
                            </div>
                        </Section>
                    )}
                </div>
            </div>

            {FEATURES.ai && (
                <AssistantSheet
                    isOpen={ask.open}
                    question={ask.question}
                    suggestions={questions}
                    onClose={() => setAsk({ open: false, question: null })}
                />
            )}
        </div>
    );
}
