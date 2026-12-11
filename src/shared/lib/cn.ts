type ClassValue = string | number | null | undefined | false | ClassValue[];

function flatten(value: ClassValue, out: string[]) {
    if (!value && value !== 0) return;
    if (Array.isArray(value)) {
        value.forEach(v => flatten(v, out));
        return;
    }
    out.push(String(value));
}

/** Tiny className joiner — filters falsy values, no dependency needed. */
export function cn(...values: ClassValue[]): string {
    const out: string[] = [];
    values.forEach(v => flatten(v, out));
    return out.join(' ');
}
