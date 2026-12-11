import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '@/shared/data/types';
import { CATEGORY_ICONS, categoryIconKey, guessCategoryIcon } from '@/shared/lib/categoryIcon';

describe('category icons', () => {
    it('stores a valid key on every default category', () => {
        const keys = new Set(CATEGORY_ICONS.map(i => i.key));
        for (const c of DEFAULT_CATEGORIES) expect(keys.has(c.icon as never), c.name).toBe(true);
    });

    it('guesses the same icon for each default name as its stored key', () => {
        for (const c of DEFAULT_CATEGORIES) expect(guessCategoryIcon(c.name), c.name).toBe(c.icon);
    });

    it('reads the name when the stored icon is legacy emoji', () => {
        expect(categoryIconKey({ icon: '🍔', name: 'Food & Dining' })).toBe('food');
        expect(categoryIconKey({ icon: 'groceries', name: 'Food & Dining' })).toBe('groceries');
    });

    it('prefers specific words and avoids look-alikes', () => {
        expect(guessCategoryIcon('Groceries')).toBe('groceries');
        expect(guessCategoryIcon('Petrol')).toBe('fuel');
        expect(guessCategoryIcon('Emergency fund')).not.toBe('entertainment');
        expect(guessCategoryIcon('Theatre')).toBe('entertainment');
        expect(guessCategoryIcon('Cable TV')).not.toBe('car');
        expect(guessCategoryIcon('Gift cards')).toBe('gifts');
        expect(guessCategoryIcon('Personal loan')).toBe('debt');
        expect(guessCategoryIcon('Insurance premium')).toBe('insurance');
        expect(guessCategoryIcon('Zxq')).toBeNull();
    });
});
