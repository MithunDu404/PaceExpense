import { useDeferredValue, useEffect, useEffectEvent, useMemo, useState } from 'react';
import { Camera, ChevronDown, ClipboardPaste, Delete, Mic } from 'lucide-react';
import { format } from 'date-fns';
import type { Transaction } from '@/shared/types';
import { useApp } from '@/shared/context/AppContext';
import { useFormatCurrency } from '@/shared/hooks/useData';
import { localeForCurrency } from '@/shared/lib/currency';
import { roundMoney, subtractMoney, sumMoney } from '@/shared/lib/money';
import { resolveTransactionBudget } from '@/shared/lib/budgets';
import { niceAmount } from '@/shared/lib/patterns';
import { cn } from '@/shared/lib/cn';
import { tap } from '@/shared/lib/haptics';
import { Sheet } from '@/shared/ui/Sheet';
import { useAiReady } from '@/shared/ai/aiConfig';
import type { CaptureStart } from '@/features/capture/QuickCapture';
import { pickFile, PHOTO_TYPES } from '@/shared/lib/pickFile';
import { Button } from '@/shared/ui/Button';
import { Segmented } from '@/shared/ui/Segmented';
import { Input } from '@/shared/ui/Input';
import { DayButton } from '@/shared/ui/DateField';
import { CategoryGlyph } from '@/shared/ui/CategoryIcon';
import { categoryForDescription } from '@/shared/lib/categoryGuess';
import { checkEntry, matchDescriptions, pressKey, repeats, topCategories, usualAmounts, type Repeat } from '@/features/capture/captureMemory';

interface AddSheetProps {
    isOpen: boolean;
    onClose: () => void;
    /** Hands off to Tell Pace: voice, typed or pasted text, or a photo. */
    onCapture: (start: CaptureStart) => void;
}

type Kind = Transaction['type'];

const LONG_WORD = /\S{10}/;

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'] as const;

const today = () => format(new Date(), 'yyyy-MM-dd');

const toolClass = 'shrink-0 h-9 px-3 rounded-md border border-line text-label text-ink-dim whitespace-nowrap inline-flex items-center gap-1.5 hover:text-ink hover:bg-surface transition-colors';
const shortcutClass = 'shrink-0 h-9 px-3 rounded-md border border-line text-label text-ink whitespace-nowrap hover:bg-surface transition-colors';

/** Amount-first capture: type the amount, tap a category, save. It learns from
 * the user's history: repeats fill all three in one tap, a typed note offers
 * past entries like it, a picked category offers its usual amounts, a known
 * description picks its category, and a hint beside the amount says what the
 * entry does to its budget or flags a likely duplicate or slipped zero. */
export function AddSheet({ isOpen, onClose, onCapture }: AddSheetProps) {
    const ai = useAiReady();
    const { categories, transactions: latest, budgets, settings, addTransaction } = useApp();
    // What it learns from the history is worked out after a change is on screen, ready for the next opening.
    const transactions = useDeferredValue(latest);
    const fmt = useFormatCurrency();
    const typedMoney = useFormatCurrency({ always: true });

    const [kind, setKind] = useState<Kind>('expense');
    const [amount, setAmount] = useState('');
    const [categoryId, setCategoryId] = useState('');
    const [picked, setPicked] = useState(false);
    const [description, setDescription] = useState('');
    const [date, setDate] = useState(today);
    const [saving, setSaving] = useState(false);
    // One id per opening, so saving again after a lost reply can't add it twice.
    const [entryId, setEntryId] = useState('');

    const [wasOpen, setWasOpen] = useState(isOpen);
    if (isOpen !== wasOpen) {
        setWasOpen(isOpen);
        if (isOpen) {
            setKind('expense');
            setAmount('');
            setCategoryId('');
            setPicked(false);
            setDescription('');
            setDate(today());
            setEntryId(crypto.randomUUID());
        }
    }

    const options = categories.filter(c => c.type === kind || c.type === 'both');
    // Six cells: every category when they fit, otherwise the five most used and a picker.
    const more = options.length > 6;
    const chips = useMemo(() => topCategories(categories, transactions, kind, more ? 5 : 6), [categories, transactions, kind, more]);
    const shortcuts = useMemo(() => repeats(transactions, kind), [transactions, kind]);
    const pickedElsewhere = !!categoryId && !chips.some(c => c.id === categoryId);
    const category = categories.find(c => c.id === categoryId);

    const value = Number(amount || '0');
    const canSave = value > 0 && !!category && !saving;

    const matches = useMemo(() => matchDescriptions(transactions, kind, description), [transactions, kind, description]);
    const usual = useMemo(() => (categoryId ? usualAmounts(transactions, kind, categoryId) : []), [transactions, kind, categoryId]);
    const showMatches = matches.length > 0;
    const showUsual = !showMatches && !!category && !amount && usual.length > 0;

    const hint = useMemo((): { text: string; tone: 'warn' | 'over' | 'dim' } | null => {
        if (!(value > 0) || !category) return null;
        const entry = { type: kind, amount: roundMoney(value), categoryId: category.id, description: description.trim() || category.name, date };
        const check = checkEntry(transactions, entry);
        if (check?.kind === 'duplicate') return { text: `Already logged ${date === today() ? 'today' : 'that day'}: ${check.description.trim()}`, tone: 'warn' };
        if (check?.kind === 'unusual') return { text: `Usually ${fmt(niceAmount(check.low))}–${fmt(niceAmount(check.high))} here. Check the amount?`, tone: 'warn' };
        if (kind !== 'expense' || budgets.length === 0) return null;
        const startDay = settings.cycleStartDay;
        const budgetId = resolveTransactionBudget({ id: '', ...entry }, budgets, startDay);
        const budget = budgets.find(b => b.id === budgetId);
        if (!budget) return { text: 'Outside your budgets', tone: 'dim' };
        const spent = sumMoney(transactions.filter(t => t.type === 'expense' && resolveTransactionBudget(t, budgets, startDay) === budget.id).map(t => t.amount));
        const left = subtractMoney(subtractMoney(budget.amount, spent), entry.amount);
        return left >= 0
            ? { text: `${fmt(left)} left in ${budget.name} after this`, tone: 'dim' }
            : { text: `Takes ${budget.name} ${fmt(-left)} over`, tone: 'over' };
    }, [value, category, kind, description, date, transactions, budgets, settings.cycleStartDay, fmt]);

    const [whole, frac] = amount.split('.');
    const shownWhole = Number(whole || '0').toLocaleString(localeForCurrency(settings.currency));
    const figures = shownWhole.length + (frac === undefined ? 0 : frac.length + 1);

    const switchKind = (next: Kind) => {
        setKind(next);
        if (category?.type === 'both') return;
        setCategoryId('');
        setPicked(false);
    };

    const pickCategory = (id: string) => {
        setCategoryId(id);
        setPicked(!!id);
    };

    const describe = (text: string) => {
        setDescription(text);
        if (picked) return;
        const guess = categoryForDescription(transactions, kind, text);
        if (guess || !text.trim()) setCategoryId(guess ?? '');
    };

    const applyRepeat = (r: Repeat) => {
        setAmount(String(r.amount));
        setDescription(r.description);
        setCategoryId(r.categoryId);
        setPicked(true);
    };

    // A typed amount wins over the remembered one.
    const applyMatch = (r: Repeat) => {
        if (!amount) setAmount(String(r.amount));
        setDescription(r.description);
        setCategoryId(r.categoryId);
        setPicked(true);
    };

    const save = async () => {
        if (!canSave || !category) return;
        setSaving(true);
        const ok = await addTransaction({
            id: entryId,
            type: kind,
            amount: roundMoney(value),
            categoryId: category.id,
            description: description.trim() || category.name,
            date,
        });
        setSaving(false);
        if (!ok) return;
        tap(12);
        onClose();
    };

    // Typing on a physical keyboard goes to the amount wherever focus sits in
    // the sheet, except inside the description, date and category fields.
    const onKeyDown = useEffectEvent((e: globalThis.KeyboardEvent) => {
        const target = e.target as HTMLElement;
        if (e.metaKey || e.ctrlKey || e.altKey || target.closest('input, select, textarea')) return;
        if (e.key === 'Enter' && canSave && !target.closest('button')) {
            e.preventDefault();
            void save();
            return;
        }
        const k = e.key === 'Backspace' ? 'back' : e.key;
        if (k === 'back' || k === '.' || /^\d$/.test(k)) {
            e.preventDefault();
            setAmount(a => pressKey(a, k));
        }
    });

    useEffect(() => {
        if (!isOpen) return;
        const listener = (e: globalThis.KeyboardEvent) => onKeyDown(e);
        document.addEventListener('keydown', listener);
        return () => document.removeEventListener('keydown', listener);
    }, [isOpen]);

    return (
        <Sheet
            isOpen={isOpen}
            onClose={onClose}
            title={kind === 'expense' ? 'Add expense' : 'Add income'}
            heading={
                <Segmented
                    aria-label="Type"
                    variant="tabs"
                    value={kind}
                    onChange={switchKind}
                    options={[{ value: 'expense', label: 'Expense' }, { value: 'income', label: 'Income' }]}
                />
            }
            footer={
                <Button variant="key" className="w-full h-12 text-body" disabled={!canSave} loading={saving} onClick={() => void save()}>
                    {value > 0 ? `Save ${typedMoney(roundMoney(value))}` : 'Save'}
                    {category && value > 0 ? ` to ${category.name}` : ''}
                </Button>
            }
        >
            <div className="px-5 pt-2 pb-4 space-y-3 short:space-y-2">
                <div className="flex items-end justify-between gap-3 pt-1">
                    <output
                        aria-live="polite"
                        aria-label="Amount"
                        className={cn(
                            'shrink-0 leading-none font-medium tracking-[-0.04em] num',
                            figures <= 7 ? 'text-[clamp(2.25rem,11vw,3.25rem)]' : figures <= 10 ? 'text-[clamp(1.75rem,8.5vw,2.5rem)]' : 'text-[clamp(1.375rem,6.2vw,2rem)]',
                            !amount ? 'text-ink-faint' : kind === 'income' ? 'text-income-ink' : 'text-ink',
                        )}
                    >
                        {kind === 'income' && amount && '+'}
                        <span className="fig-sym">{settings.currencySymbol}</span>
                        {shownWhole}
                        {frac !== undefined && <span className="opacity-60">.{frac}</span>}
                    </output>
                    <p
                        aria-live="polite"
                        className={cn(
                            'min-w-0 text-right text-micro leading-snug line-clamp-3',
                            hint?.tone === 'warn' ? 'text-warn-ink font-medium' : hint?.tone === 'over' ? 'text-accent-ink font-medium' : 'text-ink-faint',
                        )}
                    >
                        {hint?.text}
                    </p>
                </div>

                <div className="flex gap-2 overflow-x-auto -mx-5 px-5 pb-0.5 [scrollbar-width:none]">
                    {showMatches ? (
                        <div className="flex gap-2" role="group" aria-label="Past entries like this">
                            {matches.map(r => (
                                <button key={`${r.description}|${r.categoryId}`} type="button" onClick={() => applyMatch(r)} className={shortcutClass}>
                                    {r.description} · <span className="num">{fmt(r.amount)}</span>
                                </button>
                            ))}
                        </div>
                    ) : showUsual ? (
                        <div className="flex items-center gap-2" role="group" aria-label={`Usual amounts for ${category.name}`}>
                            <span className="unit-label text-ink-faint shrink-0">Usual</span>
                            {usual.map(a => (
                                <button key={a} type="button" onClick={() => setAmount(String(a))} className={cn(shortcutClass, 'num')}>
                                    {fmt(a)}
                                </button>
                            ))}
                        </div>
                    ) : (
                        <>
                            {ai.voice && (
                                <button type="button" onClick={() => onCapture({ mode: 'voice' })} className={toolClass}>
                                    <Mic className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                                    Speak
                                </button>
                            )}
                            {ai.own && (
                                <button type="button" onClick={() => pickFile(PHOTO_TYPES, file => onCapture({ mode: 'photo', file }))} className={toolClass}>
                                    <Camera className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                                    Photo
                                </button>
                            )}
                            <button type="button" onClick={() => onCapture({ mode: 'text' })} className={toolClass}>
                                <ClipboardPaste className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                                Paste SMS
                            </button>
                            {shortcuts.length > 0 && (
                                <div className="flex gap-2" role="group" aria-label="Log again">
                                    {shortcuts.map(r => (
                                        <button key={`${r.description}|${r.categoryId}`} type="button" onClick={() => applyRepeat(r)} className={shortcutClass}>
                                            {r.description} · <span className="num">{fmt(r.amount)}</span>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </>
                    )}
                </div>

                <div className="grid grid-cols-3 gap-2 short:gap-1.5" role="group" aria-label="Categories">
                        {chips.map(c => (
                            <button
                                key={c.id}
                                type="button"
                                aria-pressed={c.id === categoryId}
                                onClick={() => pickCategory(c.id === categoryId ? '' : c.id)}
                                className={cn(
                                    'flex items-center gap-1.5 max-sm:gap-1 h-11 short:h-10 tiny:h-9 pl-2.5 max-sm:pl-2 pr-1 rounded-md border text-left leading-tight transition-colors min-w-0 overflow-hidden',
                                    LONG_WORD.test(c.name) ? 'text-label max-sm:text-micro max-sm:tracking-tight' : 'text-label max-[359px]:text-micro',
                                    c.id === categoryId ? 'border-ink ring-1 ring-inset ring-ink text-ink font-medium' : 'border-line text-ink-dim hover:text-ink hover:bg-surface',
                                )}
                            >
                                <CategoryGlyph icon={c.icon} name={c.name} color={c.color} className="w-[15px] h-[15px] shrink-0" />
                                <span className="min-w-0 line-clamp-2 hyphens-auto break-words">{c.name}</span>
                            </button>
                        ))}
                        {more && (
                            <div className="relative min-w-0">
                                {/* 16px text: iOS zooms the page into any smaller focused control. */}
                                <select
                                    aria-label="Other category"
                                    value={pickedElsewhere ? categoryId : ''}
                                    onChange={e => pickCategory(e.target.value)}
                                    className={cn(
                                        'w-full h-11 short:h-10 tiny:h-9 pl-3 pr-7 rounded-md border bg-transparent text-base lg:text-label appearance-none truncate transition-colors',
                                        pickedElsewhere ? 'border-ink ring-1 ring-inset ring-ink text-ink font-medium' : 'border-line text-ink-dim',
                                    )}
                                >
                                    <option value="">More…</option>
                                    {options.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                                </select>
                                <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-faint" />
                            </div>
                        )}
                </div>

                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                    <Input
                        aria-label="Description"
                        value={description}
                        onChange={e => describe(e.target.value)}
                        onKeyDown={e => {
                            if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                            e.preventDefault();
                            void save();
                        }}
                        enterKeyHint="done"
                        placeholder="Note"
                    />
                    <DayButton value={date} onChange={day => setDate(day || today())} />
                </div>

                <div className="grid grid-cols-3 gap-2 short:gap-1.5" role="group" aria-label="Keypad">
                    {KEYS.map(k => (
                        <button
                            key={k}
                            type="button"
                            onClick={() => {
                                tap();
                                setAmount(a => pressKey(a, k));
                            }}
                            aria-label={k === 'back' ? 'Delete last digit' : k === '.' ? 'Decimal point' : k}
                            className="h-11 short:h-10 tiny:h-9 rounded-md bg-ink/[0.06] text-title num text-ink flex items-center justify-center hover:bg-ink/10 active:bg-ink/[0.16] transition-colors duration-75 select-none [-webkit-tap-highlight-color:transparent]"
                        >
                            {k === 'back' ? <Delete className="w-5 h-5" strokeWidth={1.5} /> : k}
                        </button>
                    ))}
                </div>
            </div>
        </Sheet>
    );
}
