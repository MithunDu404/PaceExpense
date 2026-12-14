import { useState, useEffect, useRef } from 'react';
import { ChevronDown, Trash2 } from 'lucide-react';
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
import { DateField } from '@/shared/ui/DateField';
import { Button } from '@/shared/ui/Button';
import { Segmented } from '@/shared/ui/Segmented';
import { cn } from '@/shared/lib/cn';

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

    const filteredCategories = categories.filter(c => c.type === form.type || c.type === 'both');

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
        if (!(amount > 0) || !form.categoryId || !form.description.trim() || !form.date || saving) return;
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
            <form id={FORM_ID} onSubmit={handleSubmit} className="px-5 py-4 space-y-4">
                <Segmented
                    aria-label="Entry type"
                    variant="tabs"
                    size="sm"
                    value={form.type}
                    onChange={switchType}
                    options={[{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }]}
                    fill
                />

                <Field label="Amount" htmlFor="txn-amount" required>
                    <AmountField id="txn-amount" ref={amountRef} large value={form.amount} onChange={amount => setForm(f => ({ ...f, amount }))} required />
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
                        {!!form.categoryId && !categories.some(c => c.id === form.categoryId) && <option value={form.categoryId}>Uncategorised</option>}
                        {filteredCategories.map(cat => (
                            <option key={cat.id} value={cat.id}>{cat.name}</option>
                        ))}
                    </Select>
                </Field>

                <Field label="Date" htmlFor="txn-date" required>
                    <DateField
                        id="txn-date"
                        value={form.date}
                        onChange={e => changeDate(e.target.value)}
                        required
                    />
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

                <button
                    type="button"
                    onClick={() => setShowOptional(v => !v)}
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-md text-ink-faint hover:text-ink-dim hover:bg-raised transition-colors text-label font-medium border border-line"
                    aria-expanded={showOptional}
                >
                    <span>Notes and tags</span>
                    <ChevronDown className={cn('w-4 h-4 transition-transform duration-150', showOptional && 'rotate-180')} strokeWidth={1.5} aria-hidden="true" />
                </button>

                {showOptional && (
                    <div className="space-y-3">
                        <Field label="Notes" htmlFor="txn-notes">
                            <Textarea
                                id="txn-notes"
                                value={form.notes}
                                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                                placeholder="Anything worth remembering"
                                rows={2}
                            />
                        </Field>
                        <Field label="Tags" htmlFor="txn-tags" hint="Separate with commas. Search finds them.">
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
