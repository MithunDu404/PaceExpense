import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

const getSession = vi.fn();
vi.mock('@/shared/lib/supabase', () => ({ supabase: { auth: { getSession } } }));

const { AiError, callEdgeFunction } = await import('@/shared/ai/edgeFunction');

const schema = z.object({ response: z.string() });

function reply(status: number, body: unknown) {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })));
}

async function failure(): Promise<InstanceType<typeof AiError>> {
    const error = await callEdgeFunction('finance-chat', {}, schema, 'the assistant').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AiError);
    return error as InstanceType<typeof AiError>;
}

describe('callEdgeFunction', () => {
    beforeEach(() => {
        vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
        getSession.mockResolvedValue({ data: { session: { access_token: 'token' } }, error: null });
    });
    afterEach(() => {
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
    });

    it('returns the validated payload and sends the bearer token', async () => {
        reply(200, { response: 'hi' });
        await expect(callEdgeFunction('finance-chat', { a: 1 }, schema, 'x')).resolves.toEqual({ response: 'hi' });
        const [url, init] = vi.mocked(fetch).mock.calls[0];
        expect(url).toBe('https://example.supabase.co/functions/v1/finance-chat');
        expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer token');
    });

    it('rejects a reply that does not match the schema', async () => {
        reply(200, { answer: 'hi' });
        expect((await failure()).code).toBe('provider_error');
    });

    it('keeps the code the function sent', async () => {
        reply(400, { error: 'Nope', code: 'refused' });
        const error = await failure();
        expect(error.code).toBe('refused');
        expect(error.message).toBe('Nope');
    });

    it('maps HTTP status when the body has no known code', async () => {
        reply(429, { error: 'slow down', code: 'something_new' });
        expect((await failure()).code).toBe('rate_limited');
    });

    it('reports a network failure', async () => {
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
        expect((await failure()).code).toBe('network');
    });

    it('refuses without a session', async () => {
        getSession.mockResolvedValue({ data: { session: null }, error: null });
        expect((await failure()).code).toBe('unauthenticated');
    });
});
