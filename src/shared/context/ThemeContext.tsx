/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useEffect, useState, useCallback, useMemo, type ReactNode } from 'react';

export type ThemePreference = 'light' | 'dark' | 'system';
type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'pace-theme';

interface ThemeContextType {
    /** What the user picked: 'system' means "follow the OS". */
    preference: ThemePreference;
    /** What's actually painted right now. */
    resolvedTheme: ResolvedTheme;
    setPreference: (pref: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextType | null>(null);

function readStoredPreference(): ThemePreference {
    if (typeof window === 'undefined') return 'system';
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return stored === 'light' || stored === 'dark' ? stored : 'system';
}

function systemPrefersDark() {
    return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function applyTheme(pref: ThemePreference) {
    const root = document.documentElement;
    if (pref === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', pref);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
    const [preference, setPreferenceState] = useState<ThemePreference>(readStoredPreference);
    const [systemDark, setSystemDark] = useState(systemPrefersDark);

    useEffect(() => {
        const mql = window.matchMedia('(prefers-color-scheme: dark)');
        const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
        mql.addEventListener('change', onChange);
        return () => mql.removeEventListener('change', onChange);
    }, []);

    const resolvedTheme: ResolvedTheme = preference === 'system' ? (systemDark ? 'dark' : 'light') : preference;

    useEffect(() => applyTheme(preference), [preference]);

    // The browser's own bar, in the colour of --color-canvas (tokens.css).
    useEffect(() => {
        document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolvedTheme === 'dark' ? '#101214' : '#f0ede7');
    }, [resolvedTheme]);

    // The whole page cross-fades between themes in one view transition, instead of
    // every surface repainting on its own; reduced motion and older browsers switch instantly.
    const setPreference = useCallback((pref: ThemePreference) => {
        if (pref === 'system') {
            window.localStorage.removeItem(STORAGE_KEY);
        } else {
            window.localStorage.setItem(STORAGE_KEY, pref);
        }
        const swap = () => {
            applyTheme(pref);
            setPreferenceState(pref);
        };
        if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) swap();
        else document.startViewTransition(swap);
    }, []);

    const value = useMemo(() => ({ preference, resolvedTheme, setPreference }), [preference, resolvedTheme, setPreference]);

    return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
    const ctx = useContext(ThemeContext);
    if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
    return ctx;
}
