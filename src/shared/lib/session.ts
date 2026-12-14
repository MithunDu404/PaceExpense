import { NO_CONNECTION } from '@/shared/lib/network';
import type { AppUser } from '@/shared/context/auth/types';

// Signing in with Neon Auth, which runs Better Auth. The sign-in itself is a cookie no
// script can read; from it comes a token for the data, good for a quarter of an hour.
// Both go through this site's own address, /api (see vercel.json and server/auth.ts).

export class AuthError extends Error {
    code: string;
    constructor(message: string, code: string, options?: ErrorOptions) {
        super(message, options);
        this.name = 'AuthError';
        this.code = code;
    }
}

export const UNREACHABLE = 'UNREACHABLE';
const USER_KEY = 'pace-user';
const MINUTE_MS = 60_000;

/** One request to Neon Auth: a POST when there is a body. */
export async function authRequest(path: string, body?: Record<string, unknown>): Promise<Response> {
    let response: Response;
    try {
        response = await fetch(`/api/auth/${path}`, body && {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
    } catch (err) {
        throw new AuthError(NO_CONNECTION, UNREACHABLE, { cause: err });
    }
    if (response.ok) return response;
    const problem = await response.json().catch(() => ({})) as { code?: string; message?: string };
    if (response.status >= 500) throw new AuthError(problem.message ?? NO_CONNECTION, UNREACHABLE);
    throw new AuthError(problem.message ?? `The server answered ${response.status}.`, response.status === 429 ? 'TOO_MANY_REQUESTS' : problem.code ?? '');
}

/** Whoever was signed in last time, so the app opens at once while the sign-in is checked. */
export function storedUser(): AppUser | null {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    try {
        const { id, email } = JSON.parse(raw) as AppUser;
        return { id, email };
    } catch (err) {
        console.warn('The saved sign-in is unreadable', err);
        return null;
    }
}

let token: { value: string; until: number } | null = null;
let asking: Promise<AppUser | null> | null = null;
const listeners = new Set<(user: AppUser | null) => void>();

/** Tells who is signed in, each time that is checked or changes in another tab. */
export function onUser(listener: (user: AppUser | null) => void): () => void {
    const onStorage = (e: StorageEvent) => {
        if (e.key !== USER_KEY) return;
        token = null;
        listener(storedUser());
    };
    listeners.add(listener);
    window.addEventListener('storage', onStorage);
    return () => {
        listeners.delete(listener);
        window.removeEventListener('storage', onStorage);
    };
}

function setUser(user: AppUser | null) {
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
    else localStorage.removeItem(USER_KEY);
    listeners.forEach(l => l(user));
}

/** When a token runs out, counted from now because this device's clock may be wrong. */
function keep(jwt: string) {
    const { iat, exp } = JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { iat: number; exp: number };
    token = { value: jwt, until: Date.now() + (exp - iat) * 1000 - MINUTE_MS };
}

/** Asks the server who is signed in. Throws when it can't be reached, which is not the same as nobody. */
export function checkUser(): Promise<AppUser | null> {
    asking ??= (async () => {
        const response = await authRequest('get-session');
        const session = await response.json() as { user: { id: string; email: string } } | null;
        const jwt = response.headers.get('set-auth-jwt');
        if (session && !jwt) throw new AuthError('Neon Auth sent no token for the data.', '');
        token = null;
        if (jwt) keep(jwt);
        const user = session && { id: session.user.id, email: session.user.email };
        setUser(user);
        return user;
    })().finally(() => {
        asking = null;
    });
    return asking;
}

/** Finds out who just signed in. */
export async function signedIn(): Promise<void> {
    // A check already on its way was made before the sign-in.
    if (asking) await asking.catch(() => null);
    if (!await checkUser()) throw new AuthError('This browser blocked the sign-in cookie. Allow cookies for Pace, then try again.', 'NO_COOKIE');
}

export function dropToken() {
    token = null;
}

/** The token for the data, renewed when it is about to run out. */
export async function dataToken(): Promise<string> {
    if (!token || token.until < Date.now()) await checkUser();
    if (!token) throw new AuthError('You are signed out. Sign in again.', 'SIGNED_OUT');
    return token.value;
}

export async function signOutHere(): Promise<void> {
    await authRequest('sign-out', {});
    token = null;
    setUser(null);
}
