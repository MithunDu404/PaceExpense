import { describe, expect, it } from 'vitest';
import { categoryCodes } from '@/shared/lib/categoryCode';

describe('categoryCodes', () => {
    it('uses initials for multi-word names and consonants for single words', () => {
        const codes = categoryCodes([
            { id: 'a', name: 'Food & Dining' },
            { id: 'b', name: 'Transport' },
            { id: 'c', name: 'Bills & Utilities' },
            { id: 'd', name: 'Shopping' },
        ]);
        expect([...codes.values()]).toEqual(['FD', 'TR', 'BU', 'SH']);
    });

    it('keeps codes unique when names collide', () => {
        const codes = categoryCodes([
            { id: 'a', name: 'Transport' },
            { id: 'b', name: 'Travel' },
            { id: 'c', name: 'Travel' },
        ]);
        expect(new Set(codes.values()).size).toBe(3);
        expect(codes.get('b')).toBe('TV');
    });
});
