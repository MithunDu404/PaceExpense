import { describe, expect, it } from 'vitest';
import { formatMoneyParts } from '@/shared/lib/currency';

describe('formatMoneyParts', () => {
    it('groups INR in lakhs and splits symbol and paise', () => {
        expect(formatMoneyParts(124850.5, 'INR')).toEqual({ sign: '', symbol: '₹', whole: '1,24,850', fraction: '.50' });
    });

    it('uses a true minus sign and an optional plus', () => {
        expect(formatMoneyParts(-420, 'INR').sign).toBe('−');
        expect(formatMoneyParts(420, 'INR', { signed: true }).sign).toBe('+');
    });

    it('can drop zero minor units', () => {
        expect(formatMoneyParts(97000, 'INR', { trimZero: true }).fraction).toBe('');
        expect(formatMoneyParts(97000.4, 'INR', { trimZero: true }).fraction).toBe('.40');
    });

    it('follows the currency locale', () => {
        expect(formatMoneyParts(1234567.8, 'USD').whole).toBe('1,234,567');
    });
});
