import { useSyncExternalStore } from 'react';

export type VoiceLanguage = 'en' | 'en-IN' | 'multi' | 'hi';
export type VoiceEngine = 'deepgram' | 'browser' | 'gemini';
export type TextProvider = 'openrouter' | 'google';
export type LiveVoice = 'Zephyr' | 'Puck' | 'Kore' | 'Charon' | 'Aoede' | 'Fenrir' | 'Leda' | 'Orus';
export type LiveLanguage = 'auto' | 'en-IN' | 'hi-IN';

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
    /** Google AI Studio key: Gemini dictation, Google text models, Decision and Live. */
    geminiKey: string;
    voiceEngine: VoiceEngine;
    textProvider: TextProvider;
    visionProvider: TextProvider;
    /** Google model ids (without "models/"), picked from what the key lists. */
    geminiModel: string;
    geminiVisionModel: string;
    decideCategory: boolean;
    decideReceipt: boolean;
    decideVague: boolean;
    liveVoice: LiveVoice;
    liveLanguage: LiveLanguage;
    liveThinking: 'minimal' | 'low';
}

export const DEFAULT_MODEL = 'openrouter/free';

const DEFAULTS: AiConfig = {
    openrouterKey: '',
    model: DEFAULT_MODEL,
    visionModel: DEFAULT_MODEL,
    deepgramKey: '',
    voiceLanguage: 'en',
    geminiKey: '',
    voiceEngine: 'browser',
    textProvider: 'openrouter',
    visionProvider: 'openrouter',
    geminiModel: '',
    geminiVisionModel: '',
    decideCategory: false,
    decideReceipt: false,
    decideVague: false,
    liveVoice: 'Kore',
    liveLanguage: 'auto',
    liveThinking: 'minimal',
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
    // Settings saved before the choice existed: a Deepgram key meant Deepgram.
    const voiceEngine = stored.voiceEngine ?? (stored.deepgramKey?.trim() ? 'deepgram' : 'browser');
    cached = { ...DEFAULTS, ...stored, voiceEngine };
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
    const hasKey = (p: TextProvider) => (p === 'google' ? config.geminiKey : config.openrouterKey).trim().length > 0;
    const gemini = config.geminiKey.trim().length > 0;
    return {
        config,
        /** Text understanding with the user's own key for the chosen provider. */
        own: hasKey(config.textProvider),
        /** Reading photos with the chosen photo model's key. */
        photos: hasKey(config.visionProvider),
        voice: voiceEngine(config),
        gemini,
        /** Gemini Decision switches that are on and have a key. */
        decide: {
            category: gemini && config.decideCategory,
            receipt: gemini && config.decideReceipt,
            vague: gemini && config.decideVague,
        },
    };
}

/** The engine dictation uses, or null when none can run here. */
export function voiceEngine(config: AiConfig): VoiceEngine | null {
    if (config.voiceEngine === 'gemini' && config.geminiKey.trim()) return 'gemini';
    if (config.voiceEngine === 'deepgram' && config.deepgramKey.trim()) return 'deepgram';
    const speechApi = typeof window !== 'undefined' && ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);
    return speechApi ? 'browser' : null;
}
