import { useSyncExternalStore } from 'react';
import { FEATURES } from '@/shared/lib/mode';

export type VoiceLanguage = 'en' | 'en-IN' | 'multi' | 'hi';
export type VoiceEngine = 'deepgram' | 'browser';

/** Per device, never synced or put in a backup file: API keys stay where
 * they were typed. */
export interface AiConfig {
    openrouterKey: string;
    /** Model for text: capture, chat, tidy-up. `openrouter/free` routes to a free model. */
    model: string;
    /** Model that can read images, for receipts and screenshots. */
    visionModel: string;
    deepgramKey: string;
    voiceLanguage: VoiceLanguage;
}

export const DEFAULT_MODEL = 'openrouter/free';

const DEFAULTS: AiConfig = {
    openrouterKey: '',
    model: DEFAULT_MODEL,
    visionModel: DEFAULT_MODEL,
    deepgramKey: '',
    voiceLanguage: 'en',
};

const KEY = 'pace-ai';
const listeners = new Set<() => void>();
let cached: AiConfig | null = null;

function read(): AiConfig {
    if (cached) return cached;
    const raw = localStorage.getItem(KEY);
    let stored: Partial<AiConfig> = {};
    if (raw) {
        try {
            stored = JSON.parse(raw) as Partial<AiConfig>;
        } catch (err) {
            console.warn('Ignoring unreadable AI settings', err);
        }
    }
    cached = { ...DEFAULTS, ...stored };
    return cached;
}

export function getAiConfig(): AiConfig {
    return read();
}

export function setAiConfig(patch: Partial<AiConfig>): void {
    cached = { ...read(), ...patch };
    localStorage.setItem(KEY, JSON.stringify(cached));
    listeners.forEach(l => l());
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    const onStorage = (e: StorageEvent) => {
        if (e.key !== KEY) return;
        cached = null;
        listener();
    };
    window.addEventListener('storage', onStorage);
    return () => {
        listeners.delete(listener);
        window.removeEventListener('storage', onStorage);
    };
}

export function useAiConfig(): AiConfig {
    return useSyncExternalStore(subscribe, read);
}

/** What the AI features can do on this device right now. */
export function useAiReady() {
    const config = useAiConfig();
    const own = config.openrouterKey.trim().length > 0;
    const speechApi = typeof window !== 'undefined' && ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);
    return {
        config,
        /** Text understanding with the user's own OpenRouter key. */
        own,
        /** Any AI at all: own key, or the cloud build's edge functions. */
        text: own || FEATURES.ai,
        voice: config.deepgramKey.trim().length > 0 ? ('deepgram' as const) : speechApi ? ('browser' as const) : null,
    };
}
