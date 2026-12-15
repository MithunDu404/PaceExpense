import { z } from 'zod';
import { AiError, type AiErrorCode } from '@/shared/ai/errors';

/** Google AI Studio (the Gemini API), called from the browser with the
 * user's own key. Google allows these calls from any page (CORS). */
export const GEMINI_API = 'https://generativelanguage.googleapis.com/v1beta';

/** Google's own words from an error reply: `{error}` or, from the
 * OpenAI-style endpoint, `[{error}]`. */
export function googleMessage(body: unknown): string | undefined {
    const item = Array.isArray(body) ? body[0] : body;
    const message = (item as { error?: { message?: unknown } } | null)?.error?.message;
    return typeof message === 'string' && message.trim() ? message.trim() : undefined;
}

/** What a failed Google reply means to the user. `what` names the feature. */
export function googleFailure(status: number, detail: string | undefined, what = 'Google'): AiError {
    const said = detail ? ` Google said: ${detail}` : '';
    const map: Record<number, [string, AiErrorCode]> = {
        401: [`Google didn't accept the key. Check it in Settings.${said}`, 'unauthenticated'],
        403: [`Google refused this request.${said}`, 'refused'],
        404: [`${what} isn't available to this key.${said}`, 'provider_error'],
        429: [`Google's free limit for ${what} is used up for now. Try again later.${said}`, 'rate_limited'],
    };
    if (status === 400 && /api key/i.test(detail ?? '')) return new AiError(`Google didn't accept the key. Check it in Settings.${said}`, 'unauthenticated');
    const known = map[status];
    if (known) return new AiError(known[0], known[1]);
    if (status === 400) return new AiError(`Google couldn't take that request.${said}`, 'invalid_input');
    return new AiError(`${what} couldn't answer right now (${status}).${said}`, 'provider_error');
}

export async function readBody(response: Response): Promise<unknown> {
    const text = await response.text();
    try {
        return JSON.parse(text);
    } catch (err) {
        if (response.ok) throw new AiError('Google sent back something unexpected.', 'provider_error', { cause: err });
        return null;
    }
}

/** fetch() with the network failure said in words. */
export async function googleFetch(url: string, init: RequestInit, timeoutMs = 30_000): Promise<Response> {
    const timeout = AbortSignal.timeout(timeoutMs);
    try {
        return await fetch(url, { ...init, signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout });
    } catch (err) {
        if (init.signal?.aborted) throw err;
        if (err instanceof DOMException && err.name === 'TimeoutError') throw new AiError('Google took too long. Try again.', 'provider_error', { cause: err });
        throw new AiError("Couldn't reach Google. Check your connection.", 'network', { cause: err });
    }
}

const modelsSchema = z.object({
    models: z.array(z.object({
        name: z.string(),
        displayName: z.string().optional(),
        supportedGenerationMethods: z.array(z.string()).optional(),
    })).default([]),
});

export interface GeminiModel {
    /** Without the "models/" prefix. */
    id: string;
    name: string;
    methods: string[];
}

/** Every model the key can use. Also the key check: a refused key throws
 * with Google's words. */
export async function listGeminiModels(key: string): Promise<GeminiModel[]> {
    const response = await googleFetch(`${GEMINI_API}/models?pageSize=1000`, { headers: { 'x-goog-api-key': key.trim() } }, 20_000);
    const body = await readBody(response);
    if (!response.ok) throw googleFailure(response.status, googleMessage(body), 'the model list');
    const parsed = modelsSchema.safeParse(body);
    if (!parsed.success) throw new AiError('The model list came back in an unexpected shape.', 'provider_error');
    return parsed.data.models.map(m => ({
        id: m.name.replace(/^models\//, ''),
        name: m.displayName || m.name.replace(/^models\//, ''),
        methods: m.supportedGenerationMethods ?? [],
    }));
}

/** Models that write text answers (the ones the text features can use). */
export const textModels = (models: GeminiModel[]) =>
    models.filter(m => m.methods.includes('generateContent') && !/(embedding|imagen|veo|tts|aqa|transcribe|live|decision)/i.test(m.id));
