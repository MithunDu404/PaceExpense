// Amounts are stored as numeric(14,2) and arrive as JS numbers with at most
// two decimals. Arithmetic happens in integer minor units so repeated sums
// never pick up binary floating-point drift (0.1 + 0.2 !== 0.3).

const MINOR_PER_MAJOR = 100;

export function toMinor(amount: number): number {
    return Math.round(amount * MINOR_PER_MAJOR);
}

export function fromMinor(minor: number): number {
    return minor / MINOR_PER_MAJOR;
}

export function roundMoney(amount: number): number {
    return fromMinor(toMinor(amount));
}

export function sumMoney(amounts: Iterable<number>): number {
    let minor = 0;
    for (const amount of amounts) minor += toMinor(amount);
    return fromMinor(minor);
}

export function addMoney(a: number, b: number): number {
    return fromMinor(toMinor(a) + toMinor(b));
}

export function subtractMoney(a: number, b: number): number {
    return fromMinor(toMinor(a) - toMinor(b));
}
