import { describe, expect, it } from 'vitest';
import { addMoney, roundMoney, subtractMoney, sumMoney, toMinor } from '@/shared/lib/money';

describe('money', () => {
    it('sums without binary floating-point drift', () => {
        expect(0.1 + 0.2).not.toBe(0.3);
        expect(sumMoney([0.1, 0.2])).toBe(0.3);
        expect(sumMoney(Array.from({ length: 10 }, () => 0.1))).toBe(1);
    });

    it('adds and subtracts exactly', () => {
        expect(addMoney(19.99, 0.01)).toBe(20);
        expect(subtractMoney(100, 33.33)).toBe(66.67);
    });

    it('rounds to cents half away from zero like Postgres numeric', () => {
        expect(roundMoney(1000.005)).toBe(1000.01);
        expect(roundMoney(12.344)).toBe(12.34);
        expect(toMinor(123.45)).toBe(12345);
    });

    it('sums an empty list to zero', () => {
        expect(sumMoney([])).toBe(0);
    });
});
