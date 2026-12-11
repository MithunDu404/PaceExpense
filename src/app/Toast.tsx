import { useState, type AnimationEvent } from 'react';
import { useApp, type Toast } from '@/shared/context/AppContext';
import { CheckCircle2, XCircle, Info, X } from 'lucide-react';
import { cn } from '@/shared/lib/cn';

interface Shown {
    toast: Toast;
    leaving: boolean;
}

export function ToastContainer() {
    const { toasts, removeToast } = useApp();
    // Toasts that left the context stay on screen until their exit animation ends.
    const [seen, setSeen] = useState(toasts);
    const [shown, setShown] = useState<Shown[]>(() => toasts.map(toast => ({ toast, leaving: false })));
    if (toasts !== seen) {
        setSeen(toasts);
        const live = new Set(toasts.map(t => t.id));
        const known = new Set(shown.map(s => s.toast.id));
        setShown([
            ...shown.map(s => (live.has(s.toast.id) ? s : { ...s, leaving: true })),
            ...toasts.filter(t => !known.has(t.id)).map(toast => ({ toast, leaving: false })),
        ]);
    }

    const onExited = (id: string) => (e: AnimationEvent) => {
        if (e.animationName === 'toastOut' || e.animationName === 'backdropOut') {
            setShown(list => list.filter(s => s.toast.id !== id));
        }
    };

    return (
        <div
            className="fixed bottom-[var(--bottom-nav-clearance)] left-4 right-4 sm:bottom-auto sm:top-6 sm:left-auto sm:right-6 z-[9999] flex flex-col gap-2 pointer-events-none sm:max-w-sm sm:w-full sm:ml-auto"
            aria-live="polite"
            aria-atomic="false"
        >
            {shown.map(({ toast, leaving }) => (
                <ToastItem
                    key={toast.id}
                    toast={toast}
                    leaving={leaving}
                    onClose={() => removeToast(toast.id)}
                    onAnimationEnd={leaving ? onExited(toast.id) : undefined}
                />
            ))}
        </div>
    );
}

const icon = {
    success: <CheckCircle2 className="w-5 h-5 text-income-ink" />,
    error: <XCircle className="w-5 h-5 text-danger-ink" />,
    info: <Info className="w-5 h-5 text-ink-dim" />,
};

function ToastItem({ toast, leaving, onClose, onAnimationEnd }: {
    toast: Toast;
    leaving: boolean;
    onClose: () => void;
    onAnimationEnd?: (e: AnimationEvent) => void;
}) {
    return (
        <div
            role="status"
            inert={leaving || undefined}
            onAnimationEnd={onAnimationEnd}
            className={cn(
                'pointer-events-auto flex items-center gap-3 pl-4 pr-2 py-2 rounded-lg border border-line bg-raised text-ink text-body shadow-raised',
                leaving ? 'animate-toast-out pointer-events-none' : 'animate-toast-in',
            )}
        >
            <div className="shrink-0">{icon[toast.type]}</div>
            <span className="flex-1 min-w-0 py-1.5 leading-tight">{toast.message}</span>
            {toast.action && (
                <button
                    onClick={() => { toast.action?.run(); onClose(); }}
                    className="shrink-0 h-9 px-3 rounded-md font-semibold text-ink hover:bg-canvas transition-colors"
                >
                    {toast.action.label}
                </button>
            )}
            <button
                onClick={onClose}
                aria-label="Dismiss"
                className="shrink-0 w-9 h-9 rounded-md hover:bg-canvas flex items-center justify-center text-ink-faint hover:text-ink transition-colors"
            >
                <X className="w-4 h-4" />
            </button>
        </div>
    );
}
