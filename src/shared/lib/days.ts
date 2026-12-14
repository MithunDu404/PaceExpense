// Plain arithmetic on 'yyyy-MM-dd' strings. These run once per entry on every
// screen and every agent call, where parsing a Date each time adds up.

const DAY_MS = 86_400_000;
const two = (n: number) => String(n).padStart(2, '0');

/** Days since 1970 of a 'yyyy-MM-dd…' string; two of them subtract to whole calendar days. */
export const dayNumber = (day: string) => Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) / DAY_MS;

export const dayFromNumber = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);

/** The local calendar day of a Date, as 'yyyy-MM-dd'. */
export const dayKey = (date: Date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;

export const dayKeyOf = (year: number, month: number, day: number) => `${year}-${two(month)}-${two(day)}`;

/** Sorts newest first. Entries of one day keep their order. */
export const newestFirst = (a: { date: string }, b: { date: string }) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0);
export const oldestFirst = (a: { date: string }, b: { date: string }) => newestFirst(b, a);
