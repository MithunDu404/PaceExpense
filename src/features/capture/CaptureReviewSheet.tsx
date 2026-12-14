import { useEffect, useState } from 'react';
import { AlertTriangle, ChevronDown, ClipboardPaste, Trash2 } from 'lucide-react';
import { format, parseISO, differenceInCalendarDays, isWithinInterval } from 'date-fns';
import { useApp } from '@/shared/context/AppContext';
import { useAuth } from '@/shared/context/AuthContext';
import { deleteTransaction } from '@/shared/data/db';
import type { Budget, Transaction } from '@/shared/types';
import type { DraftTransaction } from '@/shared/types/capture';
import { normalizeWords } from '@/features/capture/captureParse';
import { categoryForDescription } from '@/shared/lib/categoryGuess';
import { budgetInterval, resolveTransactionBudget } from '@/shared/lib/budgets';
import { roundMoney, toMinor } from '@/shared/lib/money';
import { cn } from '@/shared/lib/cn';
import { Money } from '@/shared/ui/Money';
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

/** Drafts that look already logged: same direction and amount within a day,
 * sharing a word of the description. A statement's wording never matches what
 * was typed by hand, so there the amount and day are enough. Each logged entry
 * accounts for one draft only, so two equal fares with one logged flag one. */
function alreadyLogged(drafts: DraftTransaction[], transactions: Transaction[]): Set<string> {
    const taken = new Set<string>();
    const found = new Set<string>();
    for (const draft of drafts) {
        const day = parseISO(draft.date);
        const words = new Set(normalizeWords(draft.description));
        const match = transactions.find((t) => {
            if (taken.has(t.id) || t.type !== draft.type || toMinor(t.amount) !== toMinor(draft.amount)) return false;
            if (Math.abs(differenceInCalendarDays(parseISO(t.date), day)) > 1) return false;
            const own = normalizeWords(t.description);
            return !!draft.statement || words.size === 0 || own.length === 0 || own.some((w) => words.has(w));
        });
        if (!match) continue;
        taken.add(match.id);
        found.add(draft.key);
    }
    return found;
}

/** Budgets whose active window (monthly or custom range) covers the given
 * date — mirrors TransactionModal's activeBudgets logic so Quick Capture
 * offers the same auto-detect/override choice as manual entry. */
function activeBudgetsForDate(budgets: Budget[], date: string, startDay: number): Budget[] {
    const day = parseISO(date);
    return budgets.filter((b) => isWithinInterval(day, budgetInterval(b, startDay)));
}

/** Up to this many drafts show as full forms; more start as one-line rows. */
const OPEN_FORMS = 3;

const isReady = (d: DraftTransaction) => roundMoney(d.amount) > 0 && !!d.categoryId && !!d.description.trim() && !!d.date;

export function CaptureReviewSheet({ isOpen, onClose, initialDrafts }: CaptureReviewSheetProps) {
    const { categories, budgets, transactions, addTransaction, addToast, refreshData, settings } = useApp();
    const { user } = useAuth();
    const startDay = settings.cycleStartDay;
    const [drafts, setDrafts] = useState<DraftTransaction[]>([]);
    const [saving, setSaving] = useState(false);
    const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());

    useEffect(() => {
        if (!isOpen) return;
        const logged = alreadyLogged(initialDrafts, transactions);
        setOpened(new Set(initialDrafts.length <= OPEN_FORMS ? initialDrafts.map((d) => d.key) : []));
        setDrafts(initialDrafts.map((draft) => {
            const isDuplicate = logged.has(draft.key);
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
    const readyDrafts = includedDrafts.filter(isReady);
    const unfinished = includedDrafts.length - readyDrafts.length;

    const toggle = (key: string) => setOpened((prev) => {
        const next = new Set(prev);
        if (!next.delete(key)) next.add(key);
        return next;
    });

    const undo = async (ids: string[]) => {
        if (!user) return;
        try {
            for (const id of ids) await deleteTransaction(user.id, id);
            addToast(`Removed ${ids.length} transaction${ids.length === 1 ? '' : 's'}`, 'info');
        } catch (err) {
            addToast(`Couldn't undo everything: ${err instanceof Error ? err.message : String(err)}`, 'error');
        } finally {
            await refreshData();
        }
    };

    const handleConfirm = async () => {
        if (readyDrafts.length === 0 || saving) return;
        setSaving(true);
        const savedIds = new Map<string, string>();
        for (const draft of readyDrafts) {
            const transaction: Transaction = {
                id: crypto.randomUUID(),
                type: draft.type,
                amount: roundMoney(draft.amount),
                categoryId: draft.categoryId as string,
                description: draft.description.trim(),
                date: draft.date,
                budgetId: draft.budgetId || undefined,
            };
            if (!(await addTransaction(transaction, { quiet: true }))) break;
            savedIds.set(draft.key, transaction.id);
        }
        setSaving(false);
        const saved = savedIds.size;
        if (saved > 0) {
            addToast(`Added ${saved} transaction${saved === 1 ? '' : 's'}`, 'success', { label: 'Undo', run: () => void undo([...savedIds.values()]) });
        }
        if (saved === includedDrafts.length) {
            onClose();
            return;
        }
        // Drop the drafts that did save so saving again cannot duplicate them,
        // and open what still needs something.
        const left = drafts.filter((d) => !savedIds.has(d.key));
        setDrafts(left);
        setOpened(new Set(left.filter((d) => d.included && !isReady(d)).slice(0, OPEN_FORMS).map((d) => d.key)));
    };

    return (
        <Sheet
            isOpen={isOpen}
            onClose={onClose}
            title={drafts.length ? `Review ${drafts.length} transaction${drafts.length === 1 ? '' : 's'}` : 'Review'}
            footer={
                <div className="space-y-2">
                    {unfinished > 0 && (
                        <p className="text-label text-ink-dim" role="status">
                            {unfinished === 1 ? '1 entry still needs' : `${unfinished} entries still need`} a category, amount, date or name{readyDrafts.length > 0 ? '; the rest can be added first' : ''}.
                        </p>
                    )}
                    <Button
                        type="button"
                        variant="primary"
                        onClick={handleConfirm}
                        loading={saving}
                        disabled={readyDrafts.length === 0}
                        className="w-full"
                    >
                        Add {readyDrafts.length || ''} transaction{readyDrafts.length === 1 ? '' : 's'}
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
                        if (!opened.has(draft.key)) {
                            const category = categories.find((c) => c.id === draft.categoryId);
                            return (
                                <div key={draft.key} className={cn('flex items-center gap-3 rounded-lg border border-line px-3 py-2', !draft.included && 'opacity-60')}>
                                    <input
                                        type="checkbox"
                                        checked={draft.included}
                                        onChange={(e) => updateDraft(draft.key, { included: e.target.checked })}
                                        className="h-4 w-4 shrink-0 accent-[var(--color-ink)]"
                                        aria-label={`Include ${draft.description}`}
                                    />
                                    <button type="button" aria-expanded={false} aria-label={`Edit ${draft.description}`} onClick={() => toggle(draft.key)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-body text-ink">{draft.description || 'No name yet'}</span>
                                            <span className="block truncate text-label text-ink-faint">
                                                {draft.date && `${format(parseISO(draft.date), 'd MMM')} · `}
                                                {category ? category.name : <span className="text-warn-ink">Needs a category</span>}
                                                {draft.isDuplicate && <span className="text-danger-ink"> · Possible duplicate</span>}
                                            </span>
                                        </span>
                                        <Money amount={draft.amount} signed={draft.type === 'income'} tone={draft.type} className="text-body" />
                                        <ChevronDown className="h-4 w-4 shrink-0 text-ink-faint" strokeWidth={1.5} aria-hidden="true" />
                                    </button>
                                </div>
                            );
                        }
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
                                        className="mt-1 h-4 w-4 shrink-0 accent-[var(--color-ink)]"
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
