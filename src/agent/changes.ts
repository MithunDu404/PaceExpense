import type { Change, Json, UserData } from '@/agent/contract';

function rowIn(data: UserData, { table, id }: Change): Json | null {
    if (table === 'settings') return data.settings;
    if (table !== 'transactions') return data[table].find(r => r.id === id) ?? null;
    const at = data.transactions.id.indexOf(id);
    return at < 0 ? null : Object.fromEntries(Object.entries(data.transactions).map(([field, values]) => [field, values[at]]));
}

/** Cuts each change to the fields it alters, with what they held in the data it was worked out
 * from, so two changes at the same moment can't undo each other. */
export function onlyChanged(changes: Change[], data: UserData): Change[] {
    return changes.map(change => {
        const row = rowIn(data, change);
        if (!row) return change;
        if (!change.after) return { ...change, was: {} };
        const altered = Object.entries(change.after).filter(([field, value]) => JSON.stringify(value ?? null) !== JSON.stringify(row[field] ?? null));
        return {
            ...change,
            after: Object.fromEntries(altered),
            was: Object.fromEntries(altered.filter(([field]) => field !== 'updated_at').map(([field]) => [field, row[field] ?? null])),
        };
    });
}
