import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from 'react';
import {
    House, ArrowLeftRight, Target, ChartNoAxesColumn, Tags, Settings, LogOut, Loader2,
    LockKeyhole, LockKeyholeOpen, Plus, Sun, Moon, Monitor, AlertTriangle, Eye, EyeOff, MessageCircle, type LucideIcon,
} from 'lucide-react';
import { NavLink } from '@/app/NavLink';
import { SheetGuard } from '@/app/CrashScreen';
import { useAuth } from '@/shared/context/AuthContext';
import { useApp } from '@/shared/context/AppContext';
import { useTheme, type ThemePreference } from '@/shared/context/ThemeContext';
import { FEATURES } from '@/shared/lib/mode';
import { cn } from '@/shared/lib/cn';
import { whenIdle } from '@/shared/lib/idle';
import { IncomePinModal } from '@/features/settings/IncomePinModal';
import { AddSheet } from '@/features/capture/AddSheet';
import type { CaptureStart } from '@/features/capture/QuickCapture';
import { preloadPages } from '@/app/pages';
import { AddEntryProvider } from '@/shared/context/AddEntryContext';
import { AskProvider } from '@/shared/context/AskContext';
import { useAiReady } from '@/shared/ai/aiConfig';
import { Sheet } from '@/shared/ui/Sheet';
import { Segmented } from '@/shared/ui/Segmented';
import { PageSkeleton } from '@/shared/ui/Skeleton';
import { EmptyState } from '@/shared/ui/EmptyState';
import { Button } from '@/shared/ui/Button';

interface LayoutProps {
    children: ReactNode;
    currentPage: string;
    setCurrentPage: (page: string) => void;
}

interface Destination {
    id: 'dashboard' | 'transactions' | 'plans' | 'analytics';
    label: string;
    icon: LucideIcon;
}

const primary: Destination[] = [
    { id: 'dashboard', label: 'Home', icon: House },
    { id: 'transactions', label: 'Spend', icon: ArrowLeftRight },
    { id: 'plans', label: 'Plan', icon: Target },
    { id: 'analytics', label: 'Insights', icon: ChartNoAxesColumn },
];

const themeOptions: { value: ThemePreference; label: string; icon: ReactNode }[] = [
    { value: 'system', label: 'Auto', icon: <Monitor className="w-3.5 h-3.5" /> },
    { value: 'light', label: 'Light', icon: <Sun className="w-3.5 h-3.5" /> },
    { value: 'dark', label: 'Dark', icon: <Moon className="w-3.5 h-3.5" /> },
];

// Lazy: only needed once someone asks something.
const AssistantSheet = lazy(() => import('@/features/assistant/AssistantSheet').then(m => ({ default: m.AssistantSheet })));
const loadCapture = () => import('@/features/capture/QuickCapture');
const QuickCapture = lazy(() => loadCapture().then(m => ({ default: m.QuickCapture })));

function Wordmark() {
    return (
        <span className="flex items-center gap-2 text-body font-semibold tracking-[-0.01em] text-ink">
            <span className="h-2 w-2 rounded-[1px] bg-accent" aria-hidden="true" />
            Pace
        </span>
    );
}

const isTyping = (el: Element | null) => !!el?.closest('input, textarea, select, [contenteditable="true"]');

export function Layout({ children, currentPage, setCurrentPage }: LayoutProps) {
    const [retrying, setRetrying] = useState(false);
    const [accountOpen, setAccountOpen] = useState(false);
    const [incomePinOpen, setIncomePinOpen] = useState(false);
    const [addOpen, setAddOpen] = useState(false);
    const [capture, setCapture] = useState<CaptureStart | null>(null);
    const [captureUsed, setCaptureUsed] = useState(false);
    const openAdd = useCallback(() => setAddOpen(true), []);
    const [ask, setAsk] = useState<{ open: boolean; question: string | null; used: boolean }>({ open: false, question: null, used: false });
    const openAsk = useCallback((question?: string) => setAsk({ open: true, question: question ?? null, used: true }), []);
    const ai = useAiReady();
    const [lastPlansTab, setLastPlansTab] = useState<'budgets' | 'goals'>(currentPage === 'goals' ? 'goals' : 'budgets');
    const [trackedPage, setTrackedPage] = useState(currentPage);
    const { user, signOut } = useAuth();
    const { isLoading, loadError, reloadError, refreshData, addToast, settings, isIncomeLocked, lockIncomePin, amountsHidden, toggleAmountsHidden } = useApp();
    const { preference, setPreference } = useTheme();

    // Remember which Plan tab was last open, adjusting state during render
    // (guarded to once per page change) rather than in an effect.
    if (currentPage !== trackedPage) {
        setTrackedPage(currentPage);
        if (currentPage === 'budgets' || currentPage === 'goals') setLastPlansTab(currentPage);
    }

    useEffect(() => {
        if (isLoading) return;
        preloadPages();
        whenIdle(() => void loadCapture().catch(err => console.warn('Tell Pace will load when it is opened instead.', err)));
    }, [isLoading]);

    // "n" opens the add sheet and "/" asks Pace, from anywhere on a keyboard,
    // unless typing or a dialog is open.
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if ((e.key !== 'n' && (e.key !== '/' || !ai.text)) || e.metaKey || e.ctrlKey || e.altKey || isTyping(document.activeElement)) return;
            if (document.querySelector('[role="dialog"]')) return;
            e.preventDefault();
            if (e.key === 'n') setAddOpen(true);
            else openAsk();
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [openAsk, ai.text]);

    const displayName = user?.email?.split('@')[0] ?? 'You';
    const initial = displayName[0]?.toUpperCase() ?? 'Y';

    const isActive = (id: Destination['id']) =>
        id === 'plans' ? currentPage === 'budgets' || currentPage === 'goals' : currentPage === id;
    const go = (id: Destination['id'] | 'categories' | 'settings') => {
        setCurrentPage(id === 'plans' ? lastPlansTab : id);
        setAccountOpen(false);
    };

    const retry = async () => {
        setRetrying(true);
        try { await refreshData(); } finally { setRetrying(false); }
    };

    const leave = async () => {
        const problem = await signOut();
        if (problem) addToast(problem, 'error');
    };

    const toggleIncomeLock = () => {
        if (isIncomeLocked) setIncomePinOpen(true);
        else lockIncomePin();
        setAccountOpen(false);
    };

    const incomeLock = settings.incomePinEnabled && (
        <button
            type="button"
            onClick={toggleIncomeLock}
            className="w-full flex items-center gap-3 px-3 h-10 rounded-md text-body text-ink-dim hover:bg-raised hover:text-ink transition-colors"
        >
            {isIncomeLocked ? <LockKeyhole className="w-4 h-4" strokeWidth={1.5} /> : <LockKeyholeOpen className="w-4 h-4" strokeWidth={1.5} />}
            {isIncomeLocked ? 'Unlock income' : 'Lock income'}
        </button>
    );

    return (
        <div className="min-h-[100dvh] bg-canvas text-ink flex">
            <aside aria-label="Primary" className="hidden lg:flex fixed inset-y-0 left-0 w-60 border-r border-line flex-col px-3 py-5">
                <div className="px-3 mb-6"><Wordmark /></div>
                <Button variant="key" className="mx-1 mb-6 px-3" onClick={() => setAddOpen(true)} aria-label="Add" aria-keyshortcuts="N">
                    <Plus className="w-4 h-4" strokeWidth={1.75} />
                    <span className="flex-1 text-left">Add</span>
                    <kbd className="h-5 min-w-5 px-1 inline-flex items-center justify-center rounded-sm border border-current/30 unit-label tracking-normal opacity-80" aria-hidden="true">N</kbd>
                </Button>
                <nav className="space-y-0.5">
                    {primary.map(item => (
                        <NavLink key={item.id} icon={item.icon} label={item.label} active={isActive(item.id)} onClick={() => go(item.id)} />
                    ))}
                </nav>
                <div className="my-4 border-t border-line" />
                <nav className="space-y-0.5" aria-label="More">
                    <NavLink icon={Tags} label="Categories" active={currentPage === 'categories'} onClick={() => go('categories')} />
                    <NavLink icon={Settings} label="Settings" active={currentPage === 'settings'} onClick={() => go('settings')} />
                </nav>
                <div className="mt-auto space-y-1 pt-4 border-t border-line">
                    {ai.text && (
                        <button
                            type="button"
                            onClick={() => openAsk()}
                            className="w-full flex items-center gap-3 px-3 h-10 rounded-md text-body text-ink-dim hover:bg-raised hover:text-ink transition-colors"
                        >
                            <MessageCircle className="w-4 h-4" strokeWidth={1.5} />
                            Ask Pace
                            <kbd className="ml-auto unit-label text-ink-faint" aria-hidden="true">/</kbd>
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={toggleAmountsHidden}
                        aria-pressed={amountsHidden}
                        className="w-full flex items-center gap-3 px-3 h-10 rounded-md text-body text-ink-dim hover:bg-raised hover:text-ink transition-colors"
                    >
                        {amountsHidden ? <EyeOff className="w-4 h-4" strokeWidth={1.5} /> : <Eye className="w-4 h-4" strokeWidth={1.5} />}
                        {amountsHidden ? 'Show amounts' : 'Hide amounts'}
                        {isLoading && <Loader2 className="ml-auto w-4 h-4 text-ink-faint animate-spin" aria-label="Loading data" />}
                    </button>
                    {incomeLock}
                    <div className="flex items-center gap-3 px-3 py-2">
                        <span className="w-8 h-8 shrink-0 rounded-full border border-line flex items-center justify-center text-label font-semibold">{initial}</span>
                        <span className="min-w-0">
                            <span className="block text-label text-ink truncate">{displayName}</span>
                            <span className="block text-micro text-ink-faint truncate">{user?.email ?? 'This device only'}</span>
                        </span>
                    </div>
                    {FEATURES.auth && (
                        <button onClick={() => void leave()} className="w-full flex items-center gap-3 px-3 h-10 rounded-md text-body text-ink-dim hover:text-ink hover:bg-raised transition-colors">
                            <LogOut className="w-4 h-4" strokeWidth={1.5} /> Sign out
                        </button>
                    )}
                </div>
            </aside>

            <div className="flex-1 min-w-0 lg:ml-60 flex flex-col min-h-[100dvh]">
                <header className="lg:hidden sticky top-0 z-30 bg-canvas border-b border-line px-4 h-14 flex items-center gap-2">
                    <Wordmark />
                    <span className="flex-1" />
                    {isLoading && <Loader2 className="w-4 h-4 text-ink-faint animate-spin" aria-label="Loading data" />}
                    {ai.text && (
                        <button
                            type="button"
                            onClick={() => openAsk()}
                            aria-label="Ask Pace"
                            className="h-10 w-10 inline-flex items-center justify-center rounded-md text-ink-dim hover:text-ink hover:bg-raised transition-colors"
                        >
                            <MessageCircle className="w-5 h-5" strokeWidth={1.5} />
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={toggleAmountsHidden}
                        aria-label={amountsHidden ? 'Show amounts' : 'Hide amounts'}
                        aria-pressed={amountsHidden}
                        className="h-10 w-10 inline-flex items-center justify-center rounded-md text-ink-dim hover:text-ink hover:bg-raised transition-colors"
                    >
                        {amountsHidden ? <EyeOff className="w-5 h-5" strokeWidth={1.5} /> : <Eye className="w-5 h-5" strokeWidth={1.5} />}
                    </button>
                    <button
                        type="button"
                        onClick={() => setAccountOpen(true)}
                        aria-label="Account and settings"
                        className="h-10 w-10 inline-flex items-center justify-center rounded-full"
                    >
                        <span className="w-8 h-8 rounded-full border border-line-strong flex items-center justify-center text-label font-semibold">{initial}</span>
                    </button>
                </header>

                {reloadError && (
                    <div role="status" className="flex items-center justify-between gap-3 border-b border-line px-4 py-2 lg:px-8 text-label text-ink-dim">
                        <span>Showing what was loaded earlier. {reloadError.message}</span>
                        <Button size="sm" loading={retrying} onClick={() => void retry()}>Try again</Button>
                    </div>
                )}

                <main className="flex-1 px-4 pt-5 pb-28 lg:px-8 lg:pt-10 lg:pb-12">
                    {loadError ? (
                        <EmptyState
                            icon={<AlertTriangle className="w-5 h-5" />}
                            title="Couldn't load your data"
                            description={`${loadError.message} Nothing was changed.`}
                            action={<Button loading={retrying} onClick={() => void retry()}>Try again</Button>}
                        />
                    ) : isLoading ? (
                        <PageSkeleton stats={currentPage === 'dashboard' ? 4 : 3} />
                    ) : (
                        <AddEntryProvider value={openAdd}>
                            <AskProvider value={ai.text ? openAsk : null}>{children}</AskProvider>
                        </AddEntryProvider>
                    )}
                </main>
            </div>

            <IncomePinModal isOpen={incomePinOpen} onClose={() => setIncomePinOpen(false)} />
            <SheetGuard onClose={() => setAddOpen(false)}>
                <AddSheet isOpen={addOpen} onClose={() => setAddOpen(false)} onCapture={start => { setAddOpen(false); setCapture(start); setCaptureUsed(true); }} />
            </SheetGuard>
            {captureUsed && (
                <SheetGuard onClose={() => setCapture(null)}>
                    <Suspense fallback={null}>
                        <QuickCapture start={capture} onClose={() => setCapture(null)} />
                    </Suspense>
                </SheetGuard>
            )}
            {ai.text && ask.used && (
                <SheetGuard onClose={() => setAsk({ open: false, question: null, used: false })}>
                    <Suspense fallback={null}>
                        <AssistantSheet isOpen={ask.open} question={ask.question} onClose={() => setAsk(a => ({ ...a, open: false, question: null }))} />
                    </Suspense>
                </SheetGuard>
            )}

            <nav aria-label="Bottom" className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-canvas border-t border-line grid grid-cols-5 items-center px-1 pt-1.5 safe-bottom">
                {[primary[0], primary[1], null, primary[2], primary[3]].map(item => item ? (
                    <button
                        key={item.id}
                        onClick={() => go(item.id)}
                        aria-current={isActive(item.id) ? 'page' : undefined}
                        className={cn(
                            'relative flex flex-col items-center gap-1 py-1.5 text-micro font-medium transition-colors',
                            isActive(item.id) ? 'text-ink' : 'text-ink-faint hover:text-ink',
                        )}
                    >
                        <item.icon className="w-5 h-5" strokeWidth={1.5} />
                        {item.label}
                        {isActive(item.id) && <span className="absolute -bottom-0.5 w-4 h-0.5 bg-accent rounded-[1px]" aria-hidden="true" />}
                    </button>
                ) : (
                    <button
                        key="add"
                        onClick={() => setAddOpen(true)}
                        aria-label="Add expense or income"
                        className="mx-auto w-[52px] h-11 rounded-md bg-accent text-on-accent shadow-[inset_0_-2px_0_rgb(0_0_0/0.18)] flex items-center justify-center active:scale-[0.97] transition-transform duration-100"
                    >
                        <Plus className="w-6 h-6" strokeWidth={1.75} />
                    </button>
                ))}
            </nav>

            <Sheet isOpen={accountOpen} onClose={() => setAccountOpen(false)} title="Account">
                <div className="px-3 pb-3 space-y-1">
                    <div className="flex items-center gap-3 px-3 py-3">
                        <span className="w-9 h-9 shrink-0 rounded-full border border-line-strong flex items-center justify-center text-body font-semibold">{initial}</span>
                        <span className="min-w-0">
                            <span className="block text-body text-ink truncate">{displayName}</span>
                            <span className="block text-label text-ink-faint truncate">{user?.email ?? 'Stored on this device only'}</span>
                        </span>
                    </div>
                    <div className="border-t border-line pt-1">
                        <button onClick={() => go('categories')} className="w-full flex items-center gap-3 px-3 h-11 rounded-md text-body text-ink-dim hover:bg-raised hover:text-ink transition-colors">
                            <Tags className="w-4 h-4" strokeWidth={1.5} /> Categories
                        </button>
                        <button onClick={() => go('settings')} className="w-full flex items-center gap-3 px-3 h-11 rounded-md text-body text-ink-dim hover:bg-raised hover:text-ink transition-colors">
                            <Settings className="w-4 h-4" strokeWidth={1.5} /> Settings
                        </button>
                        {incomeLock}
                    </div>
                    <div className="border-t border-line px-3 pt-3 pb-1 space-y-2">
                        <p className="unit-label text-ink-faint">Theme</p>
                        <Segmented aria-label="Theme" value={preference} onChange={setPreference} options={themeOptions} />
                    </div>
                    {FEATURES.auth && (
                        <div className="border-t border-line pt-1">
                            <button onClick={() => void leave()} className="w-full flex items-center gap-3 px-3 h-11 rounded-md text-body text-ink-dim hover:bg-raised hover:text-ink transition-colors">
                                <LogOut className="w-4 h-4" strokeWidth={1.5} /> Sign out
                            </button>
                        </div>
                    )}
                </div>
            </Sheet>
        </div>
    );
}
