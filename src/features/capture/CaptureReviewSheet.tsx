import { useEffect, useState } from 'react';
import { AlertTriangle, ClipboardPaste, Trash2 } from 'lucide-react';
import { parseISO, differenceInCalendarDays, isWithinInterval } from 'date-fns';
import { useApp } from '@/shared/context/AppContext';
import type { Budget, Transaction } from '@/shared/types';
import type { DraftTransaction } from '@/shared/types/capture';
import { normalizeWords } from '@/features/capture/captureParse';
import { categoryForDescription } from '@/shared/lib/categoryGuess';
import { budgetInterval, resolveTransactionBudget } from '@/shared/lib/budgets';
import { Sheet } from '@/shared/ui/Sheet';
import { Field } from '@/shared/ui/Field';
import { Input, Select } from '@/shared/ui/Input';
import { DateField } from '@/shared/ui/DateField';
import { Button } from '@/shared/ui/Button';
import { Segmented } from '@/shared/ui/Segmented';
import { Chip } from '@/shared/ui/Chip';
import { EmptyState } from '@/shared/ui/EmptyState';

interface CaptureReviewSheetProps {
    isOpen: boolean;
    onClose: () => void;
    initialDrafts: DraftTransaction[];
}

/** Same amount, ±1 day, and at least one shared description word — the
 * normal failure mode for bulk SMS paste is re-pasting an overlapping
 * range, so this errs toward flagging rather than missing a repeat. */
function detectDuplicate(draft: DraftTransaction, transactions: Transaction[]): boolean {
    let draftDate: Date;
    try {
        draftDate = parseISO(draft.date);
    } catch {
        return false;
    }
    const draftWords = new Set(normalizeWords(draft.description));

    return transactions.some((t) => {
        if (t.type !== draft.type) return false;
        if (Math.abs(t.amount - draft.amount) > 0.01) return false;
        let existingDate: Date;
        try {
            existingDate = parseISO(t.date);
        } catch {
            return false;
        }
        if (Math.abs(differenceInCalendarDays(existingDate, draftDate)) > 1) return false;

        const existingWords = new Set(normalizeWords(t.description));
        if (draftWords.size === 0 || existingWords.size === 0) return true;
        for (const word of draftWords) {
            if (existingWords.has(word)) return true;
        }
        return false;
    });
}

/** Budgets whose active window (monthly or custom range) covers the given
 * date — mirrors TransactionModal's activeBudgets logic so Quick Capture
 * offers the same auto-detect/override choice as manual entry. */
function activeBudgetsForDate(budgets: Budget[], date: string, startDay: number): Budget[] {
    const day = parseISO(date);
    return budgets.filter((b) => isWithinInterval(day, budgetInterval(b, startDay)));
}

export function CaptureReviewSheet({ isOpen, onClose, initialDrafts }: CaptureReviewSheetProps) {
    const { categories, budgets, transactions, addTransaction, addToast, settings } = useApp();
    const startDay = settings.cycleStartDay;
    const [drafts, setDrafts] = useState<DraftTransaction[]>([]);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!isOpen) return;
        setDrafts(initialDrafts.map((draft) => {
            const isDuplicate = detectDuplicate(draft, transactions);
            const categoryId = draft.categoryId ?? categoryForDescription(transactions, draft.type, draft.description) ?? null;
            return { ...draft, categoryId, isDuplicate, included: !isDuplicate };
        }));
        // Only re-run when a fresh batch opens — recomputing on every
        // transactions change would fight the user's own edits mid-review.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, initialDrafts]);

    const updateDraft = (key: string, patch: Partial<DraftTransaction>) => {
        setDrafts((prev) => prev.map((d) => (d.key === key ? { ...d, ...patch } : d)));
    };

    const removeDraft = (key: string) => {
        setDrafts((prev) => prev.filter((d) => d.key !== key));
    };

    const includedDrafts = drafts.filter((d) => d.included);
    const readyCount = includedDrafts.filter((d) => d.amount > 0 && d.categoryId && d.description.trim()).length;
    const canConfirm = includedDrafts.length > 0 && readyCount === includedDrafts.length;

    const handleConfirm = async () => {
        if (!canConfirm || saving) return;
        setSaving(true);
        let saved = 0;
        for (const draft of includedDrafts) {
            const transaction: Transaction = {
                id: crypto.randomUUID(),
                type: draft.type,
                amount: draft.amount,
                categoryId: draft.categoryId as string,
                description: draft.description.trim(),
                date: draft.date,
                budgetId: draft.budgetId || undefined,
            };
            if (!(await addTransaction(transaction, { quiet: true }))) break;
            saved++;
        }
        setSaving(false);
        if (saved === includedDrafts.length) {
            addToast(`Added ${saved} transaction${saved === 1 ? '' : 's'}`);
            onClose();
            return;
        }
        // Drop the drafts that did save so retrying cannot duplicate them.
        const savedKeys = new Set(includedDrafts.slice(0, saved).map((d) => d.key));
        setDrafts((prev) => prev.filter((d) => !savedKeys.has(d.key)));
    };

    return (
        <Sheet
            isOpen={isOpen}
            onClose={onClose}
            title={drafts.length ? `Review ${drafts.length} transaction${drafts.length === 1 ? '' : 's'}` : 'Review'}
            footer={
                <div className="flex gap-3">
                    <Button
                        type="button"
                        variant="primary"
                        onClick={handleConfirm}
                        loading={saving}
                        disabled={!canConfirm}
                        className="flex-1"
                    >
                        Add {includedDrafts.length || ''} transaction{includedDrafts.length === 1 ? '' : 's'}
                    </Button>
                </div>
            }
        >
            <div className="px-5 py-4 space-y-3">
                {drafts.length === 0 ? (
                    <EmptyState
                        icon={<ClipboardPaste className="w-5 h-5" />}
                        title="Nothing to review"
                        description="No transactions were found in that text."
                    />
                ) : (
                    drafts.map((draft) => {
                        const filteredCategories = categories.filter((c) => c.type === draft.type || c.type === 'both');
                        const activeBudgets = draft.type === 'expense' && draft.date ? activeBudgetsForDate(budgets, draft.date, startDay) : [];
                        const autoResolvedBudgetId = draft.type === 'expense' && draft.categoryId && draft.date
                            ? resolveTransactionBudget(
                                { id: '', type: 'expense', amount: 0, categoryId: draft.categoryId, description: '', date: draft.date },
                                activeBudgets,
                                startDay,
                            )
                            : undefined;
                        const effectiveBudgetId = draft.budgetId || autoResolvedBudgetId;
                        const effectiveBudget = budgets.find((b) => b.id === effectiveBudgetId);
                        return (
                            <div
                                key={draft.key}
                                className={`rounded-lg border p-3 space-y-3 transition-opacity ${draft.included ? 'border-line bg-canvas/40' : 'border-line/50 bg-canvas/20 opacity-60'}`}
                            >
                                <div className="flex items-start gap-3">
                                    <input
                                        type="checkbox"
                                        checked={draft.included}
                                        onChange={(e) => updateDraft(draft.key, { included: e.target.checked })}
                                        className="mt-1 h-4 w-4 shrink-0 rounded-sm border-line accent-[var(--color-accent)]"
                                        aria-label={draft.included ? 'Exclude this transaction' : 'Include this transaction'}
                                    />
                                    <div className="flex-1 min-w-0 space-y-1.5">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            {draft.source === 'ai' && (
                                                <Chip size="sm">AI</Chip>
                                            )}
                                            {draft.confidence === 'low' && (
                                                <Chip tone="warn" size="sm">Check this one</Chip>
                                            )}
                                            {draft.isDuplicate && (
                                                <Chip tone="danger" size="sm"><AlertTriangle className="w-3 h-3" />Possible duplicate</Chip>
                                            )}
                                        </div>
                                        {draft.sourceLine && (
                                            <p className="font-mono text-unit text-ink-dim break-words border-l-2 border-line pl-2">
                                                {draft.sourceLine}
                                            </p>
                                        )}
                                    </div>
                                    <Button
                                        iconOnly
                                        variant="ghost"
                                        size="sm"
                                        aria-label="Remove this draft"
                                        onClick={() => removeDraft(draft.key)}
                                    >
                                        <Trash2 className="w-3.5 h-3.5" />
                                    </Button>
                                </div>

                                <Segmented
                                    aria-label="Transaction type"
                                    size="sm"
                                    value={draft.type}
                                    onChange={(type) => updateDraft(draft.key, { type, categoryId: null, budgetId: undefined })}
                                    options={[
                                        { value: 'expense', label: 'Expense' },
                                        { value: 'income', label: 'Income' },
                                    ]}
                                    fill
                                />

                                <div className="grid grid-cols-2 gap-2.5">
                                    <Field label="Amount" htmlFor={`amount-${draft.key}`} required>
                                        <Input
                                            id={`amount-${draft.key}`}
                                            type="number"
                                            inputMode="decimal"
                                            min="0"
                                            step="0.01"
                                            value={draft.amount || ''}
                                            onChange={(e) => updateDraft(draft.key, { amount: parseFloat(e.target.value) || 0 })}
                                        />
                                    </Field>
                                    <Field label="Date" htmlFor={`date-${draft.key}`} required>
                                        <DateField
                                            id={`date-${draft.key}`}
                                            value={draft.date}
                                            onChange={(e) => updateDraft(draft.key, { date: e.target.value, budgetId: undefined })}
                                        />
                                    </Field>
                                </div>

                                <Field label="Description" htmlFor={`desc-${draft.key}`} required>
                                    <Input
                                        id={`desc-${draft.key}`}
                                        type="text"
                                        value={draft.description}
                                        onChange={(e) => updateDraft(draft.key, { description: e.target.value })}
                                    />
                                </Field>

                                <Field label="Category" htmlFor={`cat-${draft.key}`} required>
                                    <Select
                                        id={`cat-${draft.key}`}
                                        value={draft.categoryId ?? ''}
                                        onChange={(e) => updateDraft(draft.key, { categoryId: e.target.value || null, budgetId: undefined })}
                                    >
                                        <option value="">Select category…</option>
                                        {filteredCategories.map((cat) => (
                                            <option key={cat.id} value={cat.id}>{cat.name}</option>
                                        ))}
                                    </Select>
                                </Field>

                                {draft.type === 'expense' && activeBudgets.length > 0 && (
                                    <Field
                                        label="Budget"
                                        htmlFor={`budget-${draft.key}`}
                                        hint={effectiveBudget ? `${draft.budgetId ? 'Assigned to' : 'Auto-captured by'} ${effectiveBudget.name}` : undefined}
                                    >
                                        <Select
                                            id={`budget-${draft.key}`}
                                            value={draft.budgetId ?? ''}
                                            onChange={(e) => updateDraft(draft.key, { budgetId: e.target.value || undefined })}
                                        >
                                            <option value="">Budget (auto-detect)</option>
                                            {activeBudgets.map((b) => (
                                                <option key={b.id} value={b.id}>{b.name}</option>
                                            ))}
                                        </Select>
                                    </Field>
                                )}
                            </div>
                        );
                    })
                )}
            </div>
        </Sheet>
    );
}
