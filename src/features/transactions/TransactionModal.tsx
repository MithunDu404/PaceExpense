import { useState, useEffect, useMemo, useRef } from 'react';
import { TrendingDown, TrendingUp, Target, Trash2 } from 'lucide-react';
import type { Transaction } from '@/shared/types';
import { useApp } from '@/shared/context/AppContext';
import { format, parseISO } from 'date-fns';
import { budgetInterval, resolveTransactionBudget } from '@/shared/lib/budgets';
import { roundMoney } from '@/shared/lib/money';
import { categoryForDescription } from '@/shared/lib/categoryGuess';
import { Sheet } from '@/shared/ui/Sheet';
import { Field } from '@/shared/ui/Field';
import { Input, Select, Textarea } from '@/shared/ui/Input';
import { DateField } from '@/shared/ui/DateField';
import { Button } from '@/shared/ui/Button';
import { Segmented } from '@/shared/ui/Segmented';

interface TransactionModalProps {
    isOpen: boolean;
    onClose: () => void;
    transaction?: Transaction | null;
}

const FORM_ID = 'transaction-form';

const amountToneClass: Record<'income' | 'expense', string> = {
    income: 'bg-income/5 border-income/20',
    expense: 'bg-expense/5 border-expense/20',
};
const amountTextToneClass: Record<'income' | 'expense', string> = {
    income: 'text-income-ink',
    expense: 'text-expense-ink',
};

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
    const [showOptional, setShowOptional] = useState(false);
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
        }
    }

    useEffect(() => {
        // On touch screens the keyboard would cover half the form before the
        // user has seen it, so only pointer devices get the amount focused.
        if (!isOpen || transaction || window.matchMedia('(pointer: coarse)').matches) return;
        const timer = setTimeout(() => amountRef.current?.focus(), 350);
        return () => clearTimeout(timer);
    }, [isOpen, transaction]);

    const filteredCategories = categories.filter(c => c.type === form.type || c.type === 'both');

    const activeBudgets = useMemo(() => {
        if (form.type !== 'expense' || !form.date) return [];
        const date = parseISO(form.date);
        return budgets.filter(b => {
            const { start, end } = budgetInterval(b, settings.cycleStartDay);
            return date >= start && date <= end;
        });
    }, [budgets, form.type, form.date, settings.cycleStartDay]);

    const autoResolvedBudgetId = useMemo(() => {
        if (form.type !== 'expense' || !form.categoryId || !form.date) return undefined;
        const mockTxn: Transaction = {
            id: '', type: 'expense', amount: 0,
            categoryId: form.categoryId, description: '', date: form.date,
        };
        return resolveTransactionBudget(mockTxn, activeBudgets, settings.cycleStartDay);
    }, [form.type, form.categoryId, form.date, activeBudgets, settings.cycleStartDay]);

    const effectiveBudgetId = form.budgetId || autoResolvedBudgetId;
    const effectiveBudget = budgets.find(b => b.id === effectiveBudgetId);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const amount = roundMoney(parseFloat(form.amount));
        if (!(amount > 0) || !form.categoryId || !form.description || !form.date) return;
        const t: Transaction = {
            id: transaction?.id || crypto.randomUUID(),
            type: form.type,
            amount,
            categoryId: form.categoryId,
            description: form.description,
            date: form.date,
            notes: form.notes || undefined,
            tags: form.tags ? form.tags.split(',').map(s => s.trim()).filter(Boolean) : undefined,
            budgetId: form.budgetId || undefined,
        };
        setSaving(true);
        const ok = transaction ? await updateTransaction(t) : await addTransaction(t);
        setSaving(false);
        if (ok) onClose();
    };

    const isExpense = form.type === 'expense';
    const tone = isExpense ? 'expense' : 'income';

    return (
        <Sheet
            isOpen={isOpen}
            onClose={onClose}
            title={transaction ? 'Edit Transaction' : 'New Transaction'}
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
                        {transaction ? 'Update' : isExpense ? 'Add Expense' : 'Add Income'}
                    </Button>
                </div>
            }
        >
            <form id={FORM_ID} onSubmit={handleSubmit} className="px-5 py-4 space-y-4">
                <Segmented
                    aria-label="Transaction type"
                    variant="tabs"
                    size="sm"
                    value={form.type}
                    onChange={t => setForm(f => ({ ...f, type: t, categoryId: '', budgetId: '' }))}
                    options={[
                        { value: 'expense', label: 'Expense', icon: <TrendingDown className="w-3.5 h-3.5" /> },
                        { value: 'income', label: 'Income', icon: <TrendingUp className="w-3.5 h-3.5" /> },
                    ]}
                    fill
                />

                <Field label="Amount" htmlFor="txn-amount" required>
                    <div className={`flex items-center gap-3 px-4 py-3 rounded-md border ${amountToneClass[tone]}`}>
                        <span className={`text-xl font-bold shrink-0 ${amountTextToneClass[tone]}`}>{settings.currencySymbol}</span>
                        <input
                            id="txn-amount"
                            ref={amountRef}
                            type="number"
                            inputMode="decimal"
                            min="0.01"
                            step="0.01"
                            value={form.amount}
                            onChange={e => setForm(f => ({ ...f, amount: e.target.value }))}
                            placeholder="0.00"
                            required
                            className="flex-1 bg-transparent text-ink text-2xl font-bold placeholder:text-ink-faint focus:outline-none tabular-nums min-w-0"
                        />
                    </div>
                </Field>

                <Field label="Description" htmlFor="txn-description" required>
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
                        placeholder="What was this for?"
                        required
                    />
                </Field>

                <Field label="Category" htmlFor="txn-category" required>
                    <Select
                        id="txn-category"
                        value={form.categoryId}
                        onChange={e => setForm(f => ({ ...f, categoryId: e.target.value, budgetId: '' }))}
                        required
                    >
                        <option value="">Select category…</option>
                        {filteredCategories.map(cat => (
                            <option key={cat.id} value={cat.id}>{cat.name}</option>
                        ))}
                    </Select>
                </Field>

                <Field label="Date" htmlFor="txn-date" required>
                    <DateField
                        id="txn-date"
                        value={form.date}
                        onChange={e => setForm(f => ({ ...f, date: e.target.value, budgetId: '' }))}
                        required
                    />
                </Field>

                {isExpense && activeBudgets.length > 0 && (
                    <Field label="Budget" htmlFor="txn-budget" hint={effectiveBudget ? `${form.budgetId ? 'Assigned to' : 'Auto-captured by'} ${effectiveBudget.name}` : undefined}>
                        <Select
                            id="txn-budget"
                            value={form.budgetId}
                            onChange={e => setForm(f => ({ ...f, budgetId: e.target.value }))}
                        >
                            <option value="">Budget (auto-detect)</option>
                            {activeBudgets.map(b => (
                                <option key={b.id} value={b.id}>{b.name}</option>
                            ))}
                        </Select>
                    </Field>
                )}

                <button
                    type="button"
                    onClick={() => setShowOptional(v => !v)}
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-md text-ink-faint hover:text-ink-dim hover:bg-raised transition-colors text-label font-medium border border-line"
                    aria-expanded={showOptional}
                >
                    <span>Notes &amp; tags {showOptional ? '' : '(optional)'}</span>
                    <Target className={`w-3.5 h-3.5 transition-transform duration-150 ${showOptional ? 'rotate-45' : ''}`} aria-hidden="true" />
                </button>

                {showOptional && (
                    <div className="space-y-3">
                        <Field label="Notes" htmlFor="txn-notes">
                            <Textarea
                                id="txn-notes"
                                value={form.notes}
                                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                                placeholder="Notes…"
                                rows={2}
                            />
                        </Field>
                        <Field label="Tags" htmlFor="txn-tags">
                            <Input
                                id="txn-tags"
                                type="text"
                                value={form.tags}
                                onChange={e => setForm(f => ({ ...f, tags: e.target.value }))}
                                placeholder="work, essential, …"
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
