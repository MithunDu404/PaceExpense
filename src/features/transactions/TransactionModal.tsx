import { useMemo, useState, useEffect, useRef } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { Budget, Transaction } from '@/shared/types';
import { useApp } from '@/shared/context/AppContext';
import { format, parseISO } from 'date-fns';
import { budgetInterval, resolveTransactionBudget } from '@/shared/lib/budgets';
import { roundMoney } from '@/shared/lib/money';
import { categoryForDescription } from '@/shared/lib/categoryGuess';
import { Sheet } from '@/shared/ui/Sheet';
import { Field } from '@/shared/ui/Field';
import { Input, Select, Textarea } from '@/shared/ui/Input';
import { AmountField } from '@/shared/ui/AmountField';
import { DayChoice } from '@/shared/ui/DateField';
import { CategoryPicker } from '@/shared/ui/CategoryPicker';
import { topCategories } from '@/features/capture/captureMemory';
import { Button } from '@/shared/ui/Button';
import { Segmented } from '@/shared/ui/Segmented';

interface TransactionModalProps {
    isOpen: boolean;
    onClose: () => void;
    transaction?: Transaction | null;
}

const FORM_ID = 'transaction-form';

function makeEmptyForm() {
    return {
        type: 'expense' as 'income' | 'expense',
        amount: '',
        categoryId: '',
        description: '',
        date: format(new Date(), 'yyyy-MM-dd'),
        notes: '',
        tags: '',
        budgetId: '',
    };
}

function formFromTransaction(t: Transaction) {
    return {
        type: t.type,
        amount: String(t.amount),
        categoryId: t.categoryId,
        description: t.description,
        date: normalizeDateInput(t.date),
        notes: t.notes || '',
        tags: t.tags?.join(', ') || '',
        budgetId: t.budgetId || '',
    };
}

export function TransactionModal({ isOpen, onClose, transaction }: TransactionModalProps) {
    const { categories, budgets, transactions, addTransaction, updateTransaction, deleteTransaction, settings } = useApp();
    const [saving, setSaving] = useState(false);
    // One id per opening, so saving again after a lost reply can't add it twice.
    const [newId, setNewId] = useState('');
    const [showOptional, setShowOptional] = useState(false);
    const [missingCategory, setMissingCategory] = useState(false);
    const [form, setForm] = useState(makeEmptyForm);
    const amountRef = useRef<HTMLInputElement>(null);
    // The category this form chose itself from the description; a category the
    // user picks is never overwritten.
    const [autoCategory, setAutoCategory] = useState('');

    // Reset the form when the sheet opens for a different transaction, during
    // render rather than in an effect (react.dev: "adjusting state on prop change").
    const openKey = isOpen ? (transaction?.id ?? 'new') : null;
    const [formKey, setFormKey] = useState<string | null>(null);
    if (openKey !== formKey) {
        setFormKey(openKey);
        if (openKey) {
            setForm(transaction ? formFromTransaction(transaction) : makeEmptyForm());
            setShowOptional(!!(transaction?.notes || transaction?.tags?.length));
            setAutoCategory('');
            setMissingCategory(false);
            setNewId(crypto.randomUUID());
        }
    }

    useEffect(() => {
        // On touch screens the keyboard would cover half the form before the
        // user has seen it, so only pointer devices get the amount focused.
        if (!isOpen || transaction || window.matchMedia('(pointer: coarse)').matches) return;
        const timer = setTimeout(() => amountRef.current?.focus(), 350);
        return () => clearTimeout(timer);
    }, [isOpen, transaction]);

    // Most used first; worked out once per opening and type, so a pick never moves the chips.
    const filteredCategories = useMemo(
        () => (isOpen ? topCategories(categories, transactions, form.type, Infinity) : []),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [isOpen, categories, form.type],
    );

    const coversDate = (b: Budget, day: string) => {
        const { start, end } = budgetInterval(b, settings.cycleStartDay);
        const at = parseISO(day);
        return at >= start && at <= end;
    };
    const activeBudgets = isOpen && form.type === 'expense' && form.date
        ? budgets.filter(b => coversDate(b, form.date) || b.id === form.budgetId)
        : [];

    const autoResolvedBudgetId = form.type === 'expense' && form.categoryId && form.date
        ? resolveTransactionBudget(
            { id: '', type: 'expense', amount: 0, categoryId: form.categoryId, description: '', date: form.date },
            budgets, settings.cycleStartDay,
        )
        : undefined;

    const switchType = (type: Transaction['type']) => setForm(f => {
        const kept = categories.find(c => c.id === f.categoryId);
        return { ...f, type, budgetId: '', categoryId: kept?.type === 'both' || kept?.type === type ? f.categoryId : '' };
    });

    const changeDate = (date: string) => setForm(f => {
        const pinned = budgets.find(b => b.id === f.budgetId);
        return { ...f, date, budgetId: pinned && date && coversDate(pinned, date) ? f.budgetId : '' };
    });

    const effectiveBudgetId = form.budgetId || autoResolvedBudgetId;
    const effectiveBudget = budgets.find(b => b.id === effectiveBudgetId);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const amount = roundMoney(parseFloat(form.amount));
        if (!form.categoryId) {
            setMissingCategory(true);
            return;
        }
        if (!(amount > 0) || !form.description.trim() || !form.date || saving) return;
        const tags = form.tags.split(',').map(tag => tag.trim()).filter(Boolean);
        const t: Transaction = {
            id: transaction?.id ?? newId,
            type: form.type,
            amount,
            categoryId: form.categoryId,
            description: form.description.trim(),
            date: form.date,
            notes: form.notes.trim() || undefined,
            tags: tags.length ? tags : undefined,
            budgetId: form.budgetId || undefined,
            currency: transaction?.currency,
        };
        setSaving(true);
        const ok = transaction ? await updateTransaction(t) : await addTransaction(t);
        setSaving(false);
        if (ok) onClose();
    };

    const isExpense = form.type === 'expense';

    return (
        <Sheet
            isOpen={isOpen}
            onClose={onClose}
            title={transaction ? 'Edit entry' : 'New entry'}
            footer={
                <div className="flex gap-2">
                    {transaction && (
                        <Button
                            type="button"
                            iconOnly
                            variant="ghost"
                            aria-label={`Delete ${transaction.description}`}
                            onClick={() => { onClose(); void deleteTransaction(transaction.id); }}
                        >
                            <Trash2 className="w-4 h-4 text-danger-ink" />
                        </Button>
                    )}
                    <Button type="submit" form={FORM_ID} variant="key" loading={saving} className="flex-1">
                        {transaction ? 'Save changes' : isExpense ? 'Add expense' : 'Add income'}
                    </Button>
                </div>
            }
        >
            <form id={FORM_ID} onSubmit={handleSubmit} className="px-5 pt-2 pb-5 space-y-5">
                <Segmented
                    aria-label="Entry type"
                    variant="tabs"
                    size="sm"
                    value={form.type}
                    onChange={switchType}
                    options={[{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }]}
                    fill
                />

                <AmountField
                    id="txn-amount"
                    aria-label="Amount"
                    ref={amountRef}
                    large
                    income={!isExpense}
                    value={form.amount}
                    onChange={amount => setForm(f => ({ ...f, amount }))}
                    required
                />

                <Field label="What for" htmlFor="txn-description">
                    <Input
                        id="txn-description"
                        type="text"
                        value={form.description}
                        onChange={e => {
                            const description = e.target.value;
                            if (transaction || (form.categoryId && form.categoryId !== autoCategory)) {
                                setForm(f => ({ ...f, description }));
                                return;
                            }
                            const guess = categoryForDescription(transactions, form.type, description) ?? '';
                            setAutoCategory(guess);
                            setForm(f => ({ ...f, description, categoryId: guess }));
                        }}
                        placeholder={isExpense ? 'Lunch, Uber, Rent' : 'Salary, Refund'}
                        autoCapitalize="sentences"
                        enterKeyHint="done"
                        required
                    />
                </Field>

                <Field label="Category" htmlFor="txn-category" error={missingCategory && !form.categoryId ? 'Pick a category.' : undefined}>
                    <CategoryPicker
                        key={formKey}
                        limit={8}
                        id="txn-category"
                        label="Category"
                        categories={!!form.categoryId && !categories.some(c => c.id === form.categoryId)
                            ? [{ id: form.categoryId, name: 'Uncategorised', icon: '', color: '', type: form.type }, ...filteredCategories]
                            : filteredCategories}
                        value={form.categoryId}
                        onChange={categoryId => setForm(f => ({ ...f, categoryId, budgetId: '' }))}
                    />
                </Field>

                <Field label="Day" htmlFor="txn-date">
                    <DayChoice id="txn-date" value={form.date} onChange={changeDate} />
                </Field>

                {isExpense && activeBudgets.length > 0 && (
                    <Field label="Budget" htmlFor="txn-budget" hint={form.budgetId ? undefined : effectiveBudget ? `Counts in ${effectiveBudget.name}, by its category.` : 'No budget covers this category on that day.'}>
                        <Select
                            id="txn-budget"
                            value={form.budgetId}
                            onChange={e => setForm(f => ({ ...f, budgetId: e.target.value }))}
                        >
                            <option value="">Automatic</option>
                            {activeBudgets.map(b => (
                                <option key={b.id} value={b.id}>{b.name}</option>
                            ))}
                        </Select>
                    </Field>
                )}

                {!showOptional && (
                    <button
                        type="button"
                        onClick={() => setShowOptional(true)}
                        className="inline-flex items-center gap-1.5 h-11 lg:h-9 -ml-1 px-1 text-label font-medium text-ink-dim hover:text-ink transition-colors"
                        aria-expanded={false}
                    >
                        <Plus className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                        Add a note or tags
                    </button>
                )}

                {showOptional && (
                    <div className="space-y-3">
                        <Field label="Note" htmlFor="txn-notes" optional>
                            <Textarea
                                id="txn-notes"
                                value={form.notes}
                                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                                placeholder="Anything worth remembering"
                                rows={2}
                            />
                        </Field>
                        <Field label="Tags" htmlFor="txn-tags" optional hint="Separate with commas. Search finds them.">
                            <Input
                                id="txn-tags"
                                type="text"
                                value={form.tags}
                                onChange={e => setForm(f => ({ ...f, tags: e.target.value }))}
                                placeholder="work, gift"
                            />
                        </Field>
                    </div>
                )}
            </form>
        </Sheet>
    );
}

function normalizeDateInput(value: string) {
    if (!value) return value;
    try { return format(parseISO(value), 'yyyy-MM-dd'); } catch { return value; }
}
