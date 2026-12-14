// Server-side AI usage limiting, backed by the ai_usage table and the
// reserve_ai_call / record_ai_usage functions (see supabase/migrations).
// Uses the service-role key so it can read/write a global picture across all
// users regardless of RLS.

import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

export type AIEndpoint = 'chat' | 'capture-text' | 'capture-vision';

const DAILY_LIMITS: Record<AIEndpoint, number> = {
  chat: 60,
  'capture-text': 100,
  'capture-vision': 30,
};

// Safety valve across all users/endpoints combined — protects the shared
// Gemini/OpenRouter key from a bug or runaway loop, not just per-user abuse.
const GLOBAL_MONTHLY_CALL_CEILING = 5000;

function serviceClient() {
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  return createClient(url, key);
}

export type RateLimitResult =
  | { allowed: true }
  | { allowed: false; reason: 'daily_limit' | 'global_ceiling' | 'unavailable' };

/** Counts the call against the limits before the model runs. Anything but a
 * clear "ok" refuses it, so a database problem can't open the shared key. */
export async function reserveCall(userId: string, endpoint: AIEndpoint): Promise<RateLimitResult> {
  const { data, error } = await serviceClient().rpc('reserve_ai_call', {
    p_user_id: userId,
    p_endpoint: endpoint,
    p_daily_limit: DAILY_LIMITS[endpoint],
    p_month_limit: GLOBAL_MONTHLY_CALL_CEILING,
  });
  if (data === 'ok') return { allowed: true };
  if (data === 'daily_limit' || data === 'global_ceiling') return { allowed: false, reason: data };
  console.error('reserveCall: reserve_ai_call failed, refusing request:', error?.message ?? data);
  return { allowed: false, reason: 'unavailable' };
}

/** Adds the tokens of a call reserveCall already counted. */
export async function recordUsage(
  userId: string,
  endpoint: AIEndpoint,
  inputTokens = 0,
  outputTokens = 0,
): Promise<void> {
  const { error } = await serviceClient().rpc('record_ai_usage', {
    p_user_id: userId,
    p_endpoint: endpoint,
    p_input: inputTokens,
    p_output: outputTokens,
  });

  if (error) {
    // Usage tracking must never block the actual response — log and move on.
    console.warn('recordUsage failed:', error.message);
  }
}
