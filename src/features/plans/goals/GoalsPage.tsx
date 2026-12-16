import { useState, useMemo } from 'react';
import { Plus, Trash2, Trophy, ChevronRight } from 'lucide-react';
import { useApp } from '@/shared/context/AppContext';
import type { Goal } from '@/shared/types';
import { useFormatCurrency } from '@/shared/hooks/useData';
import { addMonths, parseISO, format } from 'date-fns';
import { Stat } from '@/shared/ui/Stat';
import { Button } from '@/shared/ui/Button';
import { Field } from '@/shared/ui/Field';
import { Input, Select } from '@/shared/ui/Input';
import { AmountField } from '@/shared/ui/AmountField';
import { DateField } from '@/shared/ui/DateField';
import { Segmented } from '@/shared/ui/Segmented';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Sheet } from '@/shared/ui/Sheet';
import { Money } from '@/shared/ui/Money';
import { addMoney, roundMoney, subtractMoney, sumMoney } from '@/shared/lib/money';
import { cn } from '@/shared/lib/cn';
import { choiceClass } from '@/shared/ui/choice';
import { PaceMeter } from '@/shared/ui/PaceMeter';
import { useToday } from '@/shared/hooks/useToday';
import { goalPace, type GoalPace } from '@/features/plans/goals/goalPace';

function makeEmptyForm() {
    return { name: '', targetAmount: '', saved: '', deadline: '', categoryId: '' };
}

const DEADLINES = [3, 6, 12] as const;

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

type ViewFilter = 'active' | 'completed' | 'all';

const STATUS_COPY: Record<GoalPace['status'], string> = {
    reached: 'Reached',
    overdue: 'Past deadline',
    behind: 'Behind pace',
    'on-track': 'On pace',
};

export function GoalsPage() {
    const { goals, categories, saveGoal, deleteGoal } = useApp();
    const fmt = useFormatCurrency();
    const [editingGoal, setEditingGoal] = useState<Goal | null>(null);
    const [showForm, setShowForm] = useState(false);
    const [deleteConfirm, setDeleteConfirm] = useState<Goal | null>(null);
    const [contributeGoal, setContributeGoal] = useState<Goal | null>(null);
    const [contributeAmount, setContributeAmount] = useState('');
    const [saving, setSaving] = useState(false);
    const [newId, setNewId] = useState('');
    const [viewFilter, setViewFilter] = useState<ViewFilter>('active');
    const [form, setForm] = useState(makeEmptyForm);
    const today = useToday();

    const categoryById = useMemo(() => new Map(categories.map(c => [c.id, c])), [categories]);
    const filteredGoals = useMemo(() => {
        if (viewFilter === 'all') return goals;
        if (viewFilter === 'completed') return goals.filter(g => g.status === 'completed');
        return goals.filter(g => g.status !== 'completed');
    }, [goals, viewFilter]);

    const activeGoals = goals.filter(g => g.status !== 'completed');
    const totalTarget = sumMoney(activeGoals.map(g => g.targetAmount));
    const totalSaved = sumMoney(activeGoals.map(g => g.currentAmount));
    const completedCount = goals.length - activeGoals.length;

    /** One save at a time, so a double tap can't count twice. */
    const save = async (goal: Goal) => {
        if (saving) return false;
        setSaving(true);
        const ok = await saveGoal(goal);
        setSaving(false);
        return ok;
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isSaveDisabled) return;
        const target = roundMoney(parseFloat(form.targetAmount));
        const saved = roundMoney(parseFloat(form.saved) || 0);
        const now = new Date().toISOString();
        const goal: Goal = {
            id: editingGoal?.id ?? newId,
            name: form.name.trim(),
            targetAmount: target,
            currentAmount: saved,
            deadline: form.deadline,
            categoryId: form.categoryId || undefined,
            status: saved >= target ? 'completed' : 'active',
            createdAt: editingGoal?.createdAt ?? now,
            updatedAt: now,
        };
        if (await save(goal)) handleCloseForm();
    };

    const openNew = () => {
        setEditingGoal(null);
        setNewId(crypto.randomUUID());
        setForm(makeEmptyForm());
        setShowForm(true);
    };

    const handleEdit = (g: Goal) => {
        setEditingGoal(g);
        setForm({ name: g.name, targetAmount: String(g.targetAmount), saved: g.currentAmount ? String(g.currentAmount) : '', deadline: g.deadline, categoryId: g.categoryId ?? '' });
        setShowForm(true);
    };

    const handleCloseForm = () => {
        setShowForm(false);
        setEditingGoal(null);
    };

    const closeContribute = () => {
        setContributeGoal(null);
        setContributeAmount('');
    };

    const contribution = parseFloat(contributeAmount);
    const handleContribute = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!contributeGoal || !(contribution > 0)) return;
        const newAmount = addMoney(contributeGoal.currentAmount, contribution);
        const updated: Goal = {
            ...contributeGoal,
            currentAmount: newAmount,
            status: newAmount >= contributeGoal.targetAmount ? 'completed' : 'active',
            updatedAt: new Date().toISOString(),
        };
        if (await save(updated)) closeContribute();
    };

    const handleMarkComplete = async (g: Goal) => {
        if (await save({ ...g, status: 'completed', currentAmount: Math.max(g.currentAmount, g.targetAmount), updatedAt: new Date().toISOString() })) {
            handleCloseForm();
        }
    };

    const isSaveDisabled = !form.name.trim() || !(parseFloat(form.targetAmount) > 0) || !form.deadline;
    const formPace = form.deadline && parseFloat(form.targetAmount) > 0
        ? goalPace({
            id: '', name: '', categoryId: undefined, status: 'active', deadline: form.deadline, createdAt: format(today, 'yyyy-MM-dd'), updatedAt: '',
            targetAmount: roundMoney(parseFloat(form.targetAmount)), currentAmount: roundMoney(parseFloat(form.saved) || 0),
        }, today)
        : null;
    const deadlineHint = formPace && formPace.perMonth > 0 && formPace.daysLeft > 0 ? `About ${fmt(formPace.perMonth)} a month gets you there.` : undefined;

    return (
        <div className="space-y-6">
            <h2 className="sr-only">Goals</h2>
            <div className="flex flex-wrap items-center gap-2">
                <Segmented
                    aria-label="Goal view"
                    value={viewFilter}
                    onChange={setViewFilter}
                    size="sm"
                    options={[{ value: 'active', label: 'Saving' }, { value: 'completed', label: 'Reached' }, { value: 'all', label: 'All' }]}
                />
                <Button variant="secondary" className="ml-auto" onClick={openNew}>
                    <Plus className="w-4 h-4" /> New goal
                </Button>
            </div>

            {goals.length > 0 && (
                <div className="flex flex-wrap gap-y-3">
                    <Stat dense label="Saved" value={<Money amount={Math.round(totalSaved)} tone="income" trimZero />} />
                    <Stat dense label="Target" value={<Money amount={Math.round(totalTarget)} trimZero />} />
                    <Stat dense label="Reached" value={<span className="num">{completedCount}</span>} />
                </div>
            )}

            {filteredGoals.length === 0 ? (
                <div className="border-t border-line">
                    <EmptyState
                        icon={<Trophy className="w-5 h-5" />}
                        title={viewFilter === 'completed' ? 'No goals reached yet' : goals.length > 0 ? 'Every goal is reached' : 'No savings goals yet'}
                        description={viewFilter === 'completed' ? 'Goals you finish land here.' : 'Set a target and a date; Pace works out what to put aside each month.'}
                        action={viewFilter !== 'completed' ? <Button variant="primary" onClick={openNew}><Plus className="w-4 h-4" /> New goal</Button> : undefined}
                    />
                </div>
            ) : (
                <ul className="border-t border-line lg:grid lg:grid-cols-2 lg:gap-x-10">
                    {filteredGoals.map(goal => {
                        const pace = goalPace(goal, today);
                        const linkedCat = goal.categoryId ? categoryById.get(goal.categoryId) : null;
                        const isActive = pace.status !== 'reached';
                        const attention = pace.status === 'behind' || pace.status === 'overdue';
                        return (
                            <li key={goal.id} className="border-b border-line py-4">
                                <button
                                    type="button"
                                    onClick={() => handleEdit(goal)}
                                    aria-label={`${goal.name}: ${fmt(goal.currentAmount)} of ${fmt(goal.targetAmount)}, ${STATUS_COPY[pace.status]}. Edit`}
                                    className="group w-full flex items-start gap-3 text-left rounded-sm"
                                >
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-body font-semibold text-ink truncate group-hover:underline underline-offset-4 decoration-line-strong">{goal.name}</span>
                                        <span className="block text-label text-ink-faint truncate mt-0.5">
                                            By {format(parseISO(goal.deadline), 'd MMM yyyy')}
                                            {linkedCat && ` · ${linkedCat.name}`}
                                        </span>
                                    </span>
                                    <span className="text-right shrink-0">
                                        <Money amount={goal.currentAmount} trimZero className="block text-title font-medium" />
                                        <span className="block text-label text-ink-faint">of <Money amount={goal.targetAmount} trimZero /></span>
                                    </span>
                                    <ChevronRight className="w-4 h-4 mt-1 shrink-0 text-ink-faint group-hover:text-ink transition-colors" strokeWidth={1.5} aria-hidden="true" />
                                </button>

                                <div className="mt-3 mr-7">
                                    <PaceMeter
                                        value={goal.currentAmount}
                                        max={goal.targetAmount}
                                        tick={isActive ? pace.expected : null}
                                        tone={isActive ? 'ink' : 'done'}
                                        label={`${goal.name} saved`}
                                        valueText={`${fmt(goal.currentAmount)} of ${fmt(goal.targetAmount)} saved`}
                                    />
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 mt-2 mr-7 text-label">
                                    <span className={cn(attention ? 'text-accent-ink' : pace.status === 'reached' ? 'text-income-ink' : 'text-ink-faint')}>
                                        {STATUS_COPY[pace.status]}
                                        {pace.status === 'overdue' && pace.daysLeft < 0 && ` by ${days(-pace.daysLeft)}`}
                                        {(pace.status === 'on-track' || pace.status === 'behind') && ` · ${pace.daysLeft === 0 ? 'due today' : `${days(pace.daysLeft)} left`}`}
                                    </span>
                                    {isActive && pace.perMonth > 0 && (
                                        <span className="text-ink-dim">
                                            <Money amount={pace.perMonth} trimZero className="text-ink font-medium" /> a month to make it
                                        </span>
                                    )}
                                </div>

                                {isActive && (
                                    <Button size="sm" variant="secondary" className="mt-3" onClick={() => { setContributeGoal(goal); setContributeAmount(''); }}>
                                        <Plus className="w-3.5 h-3.5" /> Add money
                                    </Button>
                                )}
                            </li>
                        );
                    })}
                </ul>
            )}

            <Sheet
                isOpen={!!contributeGoal}
                onClose={closeContribute}
                title="Add money"
                footer={
                    <Button type="submit" form="contribute-form" variant="primary" className="w-full" loading={saving} disabled={!(contribution > 0)}>
                        {contribution > 0 ? `Add ${fmt(contribution)}` : 'Add'}
                    </Button>
                }
            >
                {contributeGoal && (
                    <form id="contribute-form" onSubmit={handleContribute} className="p-5 space-y-4">
                        <div className="border-l-2 border-line-strong pl-3">
                            <p className="text-ink text-body font-medium">{contributeGoal.name}</p>
                            <p className="text-ink-faint text-label mt-0.5">{fmt(contributeGoal.currentAmount)} of {fmt(contributeGoal.targetAmount)} saved</p>
                        </div>
                        <Field
                            label="Amount"
                            htmlFor="contribute-amount"
                            hint={contribution > 0
                                ? `New total ${fmt(addMoney(contributeGoal.currentAmount, contribution))}${addMoney(contributeGoal.currentAmount, contribution) >= contributeGoal.targetAmount ? ', goal reached' : ''}`
                                : undefined}
                        >
                            <AmountField id="contribute-amount" value={contributeAmount} onChange={setContributeAmount} />
                            {subtractMoney(contributeGoal.targetAmount, contributeGoal.currentAmount) > 0 && (
                                <button
                                    type="button"
                                    onClick={() => setContributeAmount(String(subtractMoney(contributeGoal.targetAmount, contributeGoal.currentAmount)))}
                                    className={cn(choiceClass(false), 'mt-2')}
                                >
                                    All that's left · {fmt(subtractMoney(contributeGoal.targetAmount, contributeGoal.currentAmount))}
                                </button>
                            )}
                        </Field>
                    </form>
                )}
            </Sheet>

            <Sheet
                isOpen={showForm}
                onClose={handleCloseForm}
                title={editingGoal ? 'Edit goal' : 'New goal'}
                footer={
                    <div className="flex gap-2">
                        {editingGoal && (
                            <Button iconOnly variant="ghost" aria-label={`Delete ${editingGoal.name}`} onClick={() => { setDeleteConfirm(editingGoal); handleCloseForm(); }}>
                                <Trash2 className="w-4 h-4 text-danger-ink" />
                            </Button>
                        )}
                        <Button variant="primary" className="flex-1 sm:flex-none sm:ml-auto sm:min-w-40" type="submit" form="goal-form" loading={saving} disabled={isSaveDisabled}>
                            {editingGoal ? 'Save changes' : 'Create goal'}
                        </Button>
                    </div>
                }
            >
                <form id="goal-form" onSubmit={handleSave} className="px-5 pt-4 pb-5 space-y-5">
                    <Field label="Name" htmlFor="goal-name">
                        <Input id="goal-name" type="text" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Emergency fund, New laptop" />
                    </Field>
                    <div className="grid grid-cols-2 gap-3">
                        <Field label="Target" htmlFor="goal-amount">
                            <AmountField id="goal-amount" value={form.targetAmount} onChange={targetAmount => setForm(f => ({ ...f, targetAmount }))} />
                        </Field>
                        <Field label="Saved so far" htmlFor="goal-saved" optional>
                            <AmountField id="goal-saved" value={form.saved} onChange={saved => setForm(f => ({ ...f, saved }))} />
                        </Field>
                    </div>
                    <Field label="By" htmlFor="goal-deadline" hint={deadlineHint}>
                        <div className="flex flex-wrap gap-2 mb-2" role="group" aria-label="Deadline in">
                            {DEADLINES.map(m => {
                                const day = format(addMonths(today, m), 'yyyy-MM-dd');
                                return (
                                    <button key={m} type="button" aria-pressed={form.deadline === day} onClick={() => setForm(f => ({ ...f, deadline: day }))} className={choiceClass(form.deadline === day)}>
                                        {m === 12 ? 'In a year' : `In ${m} months`}
                                    </button>
                                );
                            })}
                        </div>
                        <DateField id="goal-deadline" value={form.deadline} min={editingGoal ? undefined : format(today, 'yyyy-MM-dd')} onChange={e => setForm(f => ({ ...f, deadline: e.target.value }))} />
                    </Field>
                    <Field label="Category" htmlFor="goal-category" optional hint="For your own reference.">
                        <Select id="goal-category" value={form.categoryId} onChange={e => setForm(f => ({ ...f, categoryId: e.target.value }))}>
                            <option value="">None</option>
                            {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </Select>
                    </Field>
                    {editingGoal && editingGoal.status !== 'completed' && (
                        <button type="button" onClick={() => void handleMarkComplete(editingGoal)} className="text-label text-ink-dim underline underline-offset-4 decoration-line-strong hover:text-ink hover:decoration-ink">
                            Mark as reached
                        </button>
                    )}
                </form>
            </Sheet>

            <Sheet isOpen={!!deleteConfirm} onClose={() => setDeleteConfirm(null)} title="Delete goal?">
                {deleteConfirm && (
                    <div className="p-5 space-y-4">
                        <div className="border-l-2 border-line-strong pl-3">
                            <p className="text-ink text-body font-medium">{deleteConfirm.name}</p>
                            <p className="text-ink-faint text-label mt-0.5">
                                {fmt(deleteConfirm.currentAmount)} of {fmt(deleteConfirm.targetAmount)} · by {format(parseISO(deleteConfirm.deadline), 'd MMM yyyy')}
                            </p>
                        </div>
                        <p className="text-ink-dim text-body">The goal and the progress recorded on it are removed. Your entries aren't touched.</p>
                        <div className="flex gap-2">
                            <Button variant="secondary" className="flex-1" onClick={() => setDeleteConfirm(null)}>Keep it</Button>
                            <Button variant="danger" className="flex-1" onClick={async () => { if (await deleteGoal(deleteConfirm.id)) setDeleteConfirm(null); }}>Delete</Button>
                        </div>
                    </div>
                )}
            </Sheet>
        </div>
    );
}
