import { dataToken, dropToken } from '@/shared/lib/session';

// The database over HTTP: Neon's Data API, which speaks PostgREST. The rules in
// db/schema.sql decide what the signed-in user may touch.

type Row = Record<string, unknown>;

async function send(path: string, init: RequestInit): Promise<Response> {
    const ask = async () => fetch(`/api/data/${path}`, {
        ...init,
        headers: { ...init.headers, Authorization: `Bearer ${await dataToken()}` },
    });
    let response = await ask();
    if (response.status === 401) {
        dropToken();
        response = await ask();
    }
    if (response.ok) return response;
    const problem = await response.json().catch(() => ({})) as { message?: string };
    throw new Error(problem.message ?? `the server answered ${response.status}`);
}

const json = (body: unknown, prefer = 'return=minimal') => ({
    headers: { 'Content-Type': 'application/json', Prefer: prefer },
    body: JSON.stringify(body),
});

const matching = (query: Record<string, string>) => new URLSearchParams(query).toString();

export async function rpc<T>(name: string, args: Row = {}): Promise<T> {
    const text = await (await send(`rpc/${name}`, { method: 'POST', ...json(args) })).text();
    return (text ? JSON.parse(text) : undefined) as T;
}

/** Rows that match a PostgREST query, like `{ select: 'id,name', order: 'created_at' }`. */
export async function select<T>(table: string, query: Record<string, string>): Promise<T[]> {
    return (await send(`${table}?${matching(query)}`, {})).json();
}

/** Adds rows, or replaces (or with `keep`, leaves) those that are already there. All or none. */
export async function save(table: string, rows: Row | Row[], existing: 'replace' | 'keep' = 'replace'): Promise<void> {
    const resolution = existing === 'replace' ? 'merge-duplicates' : 'ignore-duplicates';
    await send(table, { method: 'POST', ...json(rows, `resolution=${resolution},return=minimal`) });
}

/** Changes the rows that match and returns their ids: none when they are gone. */
export async function change(table: string, query: Record<string, string>, patch: Row): Promise<{ id: string }[]> {
    return (await send(`${table}?${matching({ ...query, select: 'id' })}`, { method: 'PATCH', ...json(patch, 'return=representation') })).json();
}

export async function remove(table: string, query: Record<string, string>): Promise<void> {
    await send(`${table}?${matching(query)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
}
