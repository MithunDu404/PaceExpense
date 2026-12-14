import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ME = { id: '11111111-1111-4111-8111-111111111111', email: 'a@b.co' };
const jwt = (n: number, seconds = 900) => `h.${btoa(JSON.stringify({ iat: 1000, exp: 1000 + seconds, n }))}.s`;

let answers: ((path: string, init: RequestInit) => Response | Promise<Response>);
let asked: { path: string; token: string | null }[];
let stored: Map<string, string>;

const session = (n: number, seconds?: number) => Response.json({ user: ME }, { headers: { 'set-auth-jwt': jwt(n, seconds) } });
const load = async () => ({ ...await import('@/shared/lib/neon'), ...await import('@/shared/lib/session') });

beforeEach(() => {
    vi.resetModules();
    asked = [];
    stored = new Map();
    vi.stubGlobal('localStorage', {
        getItem: (k: string) => stored.get(k) ?? null,
        setItem: (k: string, v: string) => void stored.set(k, v),
        removeItem: (k: string) => void stored.delete(k),
    });
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
        const path = url.replace('/api/', '');
        asked.push({ path, token: new Headers(init.headers).get('authorization') });
        return answers(path, init);
    });
});
afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe('reaching Neon', () => {
    it('asks who is signed in once, and reuses the token until it nears its end', async () => {
        vi.useFakeTimers({ now: 0 });
        let n = 0;
        answers = path => (path === 'auth/get-session' ? session(++n) : Response.json({ revision: 1 }));
        const { rpc } = await load();
        await Promise.all([rpc('my_data'), rpc('my_data')]);
        vi.setSystemTime(839_000);
        await rpc('my_data');
        vi.setSystemTime(841_000);
        await rpc('my_data');
        expect(asked.filter(a => a.path === 'auth/get-session')).toHaveLength(2);
        expect(asked.at(-1)!.token).toBe(`Bearer ${jwt(2)}`);
    });

    it('renews a refused token once, then reports', async () => {
        let n = 0;
        answers = (path, init) => {
            if (path === 'auth/get-session') return session(++n);
            return new Headers(init.headers).get('authorization') === `Bearer ${jwt(2)}` ? new Response(null, { status: 204 }) : Response.json({ message: 'JWT expired' }, { status: 401 });
        };
        const { remove } = await load();
        await remove('goals', { id: 'eq.1' });
        expect(asked.map(a => a.path)).toEqual(['auth/get-session', 'data/goals?id=eq.1', 'auth/get-session', 'data/goals?id=eq.1']);
        answers = path => (path === 'auth/get-session' ? session(9) : Response.json({ message: 'JWT expired' }, { status: 401 }));
        await expect(remove('goals', { id: 'eq.1' })).rejects.toThrow('JWT expired');
    });

    it('tells a server it can’t reach from being signed out', async () => {
        const seen: unknown[] = [];
        const { checkUser, onUser, rpc, storedUser, UNREACHABLE } = await load();
        onUser(user => seen.push(user));
        answers = () => session(1);
        await checkUser();
        expect(storedUser()).toEqual(ME);

        for (const down of [() => Promise.reject(new TypeError('Failed to fetch')), () => new Response('<html>', { status: 502 })]) {
            answers = down;
            await expect(checkUser()).rejects.toMatchObject({ code: UNREACHABLE });
        }
        expect(storedUser()).toEqual(ME);

        answers = path => (path === 'auth/get-session' ? Response.json(null) : Response.json({ message: 'no' }, { status: 401 }));
        await expect(rpc('my_data')).rejects.toThrow(/signed out/);
        expect(storedUser()).toBeNull();
        expect(seen).toEqual([ME, null]);
    });

    it('says what the database said', async () => {
        answers = path => (path === 'auth/get-session' ? session(1) : Response.json({ message: 'new row violates row-level security policy' }, { status: 403 }));
        const { save } = await load();
        await expect(save('budgets', { id: 1 })).rejects.toThrow('row-level security');
    });
});
