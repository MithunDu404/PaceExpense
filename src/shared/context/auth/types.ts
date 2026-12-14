export interface AppUser {
    id: string;
    email?: string;
}

/** Done, or not and why. `needs-code`: a code was emailed, for confirmEmail. */
export type AuthResult =
    | { status: 'ok' }
    | { status: 'needs-code' }
    | { status: 'error'; message: string };

export interface AuthContextType {
    user: AppUser | null;
    isLoading: boolean;
    /** There is a saved sign-in, but no connection to check it with. */
    isOffline: boolean;
    retry: () => Promise<void>;
    signUp: (email: string, password: string) => Promise<AuthResult>;
    signIn: (email: string, password: string) => Promise<AuthResult>;
    /** Finishes a new account with the code from the email, and signs in. */
    confirmEmail: (email: string, password: string, code: string) => Promise<AuthResult>;
    /** These resolve to what went wrong, if anything. */
    sendConfirmCode: (email: string) => Promise<string | null>;
    sendResetCode: (email: string) => Promise<string | null>;
    /** Sets a new password with the code from the email, and signs in. */
    resetPassword: (email: string, code: string, password: string) => Promise<string | null>;
    changePassword: (current: string, next: string) => Promise<string | null>;
    /** Signs out this device only. */
    signOut: () => Promise<string | null>;
}
