import { z } from 'zod';
import { AiError, type AiErrorCode } from '@/shared/ai/errors';
import { DEFAULT_MODEL, getAiConfig, type TextProvider } from '@/shared/ai/aiConfig';
import { GEMINI_API, googleFailure, googleMessage } from '@/shared/ai/gemini';

export type ContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };

export interface ChatMessage {
    role: 'system' | 'user' | 'assistant';
    content: string | ContentPart[];
}

interface CompleteOptions {
    messages: ChatMessage[];
    /** `vision`: the model (and provider) chosen for photos. */
    use?: 'text' | 'vision';
    maxTokens?: number;
    json?: { name: string; schema: object };
    signal?: AbortSignal;
}

const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
/** Google's OpenAI-compatible endpoint: same request and reply shape. */
const GOOGLE_ENDPOINT = `${GEMINI_API}/openai/chat/completions`;

const errorSchema = z.object({ message: z.string().optional(), code: z.union([z.number(), z.string()]).optional() });

const replySchema = z.object({
    choices: z.array(z.object({
        message: z.object({ content: z.string().nullable().optional() }).optional(),
        finish_reason: z.string().nullable().optional(),
        error: errorSchema.optional(),
    })).optional(),
    error: errorSchema.optional(),
});

function failure(status: number, detail: string | undefined): AiError {
    const said = detail ? ` (${detail})` : '';
    if (status === 429 && /per-day/i.test(detail ?? '')) {
        return new AiError("Today's free requests are used up. They come back tomorrow, or pick a paid model in Settings.", 'rate_limited');
    }
    const map: Record<number, [string, AiErrorCode]> = {
        401: ["OpenRouter didn't accept the API key. Check it in Settings.", 'unauthenticated'],
        402: ['Your OpenRouter account is out of credits for this model. Pick a free model in Settings, or add credits.', 'rate_limited'],
        403: [`OpenRouter refused this request${said}.`, 'refused'],
        404: ["That model isn't available right now. Pick another one in Settings.", 'provider_error'],
        408: ['The model took too long. Try again.', 'provider_error'],
        429: ['The model is busy. Try again in a minute, or pick another model in Settings.', 'rate_limited'],
    };
    const known = map[status];
    if (known) return new AiError(known[0], known[1]);
    if (status === 400) return new AiError(`OpenRouter couldn't take that request${said}.`, 'invalid_input');
    return new AiError(`The model couldn't answer right now${said}. Try again in a minute.`, 'provider_error');
}

function pause(ms: number, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, ms);
        signal?.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(signal.reason);
        }, { once: true });
    });
}

/** One request; resolves with whatever came back, readable or not. */
async function post(provider: TextProvider, key: string, body: object, signal?: AbortSignal) {
    const timeout = AbortSignal.timeout(90_000);
    const name = provider === 'google' ? 'Google' : 'OpenRouter';
    try {
        const response = await fetch(provider === 'google' ? GOOGLE_ENDPOINT : ENDPOINT, {
            method: 'POST',
            signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
            // Google's CORS rules don't allow OpenRouter's extra headers.
            headers: provider === 'google'
                ? { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }
                : {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${key}`,
                    'HTTP-Referer': window.location.origin,
                    'X-Title': 'Pace',
                },
            body: JSON.stringify(body),
        });
        const text = await response.text();
        let json: unknown = null;
        try {
            json = JSON.parse(text);
        } catch (err) {
            // A proxy's HTML error page: the status says enough. A 200 must be JSON.
            if (response.ok) throw new AiError(`${name} sent back something unexpected.`, 'provider_error', { cause: err });
        }
        const parsed = replySchema.safeParse(json);
        if (response.ok && !parsed.success) throw new AiError(`${name} sent back something unexpected.`, 'provider_error');
        const reply = parsed.success ? parsed.data : {};
        const choice = reply.choices?.[0];
        const error = reply.error ?? choice?.error;
        return {
            // An error can also arrive inside a 200, with its own code.
            status: response.ok && error ? Number(error.code) || 500 : response.status,
            detail: error?.message ?? googleMessage(json),
            retryAfter: Number(response.headers.get('Retry-After') ?? 2),
            content: choice?.message?.content?.trim() ?? '',
            cutOff: choice?.finish_reason === 'length',
        };
    } catch (err) {
        if (err instanceof AiError || signal?.aborted) throw err;
        if (err instanceof DOMException && err.name === 'TimeoutError') throw new AiError('The model took too long. Try again.', 'provider_error', { cause: err });
        throw new AiError(`Couldn't reach ${name}. Check your connection.`, 'network', { cause: err });
    }
}

/** Where a request goes and with what, from Settings. Never falls back to
 * the other provider: a missing key or model is said as it is. */
function route(use: 'text' | 'vision') {
    const config = getAiConfig();
    const provider = use === 'vision' ? config.visionProvider : config.textProvider;
    if (provider === 'google') {
        const key = config.geminiKey.trim();
        if (!key) throw new AiError('Add your Google AI Studio key in Settings to use this, or switch the model back to OpenRouter.', 'unauthenticated');
        const model = use === 'vision' ? config.geminiVisionModel : config.geminiModel;
        if (!model) throw new AiError(`Pick a Google model${use === 'vision' ? ' for photos' : ''} in Settings → AI.`, 'invalid_input');
        return { provider, key, model, extra: {} };
    }
    const key = config.openrouterKey.trim();
    if (!key) throw new AiError('Add your OpenRouter API key in Settings to use this.', 'unauthenticated');
    const model = (use === 'vision' ? config.visionModel : config.model) || DEFAULT_MODEL;
    return { provider, key, model, extra: { reasoning: { effort: 'low', exclude: true } } };
}

/** One chat completion with the user's own key, straight from the browser
 * (OpenRouter and Google both allow that), through the provider chosen in
 * Settings. A busy model gets one more try. Every failure but the caller's
 * own abort is an AiError. */
export async function complete({ messages, use = 'text', maxTokens = 4000, json, signal }: CompleteOptions): Promise<string> {
    const { provider, key, model, extra } = route(use);
    const body = { model, messages, max_tokens: maxTokens, ...extra };
    let format: object = json ? { response_format: { type: 'json_schema', json_schema: { name: json.name, strict: false, schema: json.schema } } } : {};
    let retried = false;
    for (;;) {
        const r = await post(provider, key, { ...body, ...format }, signal);
        if (r.status >= 200 && r.status < 300) {
            if (r.cutOff && (json || !r.content)) throw new AiError('The answer got cut off. Try a shorter request.', 'provider_error');
            if (!r.content) throw new AiError('The model sent an empty answer. Try again.', 'provider_error');
            return r.content;
        }
        // Some models refuse a JSON schema; the prompt carries it as well.
        if ('response_format' in format && [400, 404, 422].includes(r.status) && !/api key/i.test(r.detail ?? '')) {
            format = {};
            continue;
        }
        if (!retried && [429, 502, 503].includes(r.status) && r.retryAfter <= 8 && !/per-day|quota/i.test(r.detail ?? '')) {
            retried = true;
            await pause(r.retryAfter * 1000, signal);
            continue;
        }
        throw provider === 'google' ? googleFailure(r.status, r.detail, `the model ${model}`) : failure(r.status, r.detail);
    }
}

/** The JSON object in a model's answer, with or without code fences or a
 * sentence around it. */
export function extractJson(text: string): unknown {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    const body = fenced ? fenced[1] : text;
    const start = body.indexOf('{');
    const end = body.lastIndexOf('}');
    if (start === -1 || end <= start) throw new SyntaxError('no JSON object in the answer');
    return JSON.parse(body.slice(start, end + 1));
}

/** A completion that must come back as `schema`. The JSON Schema goes both in
 * response_format (models that support it follow it exactly) and in the
 * prompt (for those that don't). One retry shows the model its mistake. */
export async function completeJson<T>(
    schema: z.ZodType<T>,
    name: string,
    options: Omit<CompleteOptions, 'json'>,
): Promise<T> {
    const jsonSchema = z.toJSONSchema(schema, { target: 'draft-7', io: 'input' }) as object;
    const shape = `Reply with one JSON object only, no prose, matching this JSON Schema:\n${JSON.stringify(jsonSchema)}`;
    const [first, ...rest] = options.messages;
    const messages: ChatMessage[] = first?.role === 'system' && typeof first.content === 'string'
        ? [{ role: 'system', content: `${first.content}\n\n${shape}` }, ...rest]
        : [{ role: 'system', content: shape }, ...options.messages];

    let problem = '';
    for (let attempt = 0; attempt < 2; attempt++) {
        const answer = await complete({ ...options, messages, json: { name, schema: jsonSchema } });
        let data: unknown;
        try {
            data = extractJson(answer);
        } catch (err) {
            problem = err instanceof Error ? err.message : String(err);
            messages.push({ role: 'assistant', content: answer }, { role: 'user', content: `That wasn't valid JSON (${problem}). Send only the JSON object.` });
            continue;
        }
        const result = schema.safeParse(data);
        if (result.success) return result.data;
        problem = result.error.issues.slice(0, 3).map(i => `${i.path.join('.') || 'root'}: ${i.message}`).join('; ');
        messages.push({ role: 'assistant', content: answer }, { role: 'user', content: `That JSON doesn't match the schema (${problem}). Send the corrected JSON object only.` });
    }
    throw new AiError(`The model's answer couldn't be used (${problem}). Try again, or pick another model in Settings.`, 'provider_error');
}

const modelsSchema = z.object({
    data: z.array(z.object({
        id: z.string(),
        name: z.string(),
        pricing: z.object({ prompt: z.string(), completion: z.string() }).partial(),
        architecture: z.object({ input_modalities: z.array(z.string()).optional() }).optional(),
        context_length: z.number().nullable().optional(),
    })),
});

export interface ModelInfo {
    id: string;
    name: string;
    free: boolean;
    vision: boolean;
}

/** OpenRouter's public model list (no key needed), for the Settings picker. */
export async function listModels(): Promise<ModelInfo[]> {
    let response: Response;
    try {
        response = await fetch('https://openrouter.ai/api/v1/models', { signal: AbortSignal.timeout(20_000) });
    } catch {
        throw new AiError("Couldn't load the model list. Check your connection.", 'network');
    }
    if (!response.ok) throw failure(response.status, undefined);
    const parsed = modelsSchema.safeParse(await response.json());
    if (!parsed.success) throw new AiError('The model list came back in an unexpected shape.', 'provider_error');
    return parsed.data.data.map(m => ({
        id: m.id,
        name: m.name,
        free: m.pricing.prompt === '0' && m.pricing.completion === '0',
        vision: m.architecture?.input_modalities?.includes('image') ?? false,
    }));
}

const keySchema = z.object({ data: z.object({ is_free_tier: z.boolean().optional() }) });

/** Asks OpenRouter about the key itself, which costs no model request. */
export async function checkKey(key: string): Promise<{ freeTier: boolean }> {
    let response: Response;
    try {
        response = await fetch('https://openrouter.ai/api/v1/key', { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20_000) });
    } catch (err) {
        throw new AiError("Couldn't reach OpenRouter. Check your connection.", 'network', { cause: err });
    }
    if (!response.ok) throw failure(response.status, undefined);
    const parsed = keySchema.safeParse(await response.json());
    if (!parsed.success) throw new AiError('OpenRouter sent back something unexpected.', 'provider_error');
    return { freeTier: parsed.data.data.is_free_tier ?? false };
}
