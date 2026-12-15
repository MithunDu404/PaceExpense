import { format, isValid, subDays, subYears } from 'date-fns';
import type { Transaction, Category } from '@/shared/types';
import type { DraftTransaction } from '@/shared/types/capture';
import { categoryForDescription } from '@/shared/lib/categoryGuess';

export interface LocalParseResult {
    drafts: DraftTransaction[];
    allHighConfidence: boolean;
    /** Per draft: everything was read but the category. */
    categoryOnly: boolean[];
}

interface CategoryHistory {
    categories: Category[];
    transactions: Transaction[];
}

export function normalizeWords(text: string): string[] {
    return text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 2 && !/^\d+$/.test(w));
}

// --- dates ---

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const monthIndex = (name: string) => MONTHS.indexOf(name.slice(0, 3).toLowerCase());

/** A real calendar day not after today; a missing year means the latest one that fits. */
function pastDay(day: number, month: number, year: number | null, today: Date): Date | null {
    const of = (y: number) => {
        const d = new Date(y, month, day);
        return isValid(d) && d.getMonth() === month && d.getDate() === day ? d : null;
    };
    const date = of(year === null ? today.getFullYear() : year < 100 ? 2000 + year : year);
    if (!date || date <= today) return date;
    return year === null ? subYears(date, 1) : null;
}

const DATE_RULES: [RegExp, (m: RegExpMatchArray, today: Date) => Date | null][] = [
    [/\b(?:the\s+)?day before yesterday\b/i, (_, t) => subDays(t, 2)],
    [/\b(?:yesterday|last night)\b/i, (_, t) => subDays(t, 1)],
    [/\b(?:today|tonight|just now|this (?:morning|afternoon|evening))\b/i, (_, t) => t],
    [/\b(\d{1,3}) days? ago\b/i, (m, t) => subDays(t, Number(m[1]))],
    [new RegExp(`\\b(?:(?:on|last|this|past)\\s+)*(${WEEKDAYS.join('|')})\\b`, 'i'), (m, t) => subDays(t, (t.getDay() - WEEKDAYS.indexOf(m[1].toLowerCase()) + 7) % 7 || 7)],
    [/\b(?:on\s+)?(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})\b/i, (m, t) => pastDay(Number(m[1]), Number(m[2]) - 1, Number(m[3]), t)],
    [new RegExp(`\\b(?:on\\s+)?(\\d{1,2})(?:st|nd|rd|th)?[\\s-]*${MONTH}\\b(?:-(\\d{2})\\b|[\\s,-]+(20\\d{2})\\b)?`, 'i'),
        (m, t) => pastDay(Number(m[1]), monthIndex(m[2]), m[3] || m[4] ? Number(m[3] ?? m[4]) : null, t)],
    [new RegExp(`\\b(?:on\\s+)?${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'i'), (m, t) => pastDay(Number(m[2]), monthIndex(m[1]), null, t)],
];

const DATE_MARK = '\u0001';

/** Lifts date phrases out of a line, leaving a mark where each one was, so
 * their digits can't be taken for money. */
function liftDates(line: string, today: Date): { text: string; dates: (Date | null)[] } {
    let text = line.replace(/\b(?:at\s+)?\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?\b/gi, ' ');
    const found: { at: number; date: Date | null }[] = [];
    for (const [pattern, resolve] of DATE_RULES) {
        for (let m = text.match(pattern); m; m = text.match(pattern)) {
            found.push({ at: m.index!, date: resolve(m, today) });
            text = text.slice(0, m.index) + DATE_MARK + ' '.repeat(m[0].length - 1) + text.slice(m.index! + m[0].length);
        }
    }
    return { text, dates: found.sort((a, b) => a.at - b.at).map((f) => f.date) };
}

// --- amounts ---

interface Amount {
    value: number;
    at: number;
    end: number;
    /** Written with a currency sign or word. */
    marked: boolean;
}

const UNITS = /^\s*(?:litres?|liters?|ltrs?|kgs?|gms?|grams?|g|ml|km|plates?|pcs?|pieces?|tickets?|rides?|trips?|people|persons?|days?|months?|nights?|packs?|packets?|cups?|dozens?|eggs?|x|%)(?!\w)/i;

function amountsIn(text: string): Amount[] {
    const pattern = /((?:₹|\b(?:rs|inr)\b\.?|\brs\.?(?=\d))\s*)?(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*(k\b|lakhs?\b|lacs?\b)?(\s*(?:rs\b\.?|rupees?\b|\/-))?(?!\w)/gi;
    const all = [...text.matchAll(pattern)].flatMap((m): (Amount & { counted: boolean })[] => {
        const before = text[m.index - 1] ?? ' ';
        if (!m[1] && /[\w.,/*#-]/.test(before)) return [];
        const times = !m[3] ? 1 : m[3].toLowerCase() === 'k' ? 1000 : 100000;
        const value = Math.round(Number(m[2].replace(/,/g, '')) * times * 100) / 100;
        const end = m.index + m[0].length;
        const marked = !!(m[1] || m[4]);
        return value > 0 ? [{ value, at: m.index, end, marked, counted: !marked && !m[3] && (value < 10 || UNITS.test(text.slice(end))) }] : [];
    });
    if (all.some((a) => a.marked)) return all.filter((a) => a.marked);
    // "2 plates 250": small or unit-carrying numbers are quantities, unless
    // the line has nothing else ("chai 8").
    const money = all.filter((a) => !a.counted);
    return money.length > 0 ? money : all.filter((a) => !UNITS.test(text.slice(a.end)));
}

// --- direction ---

const MONEY_OUT = /\b(?:debited|spent|paid|pay|purchased?|payment|withdrawn|sent|bought|gave)\b/i;
const MONEY_IN = /\b(?:credited|received|refund(?:ed)?|cashback|salary|deposited|income|earned|bonus|got\b.*\bfrom)\b/i;

/** Whichever is said first: "debited for Rs 250; SWIGGY credited" is money out. */
function directionOf(text: string): 'income' | 'expense' {
    const out = text.search(MONEY_OUT);
    const back = text.search(MONEY_IN);
    return back !== -1 && (out === -1 || back < out) ? 'income' : 'expense';
}

// --- categories ---

function categoryOf(description: string, line: string, type: 'income' | 'expense', { categories, transactions }: CategoryHistory): string | null {
    const past = categoryForDescription(transactions, type, description);
    if (past) return past;
    const words = new Set(normalizeWords(line));
    const named = categories.find((c) => {
        const own = normalizeWords(c.name);
        return (c.type === type || c.type === 'both') && own.length > 0 && own.every((w) => words.has(w));
    });
    return named?.id ?? null;
}

// --- bank and UPI messages ---

const SMS = /\b(?:a\/c|acct|avl|vpa|debited|credited|txn|ref(?:\s*no)?)\b/i;
const BALANCE = /(?:bal(?:ance)?|limit|lmt)\W*(?:is|of)?\W*$/i;
const NOT_A_PAYEE = /^(?:a\/c|ac\b|acct|account|your|you|the\b|block|dispute|report|know|avoid|\d|x{2,}|\*)/i;

const tidyPayee = (raw: string) => {
    const name = raw.replace(/@.*$/, '').replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim();
    return name === name.toUpperCase() || name === name.toLowerCase() ? name.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) : name;
};

function payeeOf(text: string, type: 'income' | 'expense'): string | null {
    const stop = `(?=\\s+(?:on|via|ref|upi|using|txn|avl|thru|by|from|for|is|has)\\b|\\s*[,;(${DATE_MARK}]|\\.(?:\\s|$)|\\s*$)`;
    const patterns = type === 'expense'
        ? [/;\s*([^;.]{2,40}?)\s+credited/i, new RegExp(`\\b(?:to|at|towards)\\s+(?:vpa\\s+)?(\\S.{1,40}?)${stop}`, 'gi')]
        : [new RegExp(`\\b(?:from|by)\\s+(?:vpa\\s+)?(\\S.{1,40}?)${stop}`, 'gi')];
    for (const pattern of patterns) {
        const matches = pattern.global ? [...text.matchAll(pattern)] : [text.match(pattern)];
        const hit = matches.find((m) => m && !NOT_A_PAYEE.test(m[1]));
        if (hit) return tidyPayee(hit[1]);
    }
    return null;
}

/** One message may be wrapped over several lines: a line starts a new one
 * only when it holds an amount that isn't a balance. */
function splitMessages(lines: string[]): string[] {
    const messages: string[] = [];
    let lead = '';
    for (const line of lines) {
        const starts = amountsIn(line).some((a) => a.marked && !BALANCE.test(line.slice(0, a.at)));
        if (starts) {
            messages.push([lead, line].filter(Boolean).join(' '));
            lead = '';
        } else if (messages.length > 0) messages[messages.length - 1] += ` ${line}`;
        else lead = [lead, line].filter(Boolean).join(' ');
    }
    return messages.length > 0 ? messages : lead ? [lead] : [];
}

type Reading = Pick<DraftTransaction, 'amount' | 'type' | 'description' | 'categoryId' | 'date' | 'sourceLine'> & { sure: boolean; categoryOnly: boolean };

function readMessage(line: string, today: Date, history: CategoryHistory): Reading {
    const { text, dates } = liftDates(line, today);
    const amount = amountsIn(text).find((a) => a.marked && !BALANCE.test(text.slice(0, a.at)));
    const type = directionOf(text);
    const payee = payeeOf(text, type);
    const categoryId = categoryOf(payee ?? '', line, type, history);
    return {
        amount: amount?.value ?? 0,
        type,
        description: payee ?? line.slice(0, 120),
        categoryId,
        date: format(dates[0] ?? today, 'yyyy-MM-dd'),
        sourceLine: line,
        sure: !!amount && !!payee && !!categoryId && !!dates[0],
        categoryOnly: !!amount && !!payee && !categoryId && !!dates[0],
    };
}

// --- typed and spoken notes ---

/** Cuts "lunch 250, auto 80 and bread and butter 50" into its payments: at a
 * joining word or comma, but only where both sides hold an amount. */
function splitPayments(text: string): string[] {
    const pieces = text.split(/(\s*(?:[;+&]|,(?!\d)|\b(?:and|then|plus)\b)\s*)/i);
    const clauses: string[] = [];
    let current = '';
    for (let i = 0; i < pieces.length; i += 2) {
        const piece = pieces[i];
        if (current && amountsIn(current).length > 0 && amountsIn(piece).length > 0) {
            clauses.push(current);
            current = piece;
        } else current += (i > 0 && current ? pieces[i - 1] : '') + piece;
    }
    clauses.push(current);

    return clauses.flatMap((clause) => {
        const amounts = amountsIn(clause);
        if (amounts.length < 2) return [clause];
        const words = (from: number, to?: number) => /[a-z]{2,}/i.test(clause.slice(from, to));
        const before = amounts.every((a, i) => words(i ? amounts[i - 1].end : 0, a.at));
        const after = amounts.every((a, i) => words(a.end, amounts[i + 1]?.at));
        // "lunch 250 auto 80" or "250 lunch 80 auto"; anything else stays whole and unsure.
        if (before && !words(amounts[amounts.length - 1].end)) return amounts.map((a, i) => clause.slice(i ? amounts[i - 1].end : 0, a.end));
        if (after && !words(0, amounts[0].at)) return amounts.map((a, i) => clause.slice(a.at, amounts[i + 1]?.at));
        return [clause];
    });
}

const UNSURE = /\b(?:split|shared?|each|half|owes?|lent|borrowed|tomorrow|hundred|thousand|fifty|twenty|thirty|forty|sixty|seventy|eighty|ninety)\b/i;
const FILLER = /^(?:i|we|just|have|spent|paid|bought|gave|sent|got|received|for|on|at|to|of|from|in|the|and|worth|with|[-–—:.,]+)\s+|\s+(?:for|on|at|to|of|from|in|and|with|worth|[-–—:.,]+)$/i;

function describe(clause: string, amount: Amount | undefined): string {
    let text = (amount ? `${clause.slice(0, amount.at)} ${clause.slice(amount.end)}` : clause).replaceAll(DATE_MARK, ' ');
    text = text.replace(/\s+/g, ' ').replace(/^[\s,.:;-]+|[\s,.:;-]+$/g, '');
    while (FILLER.test(text)) text = text.replace(FILLER, '');
    return text.charAt(0).toUpperCase() + text.slice(1, 120);
}

function readNote(line: string, today: Date, history: CategoryHistory): Reading[] {
    const { text, dates } = liftDates(line, today);
    const clauses = splitPayments(text);
    let seen = 0;
    const dateOf = clauses.map((c) => {
        const marks = c.split(DATE_MARK).length - 1;
        const own = marks > 0 ? { date: dates[seen] } : null;
        seen += marks;
        return own;
    });
    // "lunch 250, auto 80 yesterday": one date may cover them all, or not.
    const shared = clauses.length > 1 && dates.length === 1;

    return clauses.map((clause, i) => {
        const amounts = amountsIn(clause);
        const amount = amounts.length > 1 ? amounts.reduce((a, b) => (b.value > a.value ? b : a)) : amounts[0];
        const description = describe(clause, amount);
        const type = directionOf(clause);
        const categoryId = categoryOf(description, clause, type, history);
        const given = dateOf[i] ?? (shared ? { date: dates[0] } : null);
        return {
            amount: amount?.value ?? 0,
            type,
            description,
            categoryId,
            date: format(given?.date ?? today, 'yyyy-MM-dd'),
            sourceLine: clauses.length > 1 ? clause.replaceAll(DATE_MARK, ' ').replace(/\s+/g, ' ').trim() : line,
            sure: amounts.length === 1 && !!categoryId && !!description && !shared && given?.date !== null && !UNSURE.test(clause),
            categoryOnly: amounts.length === 1 && !categoryId && !!description && !shared && given?.date !== null && !UNSURE.test(clause),
        };
    });
}

/** Client-side, zero-cost first pass over pasted/typed text. If everything
 * resolves with high confidence, the caller should skip the AI parser
 * entirely: routine, repeat-merchant capture stays free and instant, and
 * works offline. Anything it isn't sure of is marked low. */
export function parseCaptureTextLocally(rawText: string, history: CategoryHistory): LocalParseResult {
    const lines = rawText
        .split(/\n+/)
        .map((l) => l.trim())
        .filter((l) => l && !/\botp\b/i.test(l));
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const readings = SMS.test(rawText)
        ? splitMessages(lines).map((l) => readMessage(l, today, history))
        : lines.flatMap((l) => readNote(l, today, history));

    const drafts = readings.map(({ sure, amount, type, description, categoryId, date, sourceLine }, index): DraftTransaction => ({
        amount, type, description, categoryId, date, sourceLine,
        key: `local-${index}-${Date.now()}`,
        confidence: sure ? 'high' : 'low',
        source: 'local',
        included: true,
    }));
    return {
        drafts,
        allHighConfidence: drafts.length > 0 && drafts.every((d) => d.confidence === 'high'),
        categoryOnly: readings.map((r) => r.categoryOnly),
    };
}
