import { describe, expect, it } from 'vitest';
import { dayOfPeriod, inPeriod, periodBounds, periodLabel, periodLength, periodOf, periodShift, shiftPeriod, clampStartDay } from '@/shared/lib/cycle';

describe('pay cycle periods', () => {
    it('is the calendar month when the month starts on the 1st', () => {
        expect(periodOf(new Date(2026, 11, 11), 1)).toBe('2026-12');
        expect(periodBounds('2026-12', 1)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
        expect(periodLength('2026-02', 1)).toBe(28);
        expect(periodLabel('2026-12', 1)).toBe('December 2026');
    });

    it('runs from payday to the day before the next one', () => {
        expect(periodOf(new Date(2026, 11, 11), 25)).toBe('2026-11');
        expect(periodOf(new Date(2026, 11, 25), 25)).toBe('2026-12');
        expect(periodBounds('2026-11', 25)).toEqual({ from: '2026-11-25', to: '2026-12-24' });
        expect(periodBounds('2026-12', 25)).toEqual({ from: '2026-12-25', to: '2027-01-24' });
        expect(periodLength('2026-11', 25)).toBe(30);
        expect(dayOfPeriod(new Date(2026, 11, 11), '2026-11', 25)).toBe(17);
        expect(periodLabel('2026-11', 25)).toBe('25 Nov – 24 Dec');
    });

    it('cuts a period after its first n days for same-day comparisons', () => {
        expect(periodBounds('2026-10', 25, 17)).toEqual({ from: '2026-10-25', to: '2026-11-10' });
        const inFirstWeek = inPeriod('2026-12', 1, 7);
        expect(inFirstWeek('2026-12-07')).toBe(true);
        expect(inFirstWeek('2026-12-08')).toBe(false);
        expect(inFirstWeek('2026-12-07T10:00:00')).toBe(true);
    });

    it('says how far budgets move so this month stays this month', () => {
        expect(periodShift(new Date(2026, 11, 11), 1, 25)).toBe(-1);
        expect(periodShift(new Date(2026, 11, 11), 25, 1)).toBe(1);
        expect(periodShift(new Date(2026, 11, 11), 1, 5)).toBe(0);
        expect(periodShift(new Date(2026, 11, 26), 1, 25)).toBe(0);
    });

    it('steps across years and clamps the start day', () => {
        expect(shiftPeriod('2026-12', 1)).toBe('2027-01');
        expect(shiftPeriod('2027-01', -1)).toBe('2026-12');
        expect(clampStartDay(31)).toBe(28);
        expect(clampStartDay(0)).toBe(1);
    });
});
