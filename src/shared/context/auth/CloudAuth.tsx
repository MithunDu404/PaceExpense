/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { isAuthRetryableFetchError, type AuthError, type Session } from '@supabase/supabase-js';
import { SESSION_KEY, supabase } from '@/shared/lib/supabase';
import { savedCopy } from '@/shared/data/savedCopy';
import { NO_CONNECTION } from '@/shared/lib/network';
import { queryClient } from '@/shared/lib/queryClient';
import { setAiConfig } from '@/shared/ai/aiConfig';
import type { AppUser, AuthContextType, SignUpResult } from '@/shared/context/auth/types';

// Listened to from the start: it fires once, right after the link is read,
// which can be before the provider mounts.
let recoveryLinkUsed = false;
supabase.auth.onAuthStateChange(event => {
    if (event === 'PASSWORD_RECOVERY') recoveryLinkUsed = true;
});

/** Why an email link didn't work, as Supabase puts it in the address. */
function readLinkError(): string | null {
    const params = new URLSearchParams(window.location.hash.slice(1));
    if (!params.get('error_code') && !params.get('error_description')) return null;
    window.history.replaceState({}, '', window.location.pathname);
    return params.get('error_code') === 'otp_expired'
        ? 'That email link has expired or was already used. Ask for a new one.'
        : params.get('error_description') ?? 'That email link did not work. Ask for a new one.';
}
const linkError = readLinkError();

/** Whoever was signed in last time, so the app opens at once while the sign-in is renewed. */
function storedUser(): AppUser | null {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    try {
        const { user } = JSON.parse(raw) as Session;
        return { id: user.id, email: user.email };
    } catch (err) {
        console.warn('The saved sign-in is unreadable', err);
        return null;
    }
}

const plain = (error: AuthError | null): string | null => {
    if (!error) return null;
    if (isAuthRetryableFetchError(error)) return NO_CONNECTION;
    switch (error.code) {
        case 'invalid_credentials': return 'That email and password do not match.';
        case 'email_not_confirmed': return 'Confirm your email first: open the link we sent you, then sign in.';
        case 'signup_disabled': return 'New accounts are turned off.';
        case 'user_already_exists': return 'There is already an account with that email. Sign in instead.';
        case 'same_password': return 'That is your current password. Choose a different one.';
        case 'over_email_send_rate_limit': return 'Too many emails were sent. Wait a while, then try again.';
        case 'over_request_rate_limit': return 'Too many tries. Wait a few minutes, then try again.';
        default: return error.message;
    }
};

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState(storedUser);
    const [isLoading, setIsLoading] = useState(!user);
    const [isOffline, setIsOffline] = useState(false);
    const [isRecovery, setIsRecovery] = useState(recoveryLinkUsed);

    // Tokens refresh all the time; the user object changes only when the person does.
    const applySession = useCallback((session: Session | null) => {
        const next = session?.user ?? null;
        setUser(prev => {
            if (!next) return null;
            return prev?.id === next.id && prev.email === next.email ? prev : { id: next.id, email: next.email };
        });
        setIsOffline(false);
        setIsLoading(false);
    }, []);

    const checkSession = useCallback(() => supabase.auth.getSession().then(({ data, error }) => {
        // Without a connection an old token can't be renewed, which is not the same as being signed out.
        if (error && isAuthRetryableFetchError(error)) {
            setIsOffline(true);
            setIsLoading(false);
            return;
        }
        if (error) console.error('The saved sign-in is no longer valid:', error.message);
        applySession(data.session);
    }), [applySession]);

    useEffect(() => {
        const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
            // checkSession reads the first session, and can tell offline from signed out.
            if (event === 'INITIAL_SESSION') return;
            if (event === 'PASSWORD_RECOVERY') setIsRecovery(true);
            if (event === 'SIGNED_OUT') {
                // Drop the signed-out user's cached finances and chat so they
                // don't linger in memory on a shared device.
                queryClient.clear();
                savedCopy.clear().catch(err => console.error('Could not remove the copy on this device:', err));
                recoveryLinkUsed = false;
                setIsRecovery(false);
            }
            applySession(session);
        });
        void checkSession();
        // Renewing a token with a bad connection retries for half a minute; say so well before that.
        const slow = setTimeout(() => setIsLoading(loading => {
            if (loading) setIsOffline(true);
            return false;
        }), 8000);
        return () => {
            clearTimeout(slow);
            subscription.unsubscribe();
        };
    }, [applySession, checkSession]);

    useEffect(() => {
        if (!isOffline) return;
        const retry = () => void checkSession();
        window.addEventListener('online', retry);
        return () => window.removeEventListener('online', retry);
    }, [isOffline, checkSession]);

    const signUp = async (email: string, password: string): Promise<SignUpResult> => {
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } });
        if (error) return { status: 'error', message: plain(error) ?? error.message };
        if (data.session) return { status: 'signed-in' };
        // Supabase hides that an email is taken by returning a user with no identities.
        if (data.user?.identities?.length === 0) return { status: 'error', message: 'There is already an account with that email. Sign in instead.' };
        return { status: 'confirm-email' };
    };

    const signIn = async (email: string, password: string): Promise<string | null> => {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        return plain(error);
    };

    const sendPasswordReset = async (email: string): Promise<string | null> => {
        const redirectTo = `${window.location.origin}/?type=recovery`;
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
        return plain(error);
    };

    const updatePassword = async (newPassword: string): Promise<string | null> => {
        const { error } = await supabase.auth.updateUser({ password: newPassword });
        return plain(error);
    };

    const endRecovery = () => {
        recoveryLinkUsed = false;
        setIsRecovery(false);
    };

    // This device only: signing out on the laptop must not sign the phone out.
    const signOut = async () => {
        const { error } = await supabase.auth.signOut({ scope: 'local' });
        // The next person on this device must not use this one's keys.
        setAiConfig({ openrouterKey: '', deepgramKey: '' });
        return plain(error);
    };

    return (
        <AuthContext.Provider value={{ user, isLoading, isOffline, retry: checkSession, linkError, isRecovery, endRecovery, signUp, signIn, sendPasswordReset, updatePassword, signOut }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth(): AuthContextType {
    const ctx = useContext(AuthContext);
    if (!ctx) throw new Error('useAuth must be used within AuthProvider');
    return ctx;
}
