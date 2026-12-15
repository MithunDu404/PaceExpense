import { lazy, memo, Suspense, useCallback, useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import {
    Plus, Search, SlidersHorizontal, Pencil, Trash2,
    ChevronsLeft, ChevronLeft, ChevronRight, ChevronsRight, X, Receipt, ListChecks, StickyNote, Tag,
} from 'lucide-react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { format, isToday, isYesterday, parseISO } from 'date-fns';
import { useApp } from '@/shared/context/AppContext';
import { periodBounds, periodLabel, periodOf, shiftPeriod } from '@/shared/lib/cycle';
import type { Transaction, Category } from '@/shared/types';
import { TransactionModal } from '@/features/transactions/TransactionModal';
import { useFilteredTransactions } from '@/shared/hooks/useData';
import { useSwipeAction } from '@/shared/hooks/useSwipeAction';
import { CategoryMark } from '@/shared/ui/CategoryMark';
import { CategoryGlyph } from '@/shared/ui/CategoryIcon';
import { useCategoryCodes } from '@/shared/hooks/useCategoryCodes';
import { Button } from '@/shared/ui/Button';
import { Input, Select } from '@/shared/ui/Input';
import { Segmented } from '@/shared/ui/Segmented';
import { Money } from '@/shared/ui/Money';
import { EmptyState } from '@/shared/ui/EmptyState';
import { oldestFirst } from '@/shared/lib/days';
import { sumMoney } from '@/shared/lib/money';
import { cn } from '@/shared/lib/cn';

const TidySheet = lazy(() => import('@/features/transactions/TidySheet').then(m => ({ default: m.TidySheet })));

type TypeFilter = 'all' | 'expense' | 'income';
type Period = 'any' | 'this' | 'last' | 'quarter' | 'custom';

interface Filters {
    search: string;
    type: TypeFilter;
    categoryId: string;
    dateFrom: string;
    dateTo: string;
}

const EMPTY: Filters = { search: '', type: 'all', categoryId: 'all', dateFrom: '', dateTo: '' };

// Months here are budgeting months: they follow settings.cycleStartDay.
function monthRange(month: string, startDay: number): Pick<Filters, 'dateFrom' | 'dateTo'> {
    const { from, to } = periodBounds(month, startDay);
    return { dateFrom: from, dateTo: to };
}

function presetRange(period: Exclude<Period, 'custom'>, startDay: number): Pick<Filters, 'dateFrom' | 'dateTo'> {
    const current = periodOf(new Date(), startDay);
    if (period === 'this') return monthRange(current, startDay);
    if (period === 'last') return monthRange(shiftPeriod(current, -1), startDay);
    if (period === 'quarter') return { dateFrom: periodBounds(shiftPeriod(current, -2), startDay).from, dateTo: periodBounds(current, startDay).to };
    return { dateFrom: '', dateTo: '' };
}

function periodOfFilters(f: Filters, startDay: number): Period {
    if (!f.dateFrom && !f.dateTo) return 'any';
    for (const p of ['this', 'last', 'quarter'] as const) {
        const r = presetRange(p, startDay);
        if (r.dateFrom === f.dateFrom && r.dateTo === f.dateTo) return p;
    }
    return 'custom';
}

function rangeLabel(f: Filters, startDay: number) {
    const from = f.dateFrom ? parseISO(f.dateFrom) : null;
    const to = f.dateTo ? parseISO(f.dateTo) : null;
    if (from && to) {
        const key = periodOf(from, startDay);
        const whole = periodBounds(key, startDay);
        if (whole.from === f.dateFrom && whole.to === f.dateTo) return periodLabel(key, startDay);
    }
    if (from && to) return `${format(from, 'd MMM')} – ${format(to, 'd MMM yyyy')}`;
    if (from) return `From ${format(from, 'd MMM yyyy')}`;
    return `Until ${format(to ?? new Date(), 'd MMM yyyy')}`;
}

function dayHeading(day: string) {
    const d = parseISO(day);
    if (isToday(d)) return 'Today';
    if (isYesterday(d)) return 'Yesterday';
    return format(d, d.getFullYear() === new Date().getFullYear() ? 'EEE d MMM' : 'EEE d MMM yyyy');
}

function formatTxnDate(value: string) {
    if (!value) return 'Unknown date';
    try {
        return format(parseISO(value), 'd MMM yyyy');
    } catch {
        return value;
    }
}

// Shared column widths, so day headers line their totals up under the amounts.
const COL = {
    category: 'w-44',
    amount: 'lg:w-32',
    actions: 'w-20',
};

type SortKey = 'newest' | 'oldest' | 'largest' | 'smallest';
const SORTS: Record<SortKey, { label: string; compare?: (a: Transaction, b: Transaction) => number }> = {
    newest: { label: 'Newest first' },
    oldest: { label: 'Oldest first', compare: oldestFirst },
    largest: { label: 'Largest first', compare: (a, b) => b.amount - a.amount },
    smallest: { label: 'Smallest first', compare: (a, b) => a.amount - b.amount },
};

function RemovableChip({ children, onRemove, label }: { children: ReactNode; onRemove: () => void; label: string }) {
    return (
        <button
            type="button"
            onClick={onRemove}
            aria-label={label}
            className="group inline-flex items-center h-9 pl-3 pr-2 gap-1.5 rounded-md border border-line bg-surface text-label text-ink hover:bg-raised active:bg-raised transition-colors"
        >
            {children}
            <X className="w-3.5 h-3.5 text-ink-faint group-hover:text-ink" aria-hidden="true" />
        </button>
    );
}

interface TransactionRowProps {
    transaction: Transaction;
    category?: Category;
    onEdit: (t: Transaction) => void;
    onDelete: (id: string) => unknown;
    code: string;
    isNew: boolean;
    showDate: boolean;
}

/** One transaction row: a tap (or Enter) opens its editor, which can also
 * delete it. A finger swipes it left to delete (with Undo); pointer devices
 * get edit/delete buttons on hover. Notes and tags show as marks, read in the editor. */
const TransactionRow = memo(function TransactionRow({ transaction: t, category: cat, onEdit, onDelete, code, isNew, showDate }: TransactionRowProps) {
    const isIncome = t.type === 'income';
    const swipe = useSwipeAction(() => onDelete(t.id));
    const extras = [t.notes && 'a note', t.tags?.length && (t.tags.length === 1 ? 'a tag' : `${t.tags.length} tags`)].filter(Boolean).join(' and ');

    return (
        <div className="relative overflow-hidden border-b border-line">
        <div aria-hidden="true" className="absolute inset-0 flex items-center justify-end gap-2 pr-5 bg-danger text-canvas text-label font-medium opacity-0">
            <Trash2 className="w-4 h-4" strokeWidth={1.5} /> Delete
        </div>
        <div
            {...swipe}
            role="row"
            onClick={() => onEdit(t)}
            onKeyDown={e => {
                if (e.target !== e.currentTarget) return;
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onEdit(t); }
            }}
            tabIndex={0}
            aria-haspopup="dialog"
            aria-label={`${t.description}, ${isIncome ? 'income' : 'expense'}${extras ? `, with ${extras}` : ''}. Open to edit`}
            className={cn(
                'relative group flex items-center gap-3 lg:gap-4 lg:px-2 py-3 bg-canvas touch-pan-y hover:bg-raised/50 active:bg-raised/50 transition-colors cursor-pointer',
                isNew && 'animate-row-new',
            )}
        >
            <div role="cell" className="shrink-0">
                <CategoryMark code={code} color={cat?.color} icon={cat?.icon} name={cat?.name ?? 'Uncategorised'} size="sm" />
            </div>

            <div role="cell" className="flex-1 min-w-0">
                <p className="text-ink text-body font-medium truncate">{t.description}</p>
                <p className="flex items-center gap-1.5 text-ink-faint text-label min-w-0">
                    <span className="truncate">
                        <span className="lg:hidden">{cat?.name ?? 'Uncategorised'}{showDate && ' · '}</span>
                        {showDate && formatTxnDate(t.date)}
                    </span>
                    {t.notes && <StickyNote className="w-3 h-3 shrink-0" strokeWidth={1.5} aria-hidden="true" />}
                    {!!t.tags?.length && <Tag className="w-3 h-3 shrink-0" strokeWidth={1.5} aria-hidden="true" />}
                </p>
            </div>

            <div role="cell" className={cn('hidden lg:block shrink-0 text-label text-ink-dim truncate', COL.category)}>
                {cat?.name || 'Uncategorised'}
            </div>

            <div role="cell" className={cn('shrink-0 text-right', COL.amount)}>
                <Money amount={isIncome ? t.amount : -t.amount} signed className="text-body font-medium" />
            </div>

            <div role="cell" onClick={e => e.stopPropagation()} className={cn('hidden lg:flex items-center justify-end gap-0.5 shrink-0 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity', COL.actions)}>
                <Button iconOnly variant="ghost" size="sm" aria-label={`Edit ${t.description}`} onClick={() => onEdit(t)}>
                    <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} />
                </Button>
                <Button iconOnly variant="ghost" size="sm" aria-label={`Delete ${t.description}`} onClick={() => onDelete(t.id)}>
                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                </Button>
            </div>
        </div>
        </div>
    );
});

export function TransactionsPage() {
    const { transactions, categories, deleteTransaction, isIncomeLocked, justAddedId, settings } = useApp();
    const startDay = settings.cycleStartDay;
    const codes = useCategoryCodes();
    const search = useSearch({ strict: false });
    const navigate = useNavigate();

    const [showModal, setShowModal] = useState(false);
    const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
    const [sortKey, setSortKey] = useState<SortKey>('newest');

    const fromUrl = (): Filters => ({
        ...EMPTY,
        categoryId: search.category ?? 'all',
        ...(search.month ? monthRange(search.month, startDay) : {}),
    });
    const [filters, setFilters] = useState(fromUrl);
    const [pageSize, setPageSize] = useState(20);
    const [page, setPage] = useState(0);
    const toFirstPage = () => setPage(0);
    const [showFilters, setShowFilters] = useState(false);
    const [tidy, setTidy] = useState<'unused' | 'open' | 'closed'>('unused');
    const [customRange, setCustomRange] = useState(false);
    const period = customRange ? 'custom' : periodOfFilters(filters, startDay);

    // A link followed while this page is already open.
    const urlKey = `${search.category ?? ''}|${search.month ?? ''}`;
    const [seenUrl, setSeenUrl] = useState(urlKey);
    if (urlKey !== seenUrl) {
        setSeenUrl(urlKey);
        if (urlKey !== '|') {
            setFilters(fromUrl());
            setCustomRange(false);
            toFirstPage();
        }
    }

    const patch = (next: Partial<Filters>) => {
        setFilters(f => ({ ...f, ...next }));
        toFirstPage();
        // A filter changed here replaces the one the URL arrived with.
        if (search.category || search.month) void navigate({ to: '/transactions', search: {}, replace: true });
    };
    const clearFilters = () => {
        setCustomRange(false);
        patch(EMPTY);
    };
    const choosePeriod = (p: Period) => {
        setCustomRange(p === 'custom');
        if (p !== 'custom') patch(presetRange(p, startDay));
    };

    // Typing shows at once; the list follows as soon as it is worked out.
    const searchFor = useDeferredValue(filters.search);
    const filtered = useFilteredTransactions({ ...filters, search: searchFor });
    const visibleTransactions = useMemo(
        () => (isIncomeLocked ? filtered.filter(t => t.type === 'expense') : filtered),
        [filtered, isIncomeLocked],
    );
    const hiddenIncomeCount = useMemo(
        () => (isIncomeLocked ? filtered.filter(t => t.type === 'income').length : 0),
        [filtered, isIncomeLocked],
    );
    const spentShown = useMemo(
        () => sumMoney(visibleTransactions.filter(t => t.type === 'expense').map(t => t.amount)),
        [visibleTransactions],
    );
    const incomeShown = useMemo(
        () => sumMoney(visibleTransactions.filter(t => t.type === 'income').map(t => t.amount)),
        [visibleTransactions],
    );
    const dayTotals = useMemo(() => {
        const days = new Map<string, number[]>();
        for (const t of visibleTransactions) {
            if (t.type !== 'expense') continue;
            const day = t.date.slice(0, 10);
            const list = days.get(day);
            if (list) list.push(t.amount);
            else days.set(day, [t.amount]);
        }
        return new Map([...days].map(([day, amounts]) => [day, sumMoney(amounts)]));
    }, [visibleTransactions]);

    const categoryById = useMemo(() => new Map(categories.map(c => [c.id, c])), [categories]);

    const sorted = useMemo(() => {
        const { compare } = SORTS[sortKey];
        return compare ? [...visibleTransactions].sort(compare) : visibleTransactions;
    }, [visibleTransactions, sortKey]);

    // Only a new filter or order goes back to page one, not an edit or a delete.
    const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
    const pageIndex = Math.min(page, pageCount - 1);
    const hasNext = pageIndex < pageCount - 1;
    const rows = useMemo(() => sorted.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize), [sorted, pageIndex, pageSize]);
    const resize = (size: number) => {
        setPage(Math.floor((pageIndex * pageSize) / size));
        setPageSize(size);
    };

    const edit = useCallback((t: Transaction) => {
        setEditingTransaction(t);
        setShowModal(true);
    }, []);
    const remove = useCallback((id: string) => deleteTransaction(id), [deleteTransaction]);

    const activeCount = (filters.type !== 'all' ? 1 : 0) + (filters.categoryId !== 'all' ? 1 : 0) + (filters.dateFrom || filters.dateTo ? 1 : 0);
    const hasFilters = !!filters.search || activeCount > 0;
    const groupByDay = sortKey === 'newest' || sortKey === 'oldest';
    const shownCount = Math.min(visibleTransactions.length, (pageIndex + 1) * pageSize);
    const categoryOptions = categories.filter(c => filters.type === 'all' || c.type === 'both' || c.type === filters.type);

    return (
        <div className="space-y-5 mx-auto max-w-[1120px] lg:px-4">
            <div className="flex items-start gap-3">
                <div className="mr-auto">
                    <h1 className="text-title-lg font-semibold text-ink">Spend</h1>
                    {hasFilters && (
                        <p className="text-ink-faint text-label mt-0.5">
                            {visibleTransactions.length} {visibleTransactions.length === 1 ? 'entry' : 'entries'}
                            {spentShown > 0 && <> · <Money amount={spentShown} /> out</>}
                            {incomeShown > 0 && <> · <Money amount={incomeShown} /> in</>}
                        </p>
                    )}
                </div>
                {transactions.length > 0 && (
                    <Button variant="ghost" onClick={() => setTidy('open')}>
                        <ListChecks className="w-4 h-4" strokeWidth={1.5} /> Tidy up
                    </Button>
                )}
                <div className="hidden lg:block">
                    <Button variant="secondary" onClick={() => { setEditingTransaction(null); setShowModal(true); }}>
                        <Plus className="w-4 h-4" /> Add entry
                    </Button>
                </div>
            </div>

            {isIncomeLocked && (
                <p className="text-ink-dim text-label border-l-2 border-line-strong pl-3">
                    Income entries are hidden. Unlock income to see them.
                </p>
            )}

            <div className="space-y-3">
                <div className="flex gap-2">
                    <div className="relative flex-1">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-faint pointer-events-none" aria-hidden="true" />
                        <Input
                            type="search"
                            aria-label="Search transactions"
                            placeholder="Search"
                            value={filters.search}
                            onChange={e => { setFilters(f => ({ ...f, search: e.target.value })); toFirstPage(); }}
                            className="pl-9"
                        />
                    </div>
                    <Button
                        variant="secondary"
                        onClick={() => setShowFilters(v => !v)}
                        aria-expanded={showFilters}
                        aria-controls="spend-filters"
                        aria-label={activeCount ? `Filters, ${activeCount} on` : 'Filters'}
                        className={cn('px-3', showFilters && 'border-line-strong bg-raised')}
                    >
                        <SlidersHorizontal className="w-4 h-4" strokeWidth={1.75} />
                        <span className="hidden sm:inline">Filter</span>
                        {activeCount > 0 && (
                            <span className="h-5 min-w-5 px-1 rounded-sm bg-accent text-on-accent text-micro font-semibold num inline-flex items-center justify-center" aria-hidden="true">
                                {activeCount}
                            </span>
                        )}
                    </Button>
                </div>

                {showFilters && (
                    <div id="spend-filters" className="grid gap-4 pt-4 pb-1 border-t border-line sm:grid-cols-2 lg:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
                        <div className="space-y-1.5">
                            <p className="unit-label text-ink-faint">Type</p>
                            <Segmented<TypeFilter>
                                aria-label="Filter by type"
                                value={filters.type}
                                onChange={type => patch({ type, categoryId: 'all' })}
                                options={[
                                    { value: 'all', label: 'All' },
                                    { value: 'expense', label: 'Spent' },
                                    ...(isIncomeLocked ? [] : [{ value: 'income' as const, label: 'Income' }]),
                                ]}
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label htmlFor="filter-category" className="block unit-label text-ink-faint">Category</label>
                            <Select id="filter-category" aria-label="Filter by category" value={filters.categoryId} onChange={e => patch({ categoryId: e.target.value })}>
                                <option value="all">All categories</option>
                                {categoryOptions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                            </Select>
                        </div>
                        <div className="space-y-1.5">
                            <label htmlFor="filter-period" className="block unit-label text-ink-faint">When</label>
                            <Select id="filter-period" aria-label="Filter by period" value={period} onChange={e => choosePeriod(e.target.value as Period)}>
                                <option value="any">Any time</option>
                                <option value="this">This month</option>
                                <option value="last">Last month</option>
                                <option value="quarter">Last 3 months</option>
                                <option value="custom">{period === 'custom' && (filters.dateFrom || filters.dateTo) ? rangeLabel(filters, startDay) : 'Custom range…'}</option>
                            </Select>
                        </div>
                        <div className="space-y-1.5">
                            <label htmlFor="spend-sort" className="block unit-label text-ink-faint">Order</label>
                            <Select id="spend-sort" aria-label="Sort" value={sortKey} onChange={e => { setSortKey(e.target.value as SortKey); toFirstPage(); }}>
                                {(Object.keys(SORTS) as SortKey[]).map(k => <option key={k} value={k}>{SORTS[k].label}</option>)}
                            </Select>
                        </div>
                        {period === 'custom' && (
                            <div className="grid grid-cols-2 gap-3 sm:col-span-2 lg:col-span-2 lg:col-start-3">
                                <div className="space-y-1.5">
                                    <label htmlFor="filter-from" className="block unit-label text-ink-faint">From</label>
                                    <Input id="filter-from" type="date" value={filters.dateFrom} max={filters.dateTo || undefined} onChange={e => patch({ dateFrom: e.target.value })} />
                                </div>
                                <div className="space-y-1.5">
                                    <label htmlFor="filter-to" className="block unit-label text-ink-faint">To</label>
                                    <Input id="filter-to" type="date" value={filters.dateTo} min={filters.dateFrom || undefined} onChange={e => patch({ dateTo: e.target.value })} />
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {(activeCount > 0 || sortKey !== 'newest') && (
                    <div className="flex flex-wrap items-center gap-2">
                        {sortKey !== 'newest' && (
                            <RemovableChip label="Back to newest first" onRemove={() => { setSortKey('newest'); toFirstPage(); }}>
                                {SORTS[sortKey].label}
                            </RemovableChip>
                        )}
                        {filters.type !== 'all' && (
                            <RemovableChip label="Remove type filter" onRemove={() => patch({ type: 'all' })}>
                                {filters.type === 'expense' ? 'Spent only' : 'Income only'}
                            </RemovableChip>
                        )}
                        {filters.categoryId !== 'all' && (
                            <RemovableChip label="Remove category filter" onRemove={() => patch({ categoryId: 'all' })}>
                                <CategoryGlyph icon={categoryById.get(filters.categoryId)?.icon} name={categoryById.get(filters.categoryId)?.name} color={categoryById.get(filters.categoryId)?.color} className="w-3.5 h-3.5" />
                                {categoryById.get(filters.categoryId)?.name ?? 'Uncategorised'}
                            </RemovableChip>
                        )}
                        {(filters.dateFrom || filters.dateTo) && (
                            <RemovableChip label="Remove date filter" onRemove={() => { setCustomRange(false); patch({ dateFrom: '', dateTo: '' }); }}>
                                {rangeLabel(filters, startDay)}
                            </RemovableChip>
                        )}
                        {activeCount > 1 && (
                            <button type="button" onClick={clearFilters} className="h-8 px-2 text-label text-ink-dim underline underline-offset-4 decoration-line-strong hover:text-ink hover:decoration-ink">
                                Clear all
                            </button>
                        )}
                    </div>
                )}
            </div>

            <div>
                <div role="table" aria-label="Transactions" className={cn(!groupByDay && 'border-t border-line')}>

                    {rows.length === 0 ? (
                        <EmptyState
                            icon={<Receipt className="w-5 h-5" />}
                            title={hiddenIncomeCount > 0 ? 'Income entries are hidden' : hasFilters ? 'Nothing matches' : 'Nothing logged yet'}
                            description={hiddenIncomeCount > 0 ? 'Unlock income to see them.' : hasFilters ? filters.search ? 'Search looks at names, notes, tags, categories and amounts.' : 'Try a wider period or clear a filter.' : 'Add one with the + key.'}
                            action={hasFilters ? <Button variant="secondary" onClick={clearFilters}>Clear filters</Button> : undefined}
                        />
                    ) : (
                        rows.map((t, i) => {
                            const day = t.date.slice(0, 10);
                            const startsDay = groupByDay && (i === 0 || rows[i - 1].date.slice(0, 10) !== day);
                            const dayTotal = dayTotals.get(day);
                            return (
                                <div key={t.id} role="rowgroup">
                                    {startsDay && (
                                        <div role="row" className={cn('flex items-baseline gap-3 lg:gap-4 pb-2 lg:px-2 border-b border-line', i === 0 ? 'pt-2' : 'pt-6')}>
                                            <span role="rowheader" className="unit-label text-ink shrink-0">{dayHeading(day)}</span>
                                            <span className="flex-1" />
                                            <span role="cell" className={cn('text-label text-ink-faint text-right shrink-0', COL.amount)}>
                                                {dayTotal ? <Money amount={dayTotal} trimZero /> : ''}
                                            </span>
                                            <span className={cn('hidden lg:block shrink-0', COL.actions)} />
                                        </div>
                                    )}
                                    <TransactionRow
                                        isNew={t.id === justAddedId}
                                        showDate={!groupByDay}
                                        code={codes.get(t.categoryId) ?? '··'}
                                        transaction={t}
                                        category={categoryById.get(t.categoryId)}
                                        onEdit={edit}
                                        onDelete={remove}
                                    />
                                </div>
                            );
                        })
                    )}
                </div>

                {rows.length > 0 && (
                    <>
                        <div className="lg:hidden pt-4 space-y-3 text-center">
                            {hasNext && (
                                <Button variant="secondary" className="w-full" onClick={() => resize(pageSize + 20)}>
                                    Show more
                                </Button>
                            )}
                            <p className="text-micro text-ink-faint">
                                {shownCount} of {visibleTransactions.length}
                            </p>
                        </div>
                        <div className="hidden lg:flex items-center gap-3 py-3">
                            <span className="text-ink-faint text-label">
                                {pageIndex * pageSize + 1}–{shownCount} of {visibleTransactions.length}
                            </span>
                            <div className="flex items-center gap-1 ml-auto">
                                <Button iconOnly variant="ghost" size="sm" aria-label="First page" onClick={() => setPage(0)} disabled={pageIndex === 0}><ChevronsLeft className="w-3.5 h-3.5" /></Button>
                                <Button iconOnly variant="ghost" size="sm" aria-label="Previous page" onClick={() => setPage(pageIndex - 1)} disabled={pageIndex === 0}><ChevronLeft className="w-3.5 h-3.5" /></Button>
                                <span className="unit-label text-ink-dim px-2">{pageIndex + 1} / {pageCount}</span>
                                <Button iconOnly variant="ghost" size="sm" aria-label="Next page" onClick={() => setPage(pageIndex + 1)} disabled={!hasNext}><ChevronRight className="w-3.5 h-3.5" /></Button>
                                <Button iconOnly variant="ghost" size="sm" aria-label="Last page" onClick={() => setPage(pageCount - 1)} disabled={!hasNext}><ChevronsRight className="w-3.5 h-3.5" /></Button>
                            </div>
                            <Select aria-label="Rows per page" value={pageSize} onChange={e => resize(Number(e.target.value))} className="w-28">
                                {[20, 50, 100].map(s => <option key={s} value={s}>{s} a page</option>)}
                            </Select>
                        </div>
                    </>
                )}
            </div>

            {tidy !== 'unused' && (
                <Suspense fallback={null}>
                    <TidySheet isOpen={tidy === 'open'} onClose={() => setTidy('closed')} />
                </Suspense>
            )}
            <TransactionModal
                isOpen={showModal}
                onClose={() => { setShowModal(false); setEditingTransaction(null); }}
                transaction={editingTransaction}
            />

        </div>
    );
}
