import { useMemo, useState } from 'react';
import { Plus, Trash2, Tags, ChevronRight } from 'lucide-react';
import { useApp } from '@/shared/context/AppContext';
import type { Category } from '@/shared/types';
import { Button } from '@/shared/ui/Button';
import { Input } from '@/shared/ui/Input';
import { Field } from '@/shared/ui/Field';
import { cn } from '@/shared/lib/cn';
import { Segmented } from '@/shared/ui/Segmented';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Sheet } from '@/shared/ui/Sheet';
import { CategoryMark } from '@/shared/ui/CategoryMark';
import { useCategoryCodes } from '@/shared/hooks/useCategoryCodes';
import { categoryCodes } from '@/shared/lib/categoryCode';
import { CATEGORY_ICONS, categoryTone, guessCategoryIcon, isCategoryIconKey } from '@/shared/lib/categoryIcon';
import { CategoryIcon } from '@/shared/ui/CategoryIcon';

const PRESET_COLORS = [
    '#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6',
    '#06b6d4', '#3b82f6', '#6366f1', '#8b5cf6', '#ec4899',
    '#f43f5e', '#84cc16', '#10b981', '#a855f7', '#94a3b8',
];

const GROUPS: { type: Category['type']; title: string; hint: string }[] = [
    { type: 'expense', title: 'Spending', hint: 'Money out' },
    { type: 'income', title: 'Income', hint: 'Money in' },
    { type: 'both', title: 'Either', hint: 'In or out' },
];

const emptyForm = (): Partial<Category> => ({
    name: '', icon: '', color: '#6366f1', type: 'expense',
});

export function CategoriesPage() {
    const { categories, addCategory, updateCategory, deleteCategory, transactions, addToast } = useApp();
    const [editingCat, setEditingCat] = useState<Category | null>(null);
    const [showForm, setShowForm] = useState(false);
    const [form, setForm] = useState<Partial<Category>>(emptyForm());
    const [deleteConfirm, setDeleteConfirm] = useState<Category | null>(null);
    const codes = useCategoryCodes();
    const draftId = editingCat?.id ?? 'draft';
    const draftCode = categoryCodes([
        ...categories.filter(c => c.id !== draftId),
        { id: draftId, name: form.name?.trim() || '?' },
    ]).get(draftId) ?? '··';
    // Until an icon is picked, the name chooses one as it's typed.
    const draftIcon = isCategoryIconKey(form.icon) ? form.icon : guessCategoryIcon(form.name ?? '');

    const handleSave = async () => {
        const trimmedName = form.name?.trim();
        if (!trimmedName || !form.color || !form.type) return;

        const normalized = trimmedName.toLowerCase();
        const duplicate = categories.some(
            c => c.id !== editingCat?.id && c.name.trim().toLowerCase() === normalized
        );
        if (duplicate) {
            addToast(`Category "${trimmedName}" already exists!`, 'error');
            return;
        }

        const cat: Category = {
            id: editingCat?.id || crypto.randomUUID(),
            name: trimmedName,
            icon: draftIcon ?? '',
            color: form.color,
            type: form.type as Category['type'],
        };
        const ok = editingCat ? await updateCategory(cat) : await addCategory(cat);
        if (!ok) return;
        setShowForm(false);
        setEditingCat(null);
        setForm(emptyForm());
    };

    const handleEdit = (cat: Category) => {
        setEditingCat(cat);
        setForm({ name: cat.name, icon: cat.icon, color: cat.color, type: cat.type });
        setShowForm(true);
    };

    const handleCloseForm = () => {
        setShowForm(false);
        setEditingCat(null);
        setForm(emptyForm());
    };

    const usage = useMemo(() => {
        const counts = new Map<string, number>();
        for (const t of transactions) counts.set(t.categoryId, (counts.get(t.categoryId) ?? 0) + 1);
        return counts;
    }, [transactions]);
    const getUsageCount = (catId: string) => usage.get(catId) ?? 0;
    const groups = GROUPS.map(g => ({ ...g, items: categories.filter(c => c.type === g.type) })).filter(g => g.items.length > 0);

    return (
        <div className="space-y-6 mx-auto max-w-[1120px] lg:px-4">
            <div className="flex items-start gap-3">
                <div className="mr-auto">
                    <h1 className="text-title-lg font-semibold text-ink">Categories</h1>
                    <p className="text-ink-faint text-label mt-0.5">{categories.length} categories · tap one to edit</p>
                </div>
                <Button variant="secondary" className="px-3" aria-label="New category" onClick={() => { setEditingCat(null); setForm(emptyForm()); setShowForm(true); }}>
                    <Plus className="w-4 h-4" /> <span className="hidden sm:inline">New category</span>
                </Button>
            </div>

            {groups.length === 0 ? (
                <EmptyState icon={<Tags className="w-5 h-5" />} title="No categories yet" action={<Button variant="primary" onClick={() => setShowForm(true)}>New category</Button>} />
            ) : (
                <div className="grid gap-8 lg:grid-cols-2 lg:gap-x-10 lg:items-start">
                    {groups.map(group => (
                        <section key={group.type} aria-label={group.title} className={group.type === 'expense' ? 'lg:row-span-2' : undefined}>
                            <h2 className="flex items-baseline justify-between mb-2">
                                <span className="text-body font-semibold text-ink">{group.title}</span>
                                <span className="unit-label text-ink-faint">{group.hint}</span>
                            </h2>
                            <ul className="border-t border-line">
                                {group.items.map(cat => {
                                    const count = getUsageCount(cat.id);
                                    return (
                                        <li key={cat.id}>
                                            <button
                                                type="button"
                                                onClick={() => handleEdit(cat)}
                                                aria-label={`Edit ${cat.name}`}
                                                className="group w-full flex items-center gap-3 py-2.5 lg:px-2 border-b border-line text-left hover:bg-raised/50 transition-colors"
                                            >
                                                <CategoryMark code={codes.get(cat.id) ?? '··'} color={cat.color} icon={cat.icon} name={cat.name} size="sm" />
                                                <span className="flex-1 min-w-0 text-body text-ink truncate">{cat.name}</span>
                                                <span className="text-label text-ink-faint num">{count === 0 ? 'unused' : `${count} ${count === 1 ? 'entry' : 'entries'}`}</span>
                                                <ChevronRight className="w-4 h-4 text-ink-faint group-hover:text-ink transition-colors" strokeWidth={1.5} aria-hidden="true" />
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        </section>
                    ))}
                </div>
            )}

            <Sheet
                isOpen={showForm}
                onClose={handleCloseForm}
                title={editingCat ? 'Edit category' : 'New category'}
                footer={
                    <div className="flex gap-2">
                        {editingCat && (
                            <Button iconOnly variant="ghost" aria-label={`Delete ${editingCat.name}`} onClick={() => { setDeleteConfirm(editingCat); handleCloseForm(); }}>
                                <Trash2 className="w-4 h-4 text-danger-ink" />
                            </Button>
                        )}
                        <Button variant="primary" className="flex-1 sm:flex-none sm:ml-auto sm:min-w-40" onClick={handleSave} disabled={!form.name?.trim()}>
                            {editingCat ? 'Save changes' : 'Create category'}
                        </Button>
                    </div>
                }
            >
                <div className="p-5 space-y-5">
                    <div className="flex items-end gap-3">
                        <CategoryMark code={draftCode} color={form.color} icon={draftIcon ?? undefined} />
                        <div className="flex-1"><Field label="Name" htmlFor="category-name">
                            <Input
                                id="category-name"
                                type="text"
                                value={form.name || ''}
                                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                                placeholder="Groceries, Rent, Side work"
                            />
                        </Field></div>
                    </div>

                    <div className="space-y-1.5">
                        <p className="text-label font-medium text-ink-dim">Used for</p>
                        <Segmented
                            aria-label="Category type"
                            value={(form.type ?? 'expense') as Category['type']}
                            onChange={type => setForm(f => ({ ...f, type }))}
                            options={[{ value: 'expense', label: 'Spending' }, { value: 'income', label: 'Income' }, { value: 'both', label: 'Either' }]}
                        />
                    </div>

                    <fieldset>
                        <legend className="mb-2 text-label font-medium text-ink-dim">Icon</legend>
                        <div className="grid grid-cols-8 sm:grid-cols-11 gap-1.5">
                            {CATEGORY_ICONS.map(({ key, label }) => (
                                <button
                                    key={key}
                                    type="button"
                                    aria-label={label}
                                    title={label}
                                    aria-pressed={draftIcon === key}
                                    onClick={() => setForm(f => ({ ...f, icon: key }))}
                                    className={cn(
                                        'aspect-square min-h-9 inline-flex items-center justify-center rounded-md border transition-colors',
                                        draftIcon === key ? 'border-current' : 'border-transparent text-ink-faint hover:text-ink',
                                    )}
                                    style={draftIcon === key ? { color: categoryTone(form.color) } : undefined}
                                >
                                    <CategoryIcon iconKey={key} className="w-[18px] h-[18px]" />
                                </button>
                            ))}
                        </div>
                    </fieldset>

                    <fieldset>
                        <div className="flex items-center justify-between mb-2">
                            <legend className="text-label font-medium text-ink-dim">Colour</legend>
                            <label className="flex items-center gap-2 text-label text-ink-faint cursor-pointer">
                                Custom
                                <input
                                    type="color"
                                    aria-label="Custom colour"
                                    value={form.color || '#6366f1'}
                                    onChange={e => setForm(f => ({ ...f, color: e.target.value }))}
                                    className="w-8 h-8 rounded-sm bg-transparent cursor-pointer border border-line"
                                />
                            </label>
                        </div>
                        <div className="grid grid-cols-8 sm:grid-cols-[repeat(15,minmax(0,1fr))] gap-2">
                            {PRESET_COLORS.map(color => (
                                <button
                                    key={color}
                                    type="button"
                                    aria-label={`Colour ${color}`}
                                    aria-pressed={form.color === color}
                                    onClick={() => setForm(f => ({ ...f, color }))}
                                    className={cn('aspect-square rounded-sm transition-shadow', form.color === color && 'ring-2 ring-ink ring-offset-2 ring-offset-raised')}
                                    style={{ background: color }}
                                />
                            ))}
                        </div>
                    </fieldset>
                </div>
            </Sheet>

            <Sheet isOpen={!!deleteConfirm} onClose={() => setDeleteConfirm(null)} title="Delete category?">
                {deleteConfirm && (
                    <div className="p-5 space-y-4">
                        <div className="flex items-center gap-3 border-l-2 border-line-strong pl-3">
                            <CategoryMark code={codes.get(deleteConfirm.id) ?? '··'} color={deleteConfirm.color} icon={deleteConfirm.icon} name={deleteConfirm.name} />
                            <div>
                                <p className="text-ink text-body font-medium">{deleteConfirm.name}</p>
                                {getUsageCount(deleteConfirm.id) > 0 && (
                                    <p className="text-warn-ink text-label mt-0.5">
                                        Used by {getUsageCount(deleteConfirm.id)} {getUsageCount(deleteConfirm.id) === 1 ? 'entry' : 'entries'}
                                    </p>
                                )}
                            </div>
                        </div>
                        <p className="text-ink-dim text-body">This can't be undone. Entries in it stay, shown as Uncategorised, and budgets and goals stop using it.</p>
                        <div className="flex gap-2">
                            <Button variant="secondary" className="flex-1" onClick={() => setDeleteConfirm(null)}>Keep it</Button>
                            <Button variant="danger" className="flex-1" onClick={async () => { if (await deleteCategory(deleteConfirm.id)) setDeleteConfirm(null); }}>Delete</Button>
                        </div>
                    </div>
                )}
            </Sheet>
        </div>
    );
}
