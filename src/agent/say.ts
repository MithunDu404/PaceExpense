type Row = Record<string, unknown>;

const isRow = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v);
const empty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

/** On one line, so nothing typed into an entry can pass for another line of the reply. */
const plain = (v: unknown): string => (empty(v) ? '' : Array.isArray(v) ? v.map(plain).join(', ') : String(v).replace(/\s+/g, ' '));

function table(name: string, rows: Row[]): string[] {
    const columns = [...new Set(rows.flatMap(Object.keys))];
    return [
        `${name} (${columns.join(' | ')}):`,
        ...rows.map(r => columns.map(c => plain(r[c]).replaceAll('|', '/')).join(' | ').replace(/[\s|]+$/, '')),
    ];
}

/** A reply as short text: column names are said once instead of on every row,
 * which costs the model about half the tokens of JSON. */
export function say(reply: object): string {
    return Object.entries(reply).filter(([, v]) => !empty(v)).flatMap(([name, v]) => {
        if (Array.isArray(v)) return v.every(isRow) ? table(name, v) : [`${name}: ${v.map(plain).join('; ')}`];
        if (isRow(v)) return [`${name}: ${Object.entries(v).filter(([, x]) => !empty(x)).map(([k, x]) => `${k} ${plain(x)}`).join(', ')}`];
        return [`${name}: ${plain(v)}`];
    }).join('\n');
}
