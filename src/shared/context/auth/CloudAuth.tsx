/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/shared/lib/supabase';
import { queryClient } from '@/shared/lib/queryClient';
import { setAiConfig } from '@/shared/ai/aiConfig';
import type { AppUser, AuthContextType } from '@/shared/context/auth/types';

// Listened to from the start: it fires once, right after the link is read,
// which can be before the provider mounts.
let recoveryLinkUsed = false;
supabase.auth.onAuthStateChange(event => {
    if (event === 'PASSWORD_RECOVERY') recoveryLinkUsed = true;
});

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<AppUser | null>(null);
    const [session, setSession] = useState<Session | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isRecovery, setIsRecovery] = useState(recoveryLinkUsed);
    const initialCheckDone = useRef(false);

    useEffect(() => {
        let mounted = true;

        // Safety timeout — never stay stuck on loading for more than 8 seconds
        const safetyTimer = setTimeout(() => {
            if (mounted && !initialCheckDone.current) {
                console.warn('Auth session check timed out — forcing load complete');
                initialCheckDone.current = true;
                setUser(null);
                setSession(null);
                setIsLoading(false);
            }
        }, 8000);

        // Get initial session
        supabase.auth.getSession().then(({ data: { session }, error }) => {
            if (!mounted) return;

            if (error) {
                // Token is invalid/expired — clear it and sign out
                console.error('Session check failed, signing out:', error.message);
                supabase.auth.signOut();
                setSession(null);
                setUser(null);
            } else {
                setSession(session);
                setUser((session?.user as User | undefined) ? { id: session!.user.id, email: session!.user.email } : null);
            }
            initialCheckDone.current = true;
            setIsLoading(false);
        }).catch((err) => {
            // Network error or other unexpected failure
            if (!mounted) return;
            console.error('Unexpected auth error:', err);
            initialCheckDone.current = true;
            setSession(null);
            setUser(null);
            setIsLoading(false);
        });

        // Listen to auth state changes (only after initial check is done)
        const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
            if (!mounted) return;
            if (event === 'PASSWORD_RECOVERY') setIsRecovery(true);

            // Skip events fired before our initial getSession completes
            // to avoid race conditions / duplicate state updates
            if (!initialCheckDone.current) return;

            if (event === 'SIGNED_OUT') {
                // Drop the signed-out user's cached finances and chat so they
                // don't linger in memory on a shared device.
                queryClient.clear();
                recoveryLinkUsed = false;
                setIsRecovery(false);
                setSession(null);
                setUser(null);
                setIsLoading(false);
                return;
            }

            setSession(session);
            setUser((session?.user as User | undefined) ? { id: session!.user.id, email: session!.user.email } : null);
            setIsLoading(false);
        });

        return () => {
            mounted = false;
            clearTimeout(safetyTimer);
            subscription.unsubscribe();
        };
    }, []);

    const signUp = async (email: string, password: string): Promise<string | null> => {
        const { error } = await supabase.auth.signUp({ email, password });
        return error?.message ?? null;
    };

    const signIn = async (email: string, password: string): Promise<string | null> => {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        return error?.message ?? null;
    };

    const sendPasswordReset = async (email: string): Promise<string | null> => {
        const redirectTo = `${window.location.origin}/?type=recovery`;
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
        return error?.message ?? null;
    };

    const updatePassword = async (newPassword: string): Promise<string | null> => {
        const { error } = await supabase.auth.updateUser({ password: newPassword });
        return error?.message ?? null;
    };

    const signOut = async () => {
        await supabase.auth.signOut();
        // The next person on this device must not use this one's keys.
        setAiConfig({ openrouterKey: '', deepgramKey: '' });
    };

    return (
        <AuthContext.Provider value={{ user, session, isLoading, isRecovery, signUp, signIn, sendPasswordReset, updatePassword, signOut }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth(): AuthContextType {
    const ctx = useContext(AuthContext);
    if (!ctx) throw new Error('useAuth must be used within AuthProvider');
    return ctx;
}
