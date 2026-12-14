export interface AppUser {
    id: string;
    email?: string;
}

export interface AppSession {
    access_token?: string;
    user?: AppUser;
}

export interface AuthContextType {
    user: AppUser | null;
    session: AppSession | null;
    isLoading: boolean;
    /** Signed in through a password-reset link, so a new password may be set. */
    isRecovery: boolean;
    signUp: (email: string, password: string) => Promise<string | null>;
    signIn: (email: string, password: string) => Promise<string | null>;
    sendPasswordReset: (email: string) => Promise<string | null>;
    updatePassword: (newPassword: string) => Promise<string | null>;
    signOut: () => Promise<void>;
}
