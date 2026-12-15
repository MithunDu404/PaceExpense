import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
});
vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} });

/** A fresh module, so its cache reads what is stored now. */
const load = async () => {
    vi.resetModules();
    return import('@/shared/ai/aiConfig');
};

describe('aiConfig', () => {
    beforeEach(() => store.clear());

    it('reads settings saved before Gemini existed, keeping what they did', async () => {
        store.set('pace-ai', JSON.stringify({ openrouterKey: 'sk-or', model: 'x/y', visionModel: 'x/v', deepgramKey: 'dg', voiceLanguage: 'hi' }));
        const { getAiConfig } = await load();
        expect(getAiConfig()).toMatchObject({
            openrouterKey: 'sk-or', model: 'x/y', deepgramKey: 'dg', voiceLanguage: 'hi',
            voiceEngine: 'deepgram', geminiKey: '', textProvider: 'openrouter', visionProvider: 'openrouter',
            decideCategory: false, decideReceipt: false, decideVague: false, liveVoice: 'Kore', liveLanguage: 'auto', liveThinking: 'minimal',
        });
    });

    it('starts on the browser recognition without a Deepgram key', async () => {
        store.set('pace-ai', JSON.stringify({ openrouterKey: '', deepgramKey: '' }));
        expect((await load()).getAiConfig().voiceEngine).toBe('browser');
        store.clear();
        expect((await load()).getAiConfig()).toMatchObject({ voiceEngine: 'browser', textProvider: 'openrouter', geminiKey: '' });
    });

    it('keeps a stored choice and saves new fields', async () => {
        store.set('pace-ai', JSON.stringify({ deepgramKey: 'dg', voiceEngine: 'browser' }));
        const { getAiConfig, setAiConfig } = await load();
        expect(getAiConfig().voiceEngine).toBe('browser');
        setAiConfig({ geminiKey: 'AIza', voiceEngine: 'gemini' });
        expect(JSON.parse(store.get('pace-ai')!)).toMatchObject({ geminiKey: 'AIza', voiceEngine: 'gemini', deepgramKey: 'dg' });
    });

    it('uses an engine only when its key is there', async () => {
        const { getAiConfig, voiceEngine } = await load();
        const base = getAiConfig();
        expect(voiceEngine({ ...base, voiceEngine: 'gemini', geminiKey: 'AIza' })).toBe('gemini');
        expect(voiceEngine({ ...base, voiceEngine: 'deepgram', deepgramKey: 'dg' })).toBe('deepgram');
        // No speech API in this test's window, and no key for the choice.
        expect(voiceEngine({ ...base, voiceEngine: 'gemini', geminiKey: ' ' })).toBeNull();
    });
});
