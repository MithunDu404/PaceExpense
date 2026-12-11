import { ExternalLink } from 'lucide-react';
import { Card } from '@/shared/ui/Card';
import { Button } from '@/shared/ui/Button';

export function OfflineAppCard() {
    const offlineUrl = import.meta.env.VITE_OFFLINE_APP_URL as string | undefined;

    if (!offlineUrl) {
        return null;
    }

    return (
        <Card className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
                <div>
                    <p className="text-ink font-medium text-sm">Pace Offline (PWA)</p>
                    <p className="text-ink-faint text-label mt-0.5">
                        Prefer 100% private, local-only storage? Install Pace Offline to run entirely on your device with no login required.
                    </p>
                </div>
            </div>
            <a
                href={offlineUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 w-full sm:w-auto"
            >
                <Button variant="secondary" className="w-full sm:w-auto">
                    <ExternalLink className="w-4 h-4" />
                    Open Offline App
                </Button>
            </a>
        </Card>
    );
}
