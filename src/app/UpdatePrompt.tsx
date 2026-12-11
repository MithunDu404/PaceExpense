import { useRegisterSW } from 'virtual:pwa-register/react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/shared/ui/Button';
import { DATA_MODE } from '@/shared/lib/mode';

export function UpdatePrompt() {
    const {
        needRefresh: [needRefresh, setNeedRefresh],
        updateServiceWorker,
    } = useRegisterSW({
        onRegisteredSW(_swUrl, r) {
            if (r) {
                // Periodically check for service worker updates
                setInterval(() => {
                    r.update();
                }, 60 * 60 * 1000);
            }
        },
        onRegisterError(error) {
            console.error('SW registration error', error);
        },
    });

    if (DATA_MODE !== 'offline' || !needRefresh) return null;

    return (
        <div className="fixed inset-x-4 bottom-[calc(var(--bottom-nav-clearance)+5rem)] z-50 sm:inset-x-auto sm:left-4 sm:max-w-sm rounded-lg border border-line bg-raised p-4 shadow-raised animate-fade-in flex items-center justify-between gap-3">
            <div>
                <p className="text-sm font-semibold text-ink">Update Available</p>
                <p className="text-micro text-ink-faint">A new version of Pace is ready.</p>
            </div>
            <div className="flex items-center gap-2">
                <Button size="sm" variant="ghost" onClick={() => setNeedRefresh(false)}>
                    Dismiss
                </Button>
                <Button size="sm" variant="primary" onClick={() => updateServiceWorker(true)}>
                    <RefreshCw className="w-3.5 h-3.5" />
                    Reload
                </Button>
            </div>
        </div>
    );
}
