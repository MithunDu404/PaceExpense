import { useState, useEffect } from 'react';
import { Download, X } from 'lucide-react';
import { Button } from '@/shared/ui/Button';

interface BeforeInstallPromptEvent extends Event {
    readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
    prompt(): Promise<void>;
}

const DISMISSED_KEY = 'pace-install-dismissed';

export function InstallPrompt() {
    const [offer, setOffer] = useState<BeforeInstallPromptEvent | null>(null);

    useEffect(() => {
        const onOffer = (e: Event) => {
            if (localStorage.getItem(DISMISSED_KEY)) return;
            e.preventDefault();
            setOffer(e as BeforeInstallPromptEvent);
        };
        const onInstalled = () => setOffer(null);
        window.addEventListener('beforeinstallprompt', onOffer);
        window.addEventListener('appinstalled', onInstalled);
        return () => {
            window.removeEventListener('beforeinstallprompt', onOffer);
            window.removeEventListener('appinstalled', onInstalled);
        };
    }, []);

    if (!offer) return null;

    const dismiss = () => {
        localStorage.setItem(DISMISSED_KEY, '1');
        setOffer(null);
    };

    // The browser lets each offer be used once, whatever the answer.
    const install = async () => {
        await offer.prompt();
        if ((await offer.userChoice).outcome === 'dismissed') dismiss();
        else setOffer(null);
    };

    return (
        <div className="fixed inset-x-4 bottom-[var(--bottom-nav-clearance)] z-50 sm:inset-x-auto sm:right-4 sm:max-w-sm rounded-lg border border-line bg-raised p-4 shadow-raised animate-fade-in flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
                <p className="text-body font-semibold text-ink">Install Pace</p>
                <p className="text-micro text-ink-faint">Opens from your home screen, like any other app.</p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
                <Button size="sm" variant="primary" onClick={() => void install()}>
                    <Download className="w-3.5 h-3.5" /> Install
                </Button>
                <Button iconOnly size="sm" variant="ghost" aria-label="Not now" onClick={dismiss}>
                    <X className="w-4 h-4" />
                </Button>
            </div>
        </div>
    );
}
