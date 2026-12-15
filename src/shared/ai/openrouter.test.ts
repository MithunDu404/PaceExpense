import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
});
vi.stubGlobal('window', { location: { origin: 'http://localhost' }, addEventListener: () => {}, removeEventListener: () => {} });

const { checkKey, complete, completeJson, extractJson } = await import('@/shared/ai/openrouter');
const { suggestNames } = await import('@/shared/ai/names');
const { DEFAULT_MODEL, getAiConfig, setAiConfig } = await import('@/shared/ai/aiConfig');

const answer = (content: string, status = 200) => new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason: 'stop' }] }), { status });

describe('openrouter', () => {
    const fetchMock = vi.fn<typeof fetch>();
    beforeEach(() => {
        vi.stubGlobal('fetch', fetchMock);
        setAiConfig({ openrouterKey: 'sk-test', model: DEFAULT_MODEL });
    });
    afterEach(() => fetchMock.mockReset());

    it('defaults to the free router with no keys', () => {
        setAiConfig({ openrouterKey: '' });
        expect(getAiConfig()).toMatchObject({ model: 'openrouter/free', deepgramKey: '', openrouterKey: '' });
    });

    it('finds the JSON in a chatty or fenced answer', () => {
        expect(extractJson('Sure! ```json\n{"a":1}\n``` hope that helps')).toEqual({ a: 1 });
        expect(extractJson('Here: {"a":{"b":2}} done')).toEqual({ a: { b: 2 } });
        expect(() => extractJson('no json here')).toThrow();
    });

    it('needs a key before calling out', async () => {
        setAiConfig({ openrouterKey: '' });
        await expect(complete({ messages: [{ role: 'user', content: 'hi' }] })).rejects.toMatchObject({ code: 'unauthenticated' });
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('sends the key and model, and maps a bad key', async () => {
        fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'No auth', code: 401 } }), { status: 401 }));
        await expect(complete({ messages: [{ role: 'user', content: 'hi' }] })).rejects.toMatchObject({ code: 'unauthenticated' });
        const [, init] = fetchMock.mock.calls[0];
        expect((init!.headers as Record<string, string>).Authorization).toBe('Bearer sk-test');
        expect(JSON.parse(init!.body as string).model).toBe('openrouter/free');
    });

    it('asks once more when the JSON does not fit the schema', async () => {
        fetchMock.mockResolvedValueOnce(answer('{"total":"lots"}')).mockResolvedValueOnce(answer('{"total":42}'));
        const result = await completeJson(z.object({ total: z.number() }), 'sum', { messages: [{ role: 'user', content: 'sum it' }] });
        expect(result).toEqual({ total: 42 });
        const retry = JSON.parse(fetchMock.mock.calls[1][1]!.body as string).messages;
        expect(retry[0].role).toBe('system');
        expect(retry[1]).toEqual({ role: 'user', content: 'sum it' });
        expect(retry.at(-1).content).toMatch(/doesn't match the schema/);
    });

    it('gives up with a clear error after two bad answers', async () => {
        fetchMock.mockResolvedValueOnce(answer('nope')).mockResolvedValueOnce(answer('still nope'));
        await expect(completeJson(z.object({ a: z.number() }), 'x', { messages: [{ role: 'user', content: 'q' }] })).rejects.toMatchObject({ code: 'provider_error' });
    });

    const refuse = (status: number, message: string, headers: Record<string, string> = {}) =>
        new Response(JSON.stringify({ error: { message, code: status } }), { status, headers });
    const ask = { messages: [{ role: 'user' as const, content: 'q' }] };

    it('tries a busy model once more, then says so', async () => {
        fetchMock.mockResolvedValueOnce(refuse(429, 'slow down', { 'Retry-After': '0' })).mockResolvedValueOnce(answer('hi'));
        expect(await complete(ask)).toBe('hi');
        fetchMock.mockImplementation(async () => refuse(429, 'slow down', { 'Retry-After': '0' }));
        await expect(complete(ask)).rejects.toMatchObject({ code: 'rate_limited', message: expect.stringMatching(/busy/) });
        expect(fetchMock).toHaveBeenCalledTimes(4);
    });

    it('does not hammer a used-up daily allowance', async () => {
        fetchMock.mockResolvedValueOnce(refuse(429, 'Rate limit exceeded: free-models-per-day'));
        await expect(complete(ask)).rejects.toMatchObject({ message: expect.stringMatching(/used up/) });
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it('drops the schema parameter for a model that refuses it', async () => {
        fetchMock.mockResolvedValueOnce(refuse(400, 'response_format is not supported')).mockResolvedValueOnce(answer('{"a":1}'));
        expect(await completeJson(z.object({ a: z.number() }), 'x', ask)).toEqual({ a: 1 });
        expect(JSON.parse(fetchMock.mock.calls[0][1]!.body as string)).toHaveProperty('response_format');
        expect(JSON.parse(fetchMock.mock.calls[1][1]!.body as string)).not.toHaveProperty('response_format');
    });

    it('reports a cut-off answer, an error inside a 200, and an abort', async () => {
        fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ choices: [{ message: { content: '{"a":' }, finish_reason: 'length' }] })));
        await expect(completeJson(z.object({ a: z.number() }), 'x', ask)).rejects.toMatchObject({ message: expect.stringMatching(/cut off/) });
        fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'no credit', code: 402 } })));
        await expect(complete(ask)).rejects.toMatchObject({ message: expect.stringMatching(/credits/) });
        fetchMock.mockImplementationOnce(async (_url, init) => { init!.signal!.throwIfAborted(); return answer('x'); });
        await expect(complete({ ...ask, signal: AbortSignal.abort() })).rejects.toMatchObject({ name: 'AbortError' });
    });

    it('checks a key without using a model', async () => {
        fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ data: { is_free_tier: true } })));
        expect(await checkKey('sk')).toEqual({ freeTier: true });
        expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/key$/);
        fetchMock.mockResolvedValueOnce(refuse(401, 'User not found.'));
        await expect(checkKey('sk')).rejects.toMatchObject({ code: 'unauthenticated' });
    });

    it('keeps the names that arrived when one batch fails', async () => {
        const requests = Array.from({ length: 90 }, (_, i) => ({ key: `raw ${i}`, text: `raw ${i}`, type: 'expense' as const }));
        fetchMock.mockImplementation(async (_url, init) => {
            const items = JSON.parse(JSON.parse(init!.body as string).messages[1].content) as { key: string; text: string }[];
            return items[0].text === 'raw 40' ? refuse(402, 'no') : answer(JSON.stringify({ items: items.map(i => ({ key: Number(i.key), name: i.text.toUpperCase(), categoryId: 'made-up' })) }));
        });
        const { names, problem } = await suggestNames(requests, { categories: [], transactions: [] });
        expect(names.size).toBe(50);
        expect(names.get('raw 85')).toEqual({ name: 'RAW 85', categoryId: null });
        expect(problem).toMatch(/credits/);
    });

    describe('with Google chosen', () => {
        beforeEach(() => setAiConfig({ geminiKey: 'AIza-test', textProvider: 'google', visionProvider: 'google', geminiModel: 'gemini-x-flash', geminiVisionModel: 'gemini-x-pro' }));
        afterEach(() => setAiConfig({ textProvider: 'openrouter', visionProvider: 'openrouter', geminiKey: '' }));

        it("sends the same request to Google's OpenAI-style endpoint, without OpenRouter's headers", async () => {
            fetchMock.mockResolvedValueOnce(answer('{"a":1}'));
            expect(await completeJson(z.object({ a: z.number() }), 'x', { messages: [{ role: 'user', content: 'hi' }] })).toEqual({ a: 1 });
            const [url, init] = fetchMock.mock.calls[0];
            expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
            expect(init?.headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer AIza-test' });
            const body = JSON.parse(String(init?.body));
            expect(body.model).toBe('gemini-x-flash');
            expect(body.response_format.type).toBe('json_schema');
            expect(body.reasoning).toBeUndefined();
        });

        it('uses the photo model for photos', async () => {
            fetchMock.mockResolvedValueOnce(answer('ok'));
            await complete({ messages: [{ role: 'user', content: 'hi' }], use: 'vision' });
            expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).model).toBe('gemini-x-pro');
        });

        it("reads Google's error list and never falls back to OpenRouter", async () => {
            fetchMock.mockResolvedValue(new Response(JSON.stringify([{ error: { code: 429, message: 'Quota exceeded for metric.', status: 'RESOURCE_EXHAUSTED' } }]), { status: 429 }));
            await expect(complete({ messages: [{ role: 'user', content: 'hi' }] })).rejects.toMatchObject({ code: 'rate_limited', message: expect.stringContaining('Quota exceeded') });
            expect(fetchMock.mock.calls.every(([url]) => String(url).startsWith('https://generativelanguage.googleapis.com/'))).toBe(true);
            fetchMock.mockReset();
            fetchMock.mockResolvedValueOnce(new Response(JSON.stringify([{ error: { code: 400, message: 'Please pass a valid API key' } }]), { status: 400 }));
            await expect(complete({ messages: [{ role: 'user', content: 'hi' }], json: { name: 'x', schema: {} } })).rejects.toMatchObject({ code: 'unauthenticated' });
            expect(fetchMock).toHaveBeenCalledTimes(1);
        });

        it('says what is missing instead of switching provider', async () => {
            setAiConfig({ geminiModel: '' });
            await expect(complete({ messages: [{ role: 'user', content: 'hi' }] })).rejects.toThrow(/Pick a Google model/);
            setAiConfig({ geminiKey: '' });
            await expect(complete({ messages: [{ role: 'user', content: 'hi' }] })).rejects.toMatchObject({ code: 'unauthenticated' });
            expect(fetchMock).not.toHaveBeenCalled();
        });
    });
});
