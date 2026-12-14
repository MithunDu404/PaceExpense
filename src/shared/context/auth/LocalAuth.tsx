/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useState, type ReactNode } from 'react';
import type { AppUser, AuthContextType } from '@/shared/context/auth/types';

const LOCAL_USER: AppUser = {
    id: 'local-user',
};

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user] = useState<AppUser | null>(LOCAL_USER);

    return (
        <AuthContext.Provider
            value={{
                user,
                isLoading: false,
                isOffline: false,
                retry: async () => {},
                signUp: async () => ({ status: 'ok' }),
                signIn: async () => ({ status: 'ok' }),
                confirmEmail: async () => ({ status: 'ok' }),
                sendConfirmCode: async () => null,
                sendResetCode: async () => null,
                resetPassword: async () => null,
                changePassword: async () => null,
                signOut: async () => null,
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
