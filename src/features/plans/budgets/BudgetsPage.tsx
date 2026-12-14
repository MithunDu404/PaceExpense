import { useState, useMemo } from 'react';
import { Plus, Trash2, Target, Check, ChevronRight, MessageCircle } from 'lucide-react';
import { useApp } from '@/shared/context/AppContext';
import type { Budget } from '@/shared/types';
import { useFormatCurrency } from '@/shared/hooks/useData';
import { addDays, format, parseISO } from 'date-fns';
import { Stat } from '@/shared/ui/Stat';
import { Button } from '@/shared/ui/Button';
import { Field } from '@/shared/ui/Field';
import { Input, Select } from '@/shared/ui/Input';
import { AmountField } from '@/shared/ui/AmountField';
import { DateField } from '@/shared/ui/DateField';
import { Segmented } from '@/shared/ui/Segmented';
import { MonthStepper } from '@/shared/ui/MonthStepper';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Sheet } from '@/shared/ui/Sheet';
import { Money } from '@/shared/ui/Money';
import { subtractMoney, sumMoney } from '@/shared/lib/money';
import { budgetInterval, resolveTransactionBudget } from '@/shared/lib/budgets';
import { dayOfPeriod, periodEnd, periodLabel, periodLength, periodOf, periodStart, shiftPeriod } from '@/shared/lib/cycle';
import { useCarryOver } from '@/shared/hooks/useCarryOver';
import { useToday } from '@/shared/hooks/useToday';
import { cn } from '@/shared/lib/cn';
import { PaceMeter } from '@/shared/ui/PaceMeter';
import { CategoryGlyph } from '@/shared/ui/CategoryIcon';
import { CategoryMark } from '@/shared/ui/CategoryMark';
import { useCategoryCodes } from '@/shared/hooks/useCategoryCodes';
import { typicalSpend } from '@/shared/lib/patterns';
import { useAskPace } from '@/shared/context/AskContext';

type TimelineType = 'monthly' | 'custom';

function makeEmptyForm(month: string) {
    return {
        name: '',
        categoryIds: [] as string[],
        amount: '',
        timelineType: 'monthly' as TimelineType,
        selectedMonth: month,
        startDate: '',
        endDate: '',
    };
}

function budgetLabel(budget: Budget, startDay: number): string {
    if (budget.timelineType === 'custom' && budget.startDate && budget.endDate) {
        return `${format(parseISO(budget.startDate), 'd MMM yyyy')} – ${format(parseISO(budget.endDate), 'd MMM yyyy')}`;
    }
    return periodLabel(budget.month, startDay);
}

/** Share of the budget's period gone by the end of today, or null when today is outside it. */
function elapsedShare(budget: Budget, today: Date, startDay: number): number | null {
    const { start, end } = budgetInterval(budget, startDay);
    const from = start.getTime();
    const to = end.getTime() + 1;
    const now = addDays(today, 1).getTime();
    if (!(now > from && now <= to)) return null;
    return (now - from) / (to - from);
}

export function BudgetsPage() {
    const { budgets, categories, transactions, saveBudget, deleteBudget, settings } = useApp();
    const startDay = settings.cycleStartDay;
    const fmt = useFormatCurrency();
    const ask = useAskPace();
    const today = useToday();
    const thisMonth = periodOf(today, startDay);
    const [editingBudget, setEditingBudget] = useState<Budget | null>(null);
    const [showForm, setShowForm] = useState(false);
    const [saving, setSaving] = useState(false);
    const [newId, setNewId] = useState('');
    const [deleteConfirm, setDeleteConfirm] = useState<Budget | null>(null);
    const [filterMonth, setFilterMonth] = useState(thisMonth);
    const carryOver = useCarryOver(filterMonth);
    const [viewMode, setViewMode] = useState<'monthly' | 'all'>('monthly');
    const [form, setForm] = useState(() => makeEmptyForm(thisMonth));
    const suggestion = useMemo(
        () => (form.timelineType === 'monthly' && form.categoryIds.length > 0
            ? typicalSpend(transactions, form.categoryIds, form.selectedMonth, startDay)
            : null),
        [transactions, form.timelineType, form.categoryIds, form.selectedMonth, startDay],
    );

    const monthOptions = [...new Set([...Array.from({ length: 10 }, (_, i) => shiftPeriod(thisMonth, i - 6)), filterMonth, form.selectedMonth])].sort();

    // Where a category counts twice, the budget made first gets the spending.
    const covered = budgets.flatMap(b => {
        if (b.id === editingBudget?.id) return [];
        if (form.timelineType === 'custom' && !(form.startDate && form.endDate)) return [];
        const mine = budgetInterval({ ...b, timelineType: form.timelineType, month: form.selectedMonth, startDate: form.startDate, endDate: form.endDate }, startDay);
        const theirs = budgetInterval(b, startDay);
        const shared = theirs.start <= mine.end && theirs.end >= mine.start ? form.categoryIds.filter(id => b.categoryIds.includes(id)) : [];
        return shared.length > 0 ? [{ budget: b, names: shared.map(id => categories.find(c => c.id === id)?.name).filter(Boolean).join(', ') }] : [];
    });

    const expenseCategories = categories.filter(c => c.type === 'expense' || c.type === 'both');
    const categoryById = useMemo(() => new Map(categories.map(c => [c.id, c])), [categories]);
    const codes = useCategoryCodes();

    const visibleBudgets = useMemo(() => {
        if (viewMode === 'all') return budgets;
        const monthStart = periodStart(filterMonth, startDay);
        const monthEnd = periodEnd(filterMonth, startDay);
        return budgets.filter(b => {
            if (b.timelineType !== 'custom') return b.month === filterMonth;
            const { start, end } = budgetInterval(b, startDay);
            return start <= monthEnd && end >= monthStart;
        });
    }, [budgets, filterMonth, viewMode, startDay]);

    const spentByBudget = useMemo(() => {
        const amounts: Record<string, number[]> = {};
        for (const t of transactions) {
            if (t.type !== 'expense') continue;
            const budgetId = resolveTransactionBudget(t, budgets, startDay);
            if (budgetId) (amounts[budgetId] ??= []).push(t.amount);
        }
        return Object.fromEntries(Object.entries(amounts).map(([id, list]) => [id, sumMoney(list)])) as Record<string, number>;
    }, [transactions, budgets, startDay]);

    const totalBudget = sumMoney(visibleBudgets.map(b => b.amount));
    const totalSpent = sumMoney(visibleBudgets.map(b => spentByBudget[b.id] || 0));
    const totalRemaining = subtractMoney(totalBudget, totalSpent);
    const isCurrentMonth = viewMode === 'monthly' && filterMonth === thisMonth;

    const datesBackwards = form.timelineType === 'custom' && !!form.startDate && !!form.endDate && form.endDate < form.startDate;
    const isSaveDisabled = !form.name.trim() || !(parseFloat(form.amount) > 0) || datesBackwards ||
        (form.timelineType === 'custom' && (!form.startDate || !form.endDate));

    const openNew = () => {
        setEditingBudget(null);
        setNewId(crypto.randomUUID());
        setForm(makeEmptyForm(viewMode === 'monthly' ? filterMonth : thisMonth));
        setShowForm(true);
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isSaveDisabled || saving) return;
        const budget: Budget = {
            id: editingBudget?.id ?? newId,
            name: form.name.trim(),
            categoryIds: form.categoryIds,
            amount: parseFloat(form.amount),
            month: form.timelineType === 'monthly' ? form.selectedMonth : form.startDate.slice(0, 7),
            timelineType: form.timelineType,
            startDate: form.timelineType === 'custom' ? form.startDate : undefined,
            endDate: form.timelineType === 'custom' ? form.endDate : undefined,
        };
        setSaving(true);
        const ok = await saveBudget(budget);
        setSaving(false);
        if (!ok) return;
        handleCloseForm();
        // Show it where it landed, when that isn't the month on screen.
        if (viewMode === 'monthly' && budget.timelineType === 'monthly') setFilterMonth(budget.month);
    };

    const handleEdit = (b: Budget) => {
        setEditingBudget(b);
        setForm({
            name: b.name,
            categoryIds: [...b.categoryIds],
            amount: String(b.amount),
            timelineType: b.timelineType ?? 'monthly',
            selectedMonth: b.month,
            startDate: b.startDate ?? '',
            endDate: b.endDate ?? '',
        });
        setShowForm(true);
    };

    const handleCloseForm = () => {
        setShowForm(false);
        setEditingBudget(null);
    };

    const toggleCategory = (catId: string) => {
        setForm(f => ({
            ...f,
            categoryIds: f.categoryIds.includes(catId)
                ? f.categoryIds.filter(id => id !== catId)
                : [...f.categoryIds, catId],
        }));
    };

    return (
        <div className="space-y-6">
            <h2 className="sr-only">Budgets</h2>
            <div className="flex flex-wrap items-center gap-2">
                <Segmented
                    aria-label="Budget view"
                    value={viewMode}
                    onChange={setViewMode}
                    size="sm"
                    options={[{ value: 'monthly', label: 'Month' }, { value: 'all', label: 'All' }]}
                />
                {viewMode === 'monthly' && <MonthStepper month={filterMonth} startDay={startDay} onChange={setFilterMonth} className={cn('order-last sm:order-none sm:w-auto sm:flex-none', ask ? 'min-w-40 flex-1' : 'w-full')} />}
                {ask && (
                    <Button variant="ghost" className="order-last sm:order-none sm:ml-auto" onClick={() => ask(`Plan my budgets for ${periodLabel(viewMode === 'monthly' ? filterMonth : thisMonth, startDay)} from what I usually spend`)}>
                        <MessageCircle className="w-4 h-4" strokeWidth={1.5} /> Plan it for me
                    </Button>
                )}
                <Button variant="secondary" className={ask ? 'ml-auto sm:ml-0' : 'ml-auto'} onClick={openNew}>
                    <Plus className="w-4 h-4" /> New budget
                </Button>
            </div>

            <div key={filterMonth} className="space-y-6 animate-swap">
                {visibleBudgets.length > 0 && (
                    <div>
                        <div className="flex flex-wrap gap-y-3">
                            <Stat dense label="Budget" value={<Money amount={Math.round(totalBudget)} trimZero />} />
                            <Stat dense label="Spent" value={<Money amount={Math.round(totalSpent)} trimZero />} />
                            <Stat dense label={totalRemaining < 0 ? 'Over' : 'Left'} value={<Money amount={Math.abs(Math.round(totalRemaining))} trimZero />} tone={totalRemaining < 0 ? 'over' : 'neutral'} />
                        </div>
                        {isCurrentMonth && (
                            <p className="mt-3 flex items-center gap-2 text-label text-ink-faint">
                                <span className="inline-block h-3 w-0.5 bg-accent" aria-hidden="true" />
                                Even pace for day {dayOfPeriod(today, thisMonth, startDay)} of {periodLength(thisMonth, startDay)}
                            </p>
                        )}
                    </div>
                )}

                {visibleBudgets.length === 0 ? (
                    <div className="border-t border-line">
                        <EmptyState
                            icon={<Target className="w-5 h-5" />}
                            title={viewMode === 'monthly' ? `No budgets for ${periodLabel(filterMonth, startDay, 'name')}` : 'No budgets yet'}
                            description="A budget groups categories under one limit, like Food or Getting around, and tracks the month against an even pace."
                            action={
                                <div className="flex flex-wrap justify-center gap-2">
                                    {viewMode === 'monthly' && carryOver.previous.length > 0 && (
                                        <Button variant="primary" onClick={() => void carryOver.copy()} loading={carryOver.copying}>
                                            Copy {carryOver.previous.length} from {carryOver.from}
                                        </Button>
                                    )}
                                    <Button variant={viewMode === 'monthly' && carryOver.previous.length > 0 ? 'secondary' : 'primary'} onClick={openNew}><Plus className="w-4 h-4" /> New budget</Button>
                                </div>
                            }
                        />
                    </div>
                ) : (
                    <ul className="border-t border-line lg:grid lg:grid-cols-2 lg:gap-x-10">
                        {visibleBudgets.map(budget => {
                            const spent = spentByBudget[budget.id] || 0;
                            const isOver = spent > budget.amount;
                            const remaining = subtractMoney(budget.amount, spent);
                            const linked = budget.categoryIds.map(id => categoryById.get(id)?.name).filter(Boolean);
                            const first = categoryById.get(budget.categoryIds[0]);
                            const elapsed = elapsedShare(budget, today, startDay);
                            const aheadOfPace = elapsed !== null && budget.amount > 0 && spent / budget.amount > elapsed + 0.05;
                            const status = isOver ? 'Over budget' : aheadOfPace ? 'Ahead of pace' : elapsed !== null ? 'On pace' : `${Math.round(budget.amount > 0 ? (spent / budget.amount) * 100 : 0)}% used`;

                            return (
                                <li key={budget.id} className="border-b border-line">
                                    <button
                                        type="button"
                                        onClick={() => handleEdit(budget)}
                                        aria-label={`${budget.name}: ${fmt(spent)} of ${fmt(budget.amount)}, ${status}. Edit`}
                                        className="group w-full text-left py-4 lg:px-2 lg:-mx-2 lg:w-[calc(100%+1rem)] rounded-sm hover:bg-raised/50 transition-colors"
                                    >
                                        <span className="flex items-start gap-3">
                                            <CategoryMark
                                                code={first ? codes.get(first.id) ?? '··' : '··'}
                                                color={first?.color}
                                                icon={first?.icon}
                                                name={first?.name ?? budget.name}
                                            />
                                            <span className="min-w-0 flex-1">
                                                <span className="block text-body font-semibold text-ink truncate">{budget.name}</span>
                                                <span className="block text-label text-ink-faint truncate mt-0.5">
                                                    {viewMode === 'all' || budget.timelineType === 'custom' ? `${budgetLabel(budget, startDay)} · ` : ''}
                                                    {linked.length ? linked.join(', ') : 'No categories: pick entries by hand'}
                                                </span>
                                            </span>
                                            <span className={cn('text-right shrink-0', isOver ? 'text-accent-ink' : 'text-ink')}>
                                                <Money amount={Math.abs(remaining)} trimZero className="block text-title font-medium" />
                                                <span className="block text-label text-ink-faint">{isOver ? 'over' : 'left'}</span>
                                            </span>
                                            <ChevronRight className="w-4 h-4 mt-1 shrink-0 text-ink-faint group-hover:text-ink transition-colors" strokeWidth={1.5} aria-hidden="true" />
                                        </span>
                                        <span className="block mt-3 ml-12 mr-7">
                                            <PaceMeter
                                                value={spent}
                                                max={budget.amount}
                                                tick={elapsed}
                                                tone={isOver ? 'over' : 'ink'}
                                                label={`${budget.name} spent`}
                                                valueText={`${fmt(spent)} of ${fmt(budget.amount)}${elapsed !== null ? `, ${Math.round(elapsed * 100)}% of the period gone` : ''}`}
                                            />
                                        </span>
                                        <span className="flex justify-between gap-3 mt-2 ml-12 mr-7 text-label text-ink-faint">
                                            <span><Money amount={spent} trimZero /> of <Money amount={budget.amount} trimZero /></span>
                                            <span className={aheadOfPace || isOver ? 'text-accent-ink' : undefined}>{status}</span>
                                        </span>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>

            <Sheet
                isOpen={showForm}
                onClose={handleCloseForm}
                title={editingBudget ? 'Edit budget' : 'New budget'}
                footer={
                    <div className="flex gap-2">
                        {editingBudget && (
                            <Button
                                iconOnly
                                variant="ghost"
                                aria-label={`Delete ${editingBudget.name}`}
                                onClick={() => { setDeleteConfirm(editingBudget); handleCloseForm(); }}
                            >
                                <Trash2 className="w-4 h-4 text-danger-ink" />
                            </Button>
                        )}
                        <Button type="submit" form="budget-form" variant="primary" loading={saving} disabled={isSaveDisabled} className="flex-1 sm:flex-none sm:ml-auto sm:min-w-40">
                            {editingBudget ? 'Save changes' : 'Create budget'}
                        </Button>
                    </div>
                }
            >
                <form id="budget-form" onSubmit={handleSave} className="px-5 pt-4 pb-5 space-y-5">
                    <Field label="Name" htmlFor="budget-name" required>
                        <Input id="budget-name" type="text" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Food, Getting around, Trip to Goa" />
                    </Field>

                    <Field label="Limit" htmlFor="budget-amount" required>
                        <AmountField id="budget-amount" value={form.amount} onChange={amount => setForm(f => ({ ...f, amount }))} />
                        {suggestion && Number(form.amount) !== suggestion.typical && (
                            <p className="mt-2 text-label text-ink-faint">
                                These categories took about <span className="text-ink-dim num">{fmt(suggestion.typical)}</span> a month
                                over the last {suggestion.periods.length === 1 ? 'month' : `${suggestion.periods.length} months`}.{' '}
                                <button
                                    type="button"
                                    onClick={() => setForm(f => ({ ...f, amount: String(suggestion.typical) }))}
                                    className="text-ink underline underline-offset-4 decoration-line-strong hover:decoration-ink"
                                >
                                    Use {fmt(suggestion.typical)}
                                </button>
                            </p>
                        )}
                    </Field>

                    <Field label="Period" htmlFor="budget-timeline">
                        <div className="space-y-2">
                            <Segmented
                                aria-label="Period type"
                                value={form.timelineType}
                                onChange={t => setForm(f => ({ ...f, timelineType: t }))}
                                options={[{ value: 'monthly', label: 'A month' }, { value: 'custom', label: 'Custom dates' }]}
                            />
                            {form.timelineType === 'monthly' ? (
                                <Select id="budget-timeline" value={form.selectedMonth} onChange={e => setForm(f => ({ ...f, selectedMonth: e.target.value }))}>
                                    {monthOptions.map(key => <option key={key} value={key}>{periodLabel(key, startDay)}</option>)}
                                </Select>
                            ) : (
                                <div className="grid grid-cols-2 gap-3">
                                    <Field label="Starts" htmlFor="budget-start">
                                        <DateField id="budget-start" value={form.startDate} onChange={e => setForm(f => ({ ...f, startDate: e.target.value }))} />
                                    </Field>
                                    <Field label="Ends" htmlFor="budget-end" error={datesBackwards ? 'This is before it starts.' : undefined}>
                                        <DateField id="budget-end" value={form.endDate} min={form.startDate} onChange={e => setForm(f => ({ ...f, endDate: e.target.value }))} />
                                    </Field>
                                </div>
                            )}
                        </div>
                    </Field>

                    <fieldset className="space-y-2">
                        <div className="flex items-baseline justify-between gap-3">
                            <legend className="text-label font-medium text-ink-dim">
                                Categories <span className="text-ink-faint font-normal">{form.categoryIds.length ? `${form.categoryIds.length} chosen` : 'optional'}</span>
                            </legend>
                            {form.categoryIds.length > 0 && (
                                <button type="button" onClick={() => setForm(f => ({ ...f, categoryIds: [] }))} className="text-ink-faint hover:text-ink text-label underline underline-offset-4 decoration-line-strong">
                                    Clear
                                </button>
                            )}
                        </div>
                        <p className="text-ink-faint text-label">
                            Spending in these categories counts here automatically. With none chosen, assign entries by hand.
                        </p>
                        {covered.map(({ budget, names }) => (
                            <p key={budget.id} className="text-label text-warn-ink" role="status">
                                {names} already counts in {budget.name}. Spending goes to the budget made first.
                            </p>
                        ))}
                        <div className="flex flex-wrap gap-2 pt-1">
                            {expenseCategories.map(cat => {
                                const selected = form.categoryIds.includes(cat.id);
                                return (
                                    <button
                                        key={cat.id}
                                        type="button"
                                        aria-pressed={selected}
                                        onClick={() => toggleCategory(cat.id)}
                                        className={cn(
                                            'inline-flex items-center gap-2 h-9 pl-2.5 pr-3 rounded-md border text-label transition-colors',
                                            selected ? 'border-ink ring-1 ring-inset ring-ink text-ink font-medium' : 'border-line text-ink-dim hover:text-ink hover:border-line-strong',
                                        )}
                                    >
                                        {selected
                                            ? <Check className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                                            : <CategoryGlyph icon={cat.icon} name={cat.name} color={cat.color} className="w-3.5 h-3.5" />}
                                        {cat.name}
                                    </button>
                                );
                            })}
                        </div>
                    </fieldset>
                </form>
            </Sheet>

            <Sheet isOpen={!!deleteConfirm} onClose={() => setDeleteConfirm(null)} title="Delete budget?">
                {deleteConfirm && (
                    <div className="p-5 space-y-4">
                        <div className="border-l-2 border-line-strong pl-3">
                            <p className="text-ink text-body font-medium">{deleteConfirm.name}</p>
                            <p className="text-ink-faint text-label mt-0.5">{budgetLabel(deleteConfirm, startDay)} · {fmt(deleteConfirm.amount)}</p>
                        </div>
                        <p className="text-ink-dim text-body">Entries stay where they are; they just stop counting toward this budget.</p>
                        <div className="flex gap-2">
                            <Button variant="secondary" className="flex-1" onClick={() => setDeleteConfirm(null)}>Keep it</Button>
                            <Button variant="danger" className="flex-1" onClick={async () => { if (await deleteBudget(deleteConfirm.id)) setDeleteConfirm(null); }}>Delete</Button>
                        </div>
                    </div>
                )}
            </Sheet>
        </div>
    );
}
