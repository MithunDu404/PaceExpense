/* eslint-disable react-refresh/only-export-components */
import { AuthProvider as ImplementationAuthProvider, useAuth as useImplementationAuth } from '@auth-impl';

export const AuthProvider = ImplementationAuthProvider;
export const useAuth = useImplementationAuth;
export type { AppUser, AppSession, AuthContextType } from '@/shared/context/auth/types';
