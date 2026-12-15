import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
});
vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} });

const { decideChoice, decideNoul, imagePart } = await import('@/shared/ai/decision');
const { setAiConfig } = await import('@/shared/ai/aiConfig');

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('Gemini Decision', () => {
    const fetchMock = vi.fn<typeof fetch>();
    beforeEach(() => {
        vi.stubGlobal('fetch', fetchMock);
        setAiConfig({ geminiKey: 'AIza-test' });
    });
    afterEach(() => fetchMock.mockReset());

    it('asks a yes/no question with the key in a header', async () => {
        fetchMock.mockResolvedValueOnce(reply({ answers: { q: { noul: 0.92, confidence: 0.9 } } }));
        expect(await decideNoul('UPI/DR/123', 'Is it vague?')).toEqual({ noul: 0.92, confidence: 0.9 });
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/decisions');
        expect((init?.headers as Record<string, string>)['x-goog-api-key']).toBe('AIza-test');
        expect(JSON.parse(String(init?.body))).toEqual({ model: 'gemini-decision-1', input: 'UPI/DR/123', questions: { q: { type: 'noul', instructions: 'Is it vague?' } } });
    });

    it('asks a choice question with criteria', async () => {
        fetchMock.mockResolvedValueOnce(reply({ answers: { q: { choice: 'Food', confidence: 0.8 } } }));
        expect(await decideChoice('lunch', 'Which?', { Food: 'meals', Transport: 'travel' })).toEqual({ choice: 'Food', confidence: 0.8 });
        expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).questions.q).toEqual({ type: 'choice', instructions: 'Which?', criteria: { Food: 'meals', Transport: 'travel' } });
    });

    it('says when the free limit is used up', async () => {
        fetchMock.mockResolvedValueOnce(reply({ error: { code: 429, message: 'Quota exceeded for gemini-decision-1.' } }, 429));
        await expect(decideNoul('x', 'y')).rejects.toMatchObject({ code: 'rate_limited', message: expect.stringMatching(/free limit for Gemini Decision is used up.*Quota exceeded/) });
    });

    it("passes on Google's words when it refuses the key", async () => {
        fetchMock.mockResolvedValueOnce(reply({ error: { code: 400, message: 'API key not valid. Please pass a valid API key.' } }, 400));
        await expect(decideNoul('x', 'y')).rejects.toMatchObject({ code: 'unauthenticated', message: expect.stringContaining('API key not valid') });
        fetchMock.mockResolvedValueOnce(reply({ error: { code: 403, message: 'Permission denied.' } }, 403));
        await expect(decideNoul('x', 'y')).rejects.toMatchObject({ code: 'refused', message: expect.stringContaining('Permission denied') });
    });

    it('says a network failure and a broken answer in words', async () => {
        fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
        await expect(decideNoul('x', 'y')).rejects.toMatchObject({ code: 'network' });
        fetchMock.mockResolvedValueOnce(reply({ answers: {} }));
        await expect(decideNoul('x', 'y')).rejects.toThrow(/left out an answer/);
        fetchMock.mockResolvedValueOnce(reply({ answers: { q: { choice: 3 } } }));
        await expect(decideChoice('x', 'y', { a: 'b' })).rejects.toThrow(/can't be read/);
    });

    it('needs the key before calling out', async () => {
        setAiConfig({ geminiKey: '' });
        await expect(decideNoul('x', 'y')).rejects.toMatchObject({ code: 'unauthenticated' });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('sends images as Decision parts, not inlineData', () => {
        expect(imagePart('data:image/jpeg;base64,AAAA')).toEqual({ type: 'image', mime_type: 'image/jpeg', data: 'AAAA' });
    });
});
