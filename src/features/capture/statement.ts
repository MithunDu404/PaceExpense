import { format, isValid, parse } from 'date-fns';

/** Splits CSV text into rows, handling quoted fields, and picks the delimiter
 * (comma, semicolon or tab) that splits the first lines most consistently. */
export function parseCsv(text: string): string[][] {
    const sample = text.split(/\r?\n/).slice(0, 20);
    const delimiter = [',', ';', '\t'].map(d => ({ d, n: sample.reduce((sum, line) => sum + line.split(d).length - 1, 0) }))
        .sort((a, b) => b.n - a.n)[0].d;
    const rows: string[][] = [];
    let row: string[] = [];
    let field = '';
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (quoted) {
            if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; } else if (ch === '"') quoted = false;
            else field += ch;
        } else if (ch === '"') quoted = true;
        else if (ch === delimiter) { row.push(field.trim()); field = ''; }
        else if (ch === '\n' || ch === '\r') {
            if (ch === '\r' && text[i + 1] === '\n') i++;
            row.push(field.trim());
            if (row.some(c => c !== '')) rows.push(row);
            row = [];
            field = '';
        } else field += ch;
    }
    row.push(field.trim());
    if (row.some(c => c !== '')) rows.push(row);
    return rows;
}

export interface ColumnMap {
    headerRow: number;
    date: number;
    description: number;
    amount: number | null;
    debit: number | null;
    credit: number | null;
    /** A column saying "Dr"/"Cr" (or Debit/Credit) next to a single amount. */
    drCr: number | null;
}

const HEADERS = {
    date: /^(txn\.?|tran\.?|transaction|posting|value|booking)?\s*date$|^date\b/i,
    valueDate: /^value\s*date$/i,
    description: /narration|description|particulars|details|remarks|merchant|payee|^transaction$/i,
    debit: /withdrawal|debit|^dr\.?$|paid\s*out|money\s*out/i,
    credit: /deposit|credit|^cr\.?$|paid\s*in|money\s*in/i,
    amount: /^(transaction\s*)?amount|^amt\b|amount\s*\(/i,
    drCr: /^(dr\s*\/\s*cr|cr\s*\/\s*dr|debit\s*\/\s*credit|type|txn\s*type)$/i,
};

/** Finds the header row and columns by their names, the way most Indian and
 * international bank exports label them. Null when it can't tell. */
export function guessColumns(rows: string[][]): ColumnMap | null {
    for (let r = 0; r < Math.min(rows.length, 40); r++) {
        const cells = rows[r].map(c => c.trim());
        const find = (re: RegExp, skip: number[] = []) => cells.findIndex((c, i) => !skip.includes(i) && re.test(c));
        const dates = cells.map((c, i) => (HEADERS.date.test(c) ? i : -1)).filter(i => i >= 0);
        const date = dates.find(i => !HEADERS.valueDate.test(cells[i])) ?? dates[0];
        if (date === undefined) continue;
        const description = find(HEADERS.description);
        if (description === -1) continue;
        const drCr = find(HEADERS.drCr);
        const debit = find(HEADERS.debit, [description, drCr]);
        const credit = find(HEADERS.credit, [description, debit, drCr]);
        const amount = find(HEADERS.amount, [debit, credit]);
        if (debit === -1 && credit === -1 && amount === -1) continue;
        const or = (i: number) => (i === -1 ? null : i);
        return { headerRow: r, date, description, amount: debit !== -1 || credit !== -1 ? null : or(amount), debit: or(debit), credit: or(credit), drCr: or(drCr) };
    }
    return null;
}

const DATE_FORMATS = ['dd/MM/yyyy', 'dd/MM/yy', 'dd-MM-yyyy', 'dd-MM-yy', 'dd.MM.yyyy', 'yyyy-MM-dd', 'dd MMM yyyy', 'dd MMM, yyyy', 'dd-MMM-yyyy', 'dd-MMM-yy', 'dd MMM yy', 'd MMM yyyy', 'MMM d, yyyy', 'MM/dd/yyyy', 'yyyy/MM/dd'];

/** The date format that reads the most of these values, day-first winning
 * ties (03/04 is 3 April in India). */
export function pickDateFormat(values: string[]): string | null {
    const reference = new Date(2000, 0, 1);
    const sample = values.map(v => v.trim().split(/\s+\d{1,2}:\d{2}/)[0]).filter(Boolean).slice(0, 60);
    let best: { f: string; n: number } | null = null;
    for (const f of DATE_FORMATS) {
        const n = sample.filter(v => isValid(parse(v, f, reference)) && parse(v, f, reference).getFullYear() > 1990).length;
        if (n > 0 && (!best || n > best.n)) best = { f, n };
    }
    return best?.f ?? null;
}

/** Whether a file writes 1.234,56 for what others write 1,234.56: more amounts end in a comma
 * and one or two digits than in a point and one or two. */
function usesDecimalComma(amounts: string[]): boolean {
    const ending = (mark: RegExp) => amounts.filter(a => mark.test(a)).length;
    return ending(/,\d{1,2}\D*$/) > ending(/\.\d{1,2}\D*$/);
}

/** "1,234.50", "(500)", "-80", "450 Dr", "₹ 99" → a signed number; null if blank. */
export function parseAmount(raw: string, decimalComma = false): number | null {
    const s = raw.trim();
    if (!s || s === '-') return null;
    const negative = /^\(.*\)$/.test(s) || /^-|-$/.test(s) || /\bdr\.?$/i.test(s);
    const plain = decimalComma ? s.replace(/\./g, '').replace(',', '.') : s;
    const digits = plain.replace(/rs\.?/i, '').replace(/[^\d.]/g, '');
    if (!digits || Number.isNaN(Number(digits))) return null;
    const n = Number(digits);
    return negative ? -n : n;
}

export interface StatementEntry {
    date: string;
    description: string;
    amount: number;
    type: 'income' | 'expense';
    line: string;
}

const MARK = /\b[cd]r\.?\s*$/i;
const REFUND = /\b(refund|reversal|cashback|payment (received|thank you))\b/i;
const EARNED = /\b(salary|interest credited)\b/i;

/** Whether one signed amount column follows a bank (spending is negative) or a
 * card (purchases are plain, and bill payments and refunds are negative).
 * Rows that are clearly money in decide; without one, spending is whichever
 * sign is more common. No minus at all is a card. */
function bankSigns(body: string[][], amount: number, description: number, decimalComma: boolean): boolean {
    const rows = body
        .filter(r => !MARK.test(r[amount] ?? ''))
        .map(r => ({ value: parseAmount(r[amount] ?? '', decimalComma) ?? 0, text: r[description] ?? '' }));
    const negative = rows.filter(r => r.value < 0);
    if (negative.length === 0) return false;
    const positive = rows.filter(r => r.value > 0);
    const votes = positive.filter(r => REFUND.test(r.text) || EARNED.test(r.text)).length - negative.filter(r => REFUND.test(r.text)).length;
    return votes !== 0 ? votes > 0 : negative.length >= positive.length;
}

/** Every row below the header that has a readable date and an amount. Rows
 * without either (opening balance, page totals, footers) are counted as skipped. */
export function readStatement(rows: string[][], map: ColumnMap): { entries: StatementEntry[]; skipped: number; dateFormat: string | null } {
    const body = rows.slice(map.headerRow + 1);
    const dateFormat = pickDateFormat(body.map(r => r[map.date] ?? ''));
    const entries: StatementEntry[] = [];
    let skipped = 0;
    const decimalComma = usesDecimalComma(body.flatMap(r => [map.amount, map.debit, map.credit].flatMap(c => (c !== null && r[c]) || [])));
    const spendIsNegative = map.amount !== null && bankSigns(body, map.amount, map.description, decimalComma);
    const reference = new Date(2000, 0, 1);
    for (const r of body) {
        const rawDate = (r[map.date] ?? '').trim().split(/\s+\d{1,2}:\d{2}/)[0];
        const date = dateFormat ? parse(rawDate, dateFormat, reference) : null;
        if (!date || !isValid(date)) { skipped++; continue; }

        let amount: number | null = null;
        let type: 'income' | 'expense' = 'expense';
        const debit = map.debit !== null ? parseAmount(r[map.debit] ?? '', decimalComma) : null;
        const credit = map.credit !== null ? parseAmount(r[map.credit] ?? '', decimalComma) : null;
        if (debit !== null && debit !== 0) { amount = Math.abs(debit); type = 'expense'; }
        else if (credit !== null && credit !== 0) { amount = Math.abs(credit); type = 'income'; }
        else if (map.amount !== null) {
            const value = parseAmount(r[map.amount] ?? '', decimalComma);
            if (value !== null && value !== 0) {
                amount = Math.abs(value);
                const flag = map.drCr !== null && r[map.drCr]?.trim() ? r[map.drCr].trim() : (r[map.amount].match(MARK)?.[0] ?? '');
                const back = flag ? /^c/i.test(flag) : spendIsNegative === value > 0;
                type = back ? 'income' : 'expense';
            }
        }
        if (amount === null) { skipped++; continue; }

        const description = (r[map.description] ?? '').replace(/\s+/g, ' ').trim() || 'Statement entry';
        entries.push({ date: format(date, 'yyyy-MM-dd'), description, amount, type, line: r.join(' | ').slice(0, 200) });
    }
    return { entries, skipped, dateFormat };
}
