import { useState, useEffect } from 'react';
import { Download, X } from 'lucide-react';
import { Button } from '@/shared/ui/Button';
import { DATA_MODE } from '@/shared/lib/mode';

interface BeforeInstallPromptEvent extends Event {
    readonly platforms: string[];
    readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
    prompt(): Promise<void>;
}

export function InstallPrompt() {
    const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
    const [dismissed, setDismissed] = useState(false);

    useEffect(() => {
        if (DATA_MODE !== 'offline') return;

        // Request storage persistence so local data is never evicted by browser cache pressure
        if ('storage' in navigator && 'persist' in navigator.storage) {
            navigator.storage.persist().then((isPersisted) => {
                if (isPersisted) {
                    console.info('Persistent storage granted for offline data.');
                }
            }).catch(err => console.warn('Could not request persistent storage:', err));
        }

        const handleBeforeInstall = (e: Event) => {
            e.preventDefault();
            setInstallPrompt(e as BeforeInstallPromptEvent);
        };

        const handleAppInstalled = () => {
            setInstallPrompt(null);
            if ('storage' in navigator && 'persist' in navigator.storage) {
                navigator.storage.persist();
            }
        };

        window.addEventListener('beforeinstallprompt', handleBeforeInstall);
        window.addEventListener('appinstalled', handleAppInstalled);

        return () => {
            window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
            window.removeEventListener('appinstalled', handleAppInstalled);
        };
    }, []);

    if (DATA_MODE !== 'offline' || !installPrompt || dismissed) {
        return null;
    }

    const handleInstall = async () => {
        if (!installPrompt) return;
        await installPrompt.prompt();
        const choice = await installPrompt.userChoice;
        if (choice.outcome === 'accepted') {
            setInstallPrompt(null);
            if ('storage' in navigator && 'persist' in navigator.storage) {
                navigator.storage.persist();
            }
        }
    };

    return (
        <div className="fixed inset-x-4 bottom-[var(--bottom-nav-clearance)] z-50 sm:inset-x-auto sm:right-4 sm:max-w-sm rounded-lg border border-accent/30 bg-raised p-4 shadow-raised animate-fade-in flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink">Install Pace App</p>
                <p className="text-micro text-ink-faint truncate">Install for fast offline access on your device.</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
                <Button size="sm" variant="primary" onClick={handleInstall}>
                    <Download className="w-3.5 h-3.5" />
                    Install
                </Button>
                <button
                    type="button"
                    onClick={() => setDismissed(true)}
                    className="p-1 text-ink-faint hover:text-ink rounded transition-colors"
                    aria-label="Dismiss install prompt"
                >
                    <X className="w-4 h-4" />
                </button>
            </div>
        </div>
    );
}
