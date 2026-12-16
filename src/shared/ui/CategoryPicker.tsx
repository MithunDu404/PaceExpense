import { useState } from 'react';
import type { Category } from '@/shared/types';
import { CategoryGlyph } from '@/shared/ui/CategoryIcon';
import { choiceClass } from '@/shared/ui/choice';

interface CategoryPickerProps {
    id?: string;
    label: string;
    categories: Category[];
    value: string;
    onChange: (id: string) => void;
    /** Shows this many (plus the chosen one) and a button for the rest. */
    limit?: number;
}

/** Every category as one tap, in the order given (most used first, where the caller knows it). */
export function CategoryPicker({ id, label, categories, value, onChange, limit = Infinity }: CategoryPickerProps) {
    const [all, setAll] = useState(false);
    const hidden = all ? 0 : Math.max(0, categories.length - limit);
    const shown = hidden <= 1 ? categories : categories.filter((c, i) => i < limit || c.id === value);
    return (
        <div id={id} className="flex flex-wrap gap-2" role="group" aria-label={label}>
            {shown.map(c => (
                <button
                    key={c.id}
                    type="button"
                    aria-pressed={c.id === value}
                    onClick={() => onChange(c.id)}
                    className={choiceClass(c.id === value)}
                >
                    <CategoryGlyph icon={c.icon} name={c.name} color={c.color} className="w-4 h-4 shrink-0" />
                    {c.name}
                </button>
            ))}
            {shown.length < categories.length && (
                <button type="button" onClick={() => setAll(true)} className="h-11 lg:h-9 px-2 text-label font-medium text-ink-dim hover:text-ink transition-colors">
                    {categories.length - shown.length} more
                </button>
            )}
        </div>
    );
}
