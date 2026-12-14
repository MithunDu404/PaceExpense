export interface CurrencyOption {
    code: string;
    symbol: string;
    name: string;
    locale: string;
}

export const CURRENCIES: CurrencyOption[] = [
    { code: 'INR', symbol: '₹', name: 'Indian Rupee', locale: 'en-IN' },
    { code: 'USD', symbol: '$', name: 'US Dollar', locale: 'en-US' },
    { code: 'EUR', symbol: '€', name: 'Euro', locale: 'de-DE' },
    { code: 'GBP', symbol: '£', name: 'British Pound', locale: 'en-GB' },
    { code: 'JPY', symbol: '¥', name: 'Japanese Yen', locale: 'ja-JP' },
    { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', locale: 'en-AU' },
    { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar', locale: 'en-CA' },
    { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', locale: 'en-SG' },
];

export function localeForCurrency(code: string): string {
    return CURRENCIES.find(c => c.code === code)?.locale ?? 'en-US';
}

// Making a formatter costs far more than using one, and a screen shows dozens of amounts.
const formatters = new Map<string, Intl.NumberFormat>();

function formatterFor(currency: string): Intl.NumberFormat {
    let formatter = formatters.get(currency);
    if (!formatter) {
        formatter = new Intl.NumberFormat(localeForCurrency(currency), { style: 'currency', currency, currencyDisplay: 'narrowSymbol' });
        formatters.set(currency, formatter);
    }
    return formatter;
}

export interface MoneyParts {
    /** "−" (U+2212) for negatives, "+" when a sign is requested for positives, else "". */
    sign: string;
    symbol: string;
    /** Grouped whole units in the currency's locale, e.g. "1,24,850" for INR. */
    whole: string;
    /** Decimal separator plus minor units, e.g. ".50"; "" when the amount is whole and trimZero is set. */
    fraction: string;
}

/** Splits an amount into display parts so the symbol and minor units can be
 * typeset quieter than the whole units. Uses the currency's own locale, so INR
 * groups in lakhs and crores. */
export function formatMoneyParts(
    amount: number,
    currency: string,
    options: { signed?: boolean; trimZero?: boolean } = {},
): MoneyParts {
    const parts = formatterFor(currency).formatToParts(Math.abs(amount));
    let symbol = '';
    let whole = '';
    let fraction = '';
    for (const part of parts) {
        if (part.type === 'currency') symbol = part.value;
        else if (part.type === 'integer' || part.type === 'group') whole += part.value;
        else if (part.type === 'decimal' || part.type === 'fraction') fraction += part.value;
    }
    if (options.trimZero && /^\D0+$/.test(fraction)) fraction = '';
    const sign = amount < 0 ? '−' : options.signed && amount > 0 ? '+' : '';
    return { sign, symbol, whole, fraction };
}

/** A whole percentage with a true minus, e.g. "−12%". */
export const formatPercent = (n: number) => `${n < 0 ? '−' : ''}${Math.abs(Math.round(n))}%`;
