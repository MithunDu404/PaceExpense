import { addDays, differenceInCalendarDays, differenceInCalendarMonths, endOfDay, format, parseISO } from 'date-fns';
import { dayFromNumber, dayKeyOf, dayNumber } from '@/shared/lib/days';

/** A budgeting month runs from `startDay` (1–28, usually payday) to the day
 * before the next one. Its key is the 'yyyy-MM' of the month it starts in, so
 * with startDay 1 every key and range is the calendar month. */

export const MAX_START_DAY = 28;

export function clampStartDay(day: number): number {
    return Math.min(MAX_START_DAY, Math.max(1, Math.round(day) || 1));
}

const monthKey = (year: number, month: number) => dayKeyOf(year, month, 1).slice(0, 7);

export function shiftPeriod(key: string, by: number): string {
    const [year, month] = key.split('-').map(Number);
    const months = year * 12 + month - 1 + by;
    return monthKey(Math.floor(months / 12), (months % 12) + 1);
}

export function periodStart(key: string, startDay: number): Date {
    const [y, m] = key.split('-').map(Number);
    return new Date(y, m - 1, startDay);
}

export function periodEnd(key: string, startDay: number): Date {
    return endOfDay(addDays(periodStart(shiftPeriod(key, 1), startDay), -1));
}

export function periodOf(date: Date, startDay: number): string {
    const key = monthKey(date.getFullYear(), date.getMonth() + 1);
    return date.getDate() >= startDay ? key : shiftPeriod(key, -1);
}

export function periodLength(key: string, startDay: number): number {
    return differenceInCalendarDays(periodStart(shiftPeriod(key, 1), startDay), periodStart(key, startDay));
}

/** 1 on the first day of the period. */
export function dayOfPeriod(date: Date, key: string, startDay: number): number {
    return differenceInCalendarDays(date, periodStart(key, startDay)) + 1;
}

/** Inclusive 'yyyy-MM-dd' bounds, optionally cut after the first `upToDay` days. */
export function periodBounds(key: string, startDay: number, upToDay: number | null = null): { from: string; to: string } {
    const from = dayKeyOf(Number(key.slice(0, 4)), Number(key.slice(5, 7)), startDay);
    const next = shiftPeriod(key, 1);
    const end = dayNumber(dayKeyOf(Number(next.slice(0, 4)), Number(next.slice(5, 7)), startDay)) - 1;
    return { from, to: dayFromNumber(upToDay === null ? end : Math.min(end, dayNumber(from) + upToDay - 1)) };
}

/** A filter for 'yyyy-MM-dd…' date strings inside the period (or its first `upToDay` days). */
export function inPeriod(key: string, startDay: number, upToDay: number | null = null): (date: string) => boolean {
    const { from, to } = periodBounds(key, startDay, upToDay);
    return date => {
        const d = date.slice(0, 10);
        return d >= from && d <= to;
    };
}

/** How far monthly budget keys must move when the start day changes, so the
 * budgets that were "this month" stay this month (e.g. 1st → 25th on 11 Dec: −1). */
export function periodShift(today: Date, fromDay: number, toDay: number): number {
    return differenceInCalendarMonths(parseISO(`${periodOf(today, toDay)}-01`), parseISO(`${periodOf(today, fromDay)}-01`));
}

/** 'December 2026' / 'Dec' for calendar months; '25 Nov – 24 Dec' for pay cycles. */
export function periodLabel(key: string, startDay: number, form: 'long' | 'name' | 'short' = 'long'): string {
    const start = periodStart(key, startDay);
    if (startDay === 1) return format(start, form === 'long' ? 'MMMM yyyy' : form === 'name' ? 'MMMM' : 'MMM');
    if (form === 'short') return format(start, 'd MMM');
    return `${format(start, 'd MMM')} – ${format(periodEnd(key, startDay), 'd MMM')}`;
}

/** 1 → '1st', 25 → '25th'. */
export const ordinal = (day: number) => format(new Date(2000, 0, day), 'do');
