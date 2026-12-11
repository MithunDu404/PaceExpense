import { cn } from '@/shared/lib/cn';
import { categoryIconKey, categoryTone } from '@/shared/lib/categoryIcon';
import { CategoryIcon } from '@/shared/ui/CategoryIcon';

interface CategoryMarkProps {
    /** From useCategoryCodes(); shown only when no icon fits the category. */
    code: string;
    color?: string;
    /** The category's stored icon key and name; the name suggests an icon when no key is stored. */
    icon?: string;
    name?: string;
    size?: 'sm' | 'md';
    className?: string;
}

/** The category mark: a line icon (or, failing one, a two-letter code) drawn
 * in the category colour inside a hairline outline of the same hue. No fill,
 * so a list of marks reads as colour-coded lines, not tiles (DESIGN.md §5). */
export function CategoryMark({ code, color, icon, name, size = 'md', className }: CategoryMarkProps) {
    const key = categoryIconKey({ icon, name });
    return (
        <span
            aria-hidden="true"
            className={cn(
                'inline-flex shrink-0 items-center justify-center rounded-md border',
                size === 'md' ? 'h-9 w-9' : 'h-8 w-8',
                !key && 'font-mono font-medium tracking-[0.04em] text-unit',
                className,
            )}
            style={{
                color: categoryTone(color),
                borderColor: color ? `color-mix(in oklab, ${color} 38%, var(--color-line))` : 'var(--color-line)',
            }}
        >
            {key ? <CategoryIcon iconKey={key} strokeWidth={1.75} className={size === 'md' ? 'w-[18px] h-[18px]' : 'w-4 h-4'} /> : code}
        </span>
    );
}
