/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { AuthError, authRequest, checkUser, onUser, signedIn, signOutHere, storedUser, UNREACHABLE } from '@/shared/lib/session';
import { savedCopy } from '@/shared/data/savedCopy';
import { queryClient } from '@/shared/lib/queryClient';
import { setAiConfig } from '@/shared/ai/aiConfig';
import type { AuthContextType, AuthResult } from '@/shared/context/auth/types';

const WORDS: Record<string, string> = {
    INVALID_EMAIL_OR_PASSWORD: 'That email and password do not match.',
    EMAIL_PASSWORD_SIGN_UP_DISABLED: 'New accounts are turned off.',
    USER_ALREADY_EXISTS: 'There is already an account with that email. Sign in instead.',
    USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'There is already an account with that email. Sign in instead.',
    INVALID_PASSWORD: 'That is not your current password.',
    INVALID_OTP: 'That code is not right. Check the newest email.',
    OTP_EXPIRED: 'That code has expired. Ask for a new one.',
    TOO_MANY_ATTEMPTS: 'Too many wrong codes. Ask for a new one.',
    // The same answer a wrong code gets, so nobody learns who has an account.
    USER_NOT_FOUND: 'That code is not right. Check the newest email.',
    TOO_MANY_REQUESTS: 'Too many tries. Wait a few minutes, then try again.',
    INVALID_ORIGIN: 'Neon does not know this address yet. Add it to the trusted domains in Neon’s Auth settings.',
};

const problemOf = (err: unknown) => {
    if (err instanceof AuthError) return WORDS[err.code] ?? err.message;
    console.error('Signing in failed', err);
    return err instanceof Error ? err.message : String(err);
};

/** What went wrong, or null. */
const attempt = async (work: () => Promise<unknown>): Promise<string | null> => {
    try {
        await work();
        return null;
    } catch (err) {
        return problemOf(err);
    }
};

async function signIn(email: string, password: string): Promise<AuthResult> {
    try {
        await authRequest('sign-in/email', { email, password });
        await signedIn();
        return { status: 'ok' };
    } catch (err) {
        if (err instanceof AuthError && err.code === 'EMAIL_NOT_VERIFIED') return { status: 'needs-code' };
        return { status: 'error', message: problemOf(err) };
    }
}

async function signUp(email: string, password: string): Promise<AuthResult> {
    try {
        const response = await authRequest('sign-up/email', { email, password, name: email.split('@')[0] });
        const { token } = await response.json() as { token: string | null };
        // No session yet means the address has to be confirmed first.
        if (!token) return { status: 'needs-code' };
        await signedIn();
        return { status: 'ok' };
    } catch (err) {
        return { status: 'error', message: problemOf(err) };
    }
}

const confirmEmail = async (email: string, password: string, code: string): Promise<AuthResult> => {
    const problem = await attempt(() => authRequest('email-otp/verify-email', { email, otp: code }));
    return problem ? { status: 'error', message: problem } : signIn(email, password);
};

const sendConfirmCode = (email: string) => attempt(() => authRequest('email-otp/send-verification-otp', { email, type: 'email-verification' }));
const sendResetCode = (email: string) => attempt(() => authRequest('email-otp/request-password-reset', { email }));

const resetPassword = (email: string, code: string, password: string) => attempt(async () => {
    await authRequest('email-otp/reset-password', { email, otp: code, password });
    await authRequest('sign-in/email', { email, password });
    await signedIn();
});

const changePassword = (current: string, next: string) => attempt(() => authRequest('change-password', { currentPassword: current, newPassword: next }));

// This device only: signing out on the laptop must not sign the phone out.
const signOut = async () => {
    const problem = await attempt(signOutHere);
    // The next person on this device must not use this one's keys.
    if (!problem) setAiConfig({ openrouterKey: '', deepgramKey: '', geminiKey: '' });
    return problem;
};

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState(storedUser);
    const [isLoading, setIsLoading] = useState(!user);
    const [isOffline, setIsOffline] = useState(false);

    const retry = useCallback(() => checkUser().then(() => undefined, err => {
        // Not reaching the server is not the same as being signed out.
        if (!(err instanceof AuthError && err.code === UNREACHABLE)) console.error('Could not check the sign-in:', err);
        setIsOffline(true);
        setIsLoading(false);
    }), []);

    useEffect(() => {
        const stop = onUser(next => {
            if (!next) {
                // Drop the signed-out user's cached finances and chat so they
                // don't linger in memory on a shared device.
                queryClient.clear();
                savedCopy.clear().catch(err => console.error('Could not remove the copy on this device:', err));
            }
            // Checked all the time; the user object changes only when the person does.
            setUser(prev => (next && prev?.id === next.id && prev.email === next.email ? prev : next));
            setIsOffline(false);
            setIsLoading(false);
        });
        void retry();
        // Say so well before a bad connection gives up by itself.
        const slow = setTimeout(() => setIsLoading(loading => {
            if (loading) setIsOffline(true);
            return false;
        }), 8000);
        return () => {
            clearTimeout(slow);
            stop();
        };
    }, [retry]);

    useEffect(() => {
        if (!isOffline) return;
        const again = () => void retry();
        window.addEventListener('online', again);
        return () => window.removeEventListener('online', again);
    }, [isOffline, retry]);

    return (
        <AuthContext.Provider value={{ user, isLoading, isOffline, retry, signUp, signIn, confirmEmail, sendConfirmCode, sendResetCode, resetPassword, changePassword, signOut }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth(): AuthContextType {
    const ctx = useContext(AuthContext);
    if (!ctx) throw new Error('useAuth must be used within AuthProvider');
    return ctx;
}
