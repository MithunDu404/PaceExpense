// Server-side AI usage limiting, backed by the ai_usage table and the
// record_ai_usage / ai_usage_calls_since functions (see supabase/migrations).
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
  | { allowed: false; reason: 'daily_limit' | 'global_ceiling' };

export async function checkRateLimit(userId: string, endpoint: AIEndpoint): Promise<RateLimitResult> {
  const supabase = serviceClient();
  const today = new Date().toISOString().slice(0, 10);
  const monthStart = `${today.slice(0, 7)}-01`;

  const [userResult, monthResult] = await Promise.all([
    supabase
      .from('ai_usage')
      .select('calls')
      .eq('user_id', userId)
      .eq('day', today)
      .eq('endpoint', endpoint)
      .maybeSingle(),
    supabase.rpc('ai_usage_calls_since', { p_since: monthStart }),
  ]);

  if (userResult.error || monthResult.error) {
    // Usage infra not migrated yet — fail open rather than blocking every AI
    // call on tables/functions that haven't been provisioned.
    console.warn('checkRateLimit: ai_usage query failed, allowing request:', userResult.error?.message ?? monthResult.error?.message);
    return { allowed: true };
  }

  if ((userResult.data?.calls ?? 0) >= DAILY_LIMITS[endpoint]) {
    return { allowed: false, reason: 'daily_limit' };
  }

  if (Number(monthResult.data ?? 0) >= GLOBAL_MONTHLY_CALL_CEILING) {
    return { allowed: false, reason: 'global_ceiling' };
  }

  return { allowed: true };
}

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
