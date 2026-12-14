/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useState, type ReactNode } from 'react';
import type { AppUser, AuthContextType } from '@/shared/context/auth/types';

const LOCAL_USER: AppUser = {
    id: 'local-user',
};

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user] = useState<AppUser | null>(LOCAL_USER);

    const signUp = async (): Promise<string | null> => null;
    const signIn = async (): Promise<string | null> => null;
    const sendPasswordReset = async (): Promise<string | null> => null;
    const updatePassword = async (): Promise<string | null> => null;
    const signOut = async () => {};

    return (
        <AuthContext.Provider
            value={{
                user,
                session: null,
                isLoading: false,
                isRecovery: false,
                signUp,
                signIn,
                sendPasswordReset,
                updatePassword,
                signOut,
            }}
        >
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth(): AuthContextType {
    const ctx = useContext(AuthContext);
    if (!ctx) throw new Error('useAuth must be used within AuthProvider');
    return ctx;
}
