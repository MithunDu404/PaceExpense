import { z } from 'zod';
import { supabase } from '@/shared/lib/supabase';

import { AiError, type AiErrorCode } from '@/shared/ai/errors';

export { AiError, type AiErrorCode };

const errorSchema = z.object({ error: z.string().optional(), code: z.string().optional() });
const knownCodes = new Set<string>(['unauthenticated', 'rate_limited', 'invalid_input', 'refused', 'provider_error', 'network']);

function codeForStatus(status: number): AiErrorCode {
    if (status === 429) return 'rate_limited';
    if (status === 401) return 'unauthenticated';
    if (status === 400) return 'invalid_input';
    return 'provider_error';
}

/** POSTs to a Supabase edge function as the signed-in user and validates the
 * JSON reply with `schema`. Every failure becomes an AiError with a typed code. */
export async function callEdgeFunction<T>(name: string, body: unknown, schema: z.ZodType<T>, label: string): Promise<T> {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw new AiError(sessionError.message, 'provider_error');

    const accessToken = sessionData.session?.access_token;
    if (!accessToken) throw new AiError(`You need to be signed in to use ${label}.`, 'unauthenticated');

    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
    if (!supabaseUrl) throw new AiError('App is missing its Supabase configuration.', 'provider_error');

    let response: Response;
    try {
        response = await fetch(`${supabaseUrl}/functions/v1/${name}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
            body: JSON.stringify(body),
        });
    } catch {
        throw new AiError(`Could not reach ${label}. Check your connection and try again.`, 'network');
    }

    const payload: unknown = await response.json().catch(() => null);

    if (!response.ok) {
        const parsedError = errorSchema.safeParse(payload);
        const details = parsedError.success ? parsedError.data : {};
        const code = details.code && knownCodes.has(details.code) ? (details.code as AiErrorCode) : codeForStatus(response.status);
        throw new AiError(details.error || `Request failed (${response.status})`, code);
    }

    const parsed = schema.safeParse(payload);
    if (!parsed.success) throw new AiError(`${label} returned an unexpected response.`, 'provider_error');
    return parsed.data;
}
