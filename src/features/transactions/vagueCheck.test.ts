import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Transaction } from '@/shared/types';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
});
vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} });

const { forgetVagueAnswers, vagueByDecision } = await import('@/features/transactions/vagueCheck');
const { setAiConfig } = await import('@/shared/ai/aiConfig');

const t = (id: string, description: string): Transaction => ({ id, amount: 10, type: 'expense', categoryId: 'food', description, date: '2026-12-01' });
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const asked = (init: RequestInit | undefined) => JSON.parse(String(init?.body)).input as string;

describe('vague names by Gemini Decision', () => {
    const fetchMock = vi.fn<typeof fetch>();
    beforeEach(() => {
        vi.stubGlobal('fetch', fetchMock);
        setAiConfig({ geminiKey: 'AIza-test' });
        forgetVagueAnswers();
    });
    afterEach(() => fetchMock.mockReset());

    it('flags what it calls vague, once per description, beside the pattern', async () => {
        fetchMock.mockImplementation(async (_url, init) => reply({ answers: { q: { noul: asked(init).includes('stuff') ? 0.9 : 0.1 } } }));
        const list = [t('1', 'stuff'), t('2', 'Stuff'), t('3', 'Dosa Corner'), t('4', 'UPI/DR/123456')];
        const result = await vagueByDecision(list, new Set(['4']));
        expect(result).toEqual({ ids: new Set(['1', '2']), problem: null });
        expect(fetchMock).toHaveBeenCalledTimes(2);
        // Asked again this session: the answers are remembered.
        await vagueByDecision(list, new Set(['4']));
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it('stops at a used-up limit and says so, keeping what was answered', async () => {
        fetchMock.mockResolvedValueOnce(reply({ answers: { q: { noul: 0.95 } } }));
        fetchMock.mockImplementation(async () => reply({ error: { message: 'Quota exceeded.' } }, 429));
        const list = Array.from({ length: 10 }, (_, i) => t(String(i), `name ${i}`));
        const result = await vagueByDecision(list, new Set());
        expect(result.problem).toMatch(/free limit for Gemini Decision is used up/);
        expect(result.ids.size).toBe(1);
        expect(fetchMock.mock.calls.length).toBeLessThan(10);
    });

    it('asks about at most 50 descriptions', async () => {
        fetchMock.mockImplementation(async () => reply({ answers: { q: { noul: 0 } } }));
        await vagueByDecision(Array.from({ length: 80 }, (_, i) => t(String(i), `name ${i}`)), new Set());
        expect(fetchMock).toHaveBeenCalledTimes(50);
    });
});
