export interface AppUser {
    id: string;
    email?: string;
}

export type SignUpResult =
    | { status: 'signed-in' }
    | { status: 'confirm-email' }
    | { status: 'error'; message: string };

export interface AuthContextType {
    user: AppUser | null;
    isLoading: boolean;
    /** There is a saved sign-in, but no connection to renew it with. */
    isOffline: boolean;
    retry: () => Promise<void>;
    /** Why the email link that opened the app didn't work, if one did and failed. */
    linkError: string | null;
    /** Signed in through a password-reset link, so a new password may be set. */
    isRecovery: boolean;
    /** The new password is set; go on to the app. */
    endRecovery: () => void;
    signUp: (email: string, password: string) => Promise<SignUpResult>;
    signIn: (email: string, password: string) => Promise<string | null>;
    sendPasswordReset: (email: string) => Promise<string | null>;
    updatePassword: (newPassword: string) => Promise<string | null>;
    /** Signs out this device only. Resolves to what went wrong, if anything. */
    signOut: () => Promise<string | null>;
}
