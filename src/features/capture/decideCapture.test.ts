import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Category, Transaction } from '@/shared/types';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
});
vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} });

const { parseCaptureTextLocally } = await import('@/features/capture/captureParse');
const { categoryCriteria, pickCategories, receiptLikelihood } = await import('@/features/capture/decideCapture');
const { setAiConfig } = await import('@/shared/ai/aiConfig');

const categories: Category[] = [
    { id: 'food', name: 'Food', icon: 'food', color: '#000', type: 'expense' },
    { id: 'travel', name: 'Transport', icon: 'car', color: '#000', type: 'expense' },
    { id: 'salary', name: 'Salary', icon: 'wallet', color: '#000', type: 'income' },
];
const transactions: Transaction[] = [
    { id: '1', amount: 40, type: 'expense', categoryId: 'food', description: 'Chai stall', date: '2026-12-01' },
    { id: '2', amount: 300, type: 'expense', categoryId: 'travel', description: 'Uber', date: '2026-12-02' },
];
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('Decision in capture', () => {
    const fetchMock = vi.fn<typeof fetch>();
    beforeEach(() => {
        vi.stubGlobal('fetch', fetchMock);
        setAiConfig({ geminiKey: 'AIza-test' });
    });
    afterEach(() => fetchMock.mockReset());

    it('describes each category by what was filed under it', () => {
        expect(categoryCriteria(categories, transactions, 'expense')).toEqual({
            Food: 'Spending on food, e.g. Chai stall.',
            Transport: 'Spending on transport, e.g. Uber.',
        });
    });

    it('fills the category when the parser read everything else', async () => {
        const local = parseCaptureTextLocally('dosa corner 120', { categories, transactions });
        expect(local.allHighConfidence).toBe(false);
        expect(local.categoryOnly).toEqual([true]);
        fetchMock.mockResolvedValueOnce(reply({ answers: { q: { choice: 'Food', confidence: 0.83 } } }));
        const picked = await pickCategories(local.drafts, local.categoryOnly, { categories, transactions });
        expect(picked.complete).toBe(true);
        expect(picked.drafts[0]).toMatchObject({ categoryId: 'food', confidence: 'high', amount: 120 });
        const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
        expect(Object.keys(body.questions.q.criteria)).toEqual(['Food', 'Transport']);
    });

    it("keeps today's path below 0.6", async () => {
        const local = parseCaptureTextLocally('dosa corner 120', { categories, transactions });
        fetchMock.mockResolvedValueOnce(reply({ answers: { q: { choice: 'Food', confidence: 0.41 } } }));
        const picked = await pickCategories(local.drafts, local.categoryOnly, { categories, transactions });
        expect(picked.complete).toBe(false);
        expect(picked.drafts[0].categoryId).toBeNull();
    });

    it("doesn't ask when more than the category is missing", async () => {
        const local = parseCaptureTextLocally('something', { categories, transactions });
        const picked = await pickCategories(local.drafts, local.categoryOnly, { categories, transactions });
        expect(picked.complete).toBe(false);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('throws a used-up limit to the caller', async () => {
        const local = parseCaptureTextLocally('dosa corner 120', { categories, transactions });
        fetchMock.mockResolvedValueOnce(reply({ error: { message: 'Quota exceeded.' } }, 429));
        await expect(pickCategories(local.drafts, local.categoryOnly, { categories, transactions })).rejects.toMatchObject({ code: 'rate_limited' });
    });

    it('checks a photo as one image part', async () => {
        fetchMock.mockResolvedValueOnce(reply({ answers: { q: { noul: 0.12 } } }));
        expect(await receiptLikelihood('data:image/jpeg;base64,QUJD')).toBe(0.12);
        const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
        expect(body.input).toEqual([{ type: 'image', mime_type: 'image/jpeg', data: 'QUJD' }]);
        expect(body.questions.q).toEqual({ type: 'noul', instructions: 'Is this a receipt, bill or payment screenshot?' });
    });

    it('throws a refused key from the photo check', async () => {
        fetchMock.mockResolvedValueOnce(reply({ error: { message: 'API key not valid.' } }, 400));
        await expect(receiptLikelihood('data:image/jpeg;base64,QUJD')).rejects.toMatchObject({ code: 'unauthenticated' });
    });
});
