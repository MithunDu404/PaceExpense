// How an agent that can't be given a key asks for one (OAuth 2.1 with PKCE). The approval page
// reads the request here; server/oauth.ts does the rest.

export const AUTHORIZE_PATH = '/authorize';

/** Gemini's own return address for custom apps. Google hands it only to the Gemini account it
 * names; other paths on this host belong to anybody's Google project. */
const GEMINI = /^https:\/\/oauth-redirect(-sandbox|-test)?\.googleusercontent\.com\/[ar]\/user_bound_custom-mcp-[\w.-]+$/;

export const isGemini = (redirectUri: string) => GEMINI.test(redirectUri);

export interface SignInRequest {
    clientId: string;
    redirectUri: string;
    challenge: string;
    state: string | null;
}

/** Null when Pace must not answer it: who asks is unknown, or the proof of who asked (PKCE) is missing. */
export function readSignIn(search: string, mcpUrl: string): SignInRequest | null {
    const q = new URLSearchParams(search);
    const clientId = q.get('client_id');
    const redirectUri = q.get('redirect_uri');
    const challenge = q.get('code_challenge');
    // A key is only ever for Pace: another server naming Pace as its sign-in must not get one.
    const elsewhere = q.getAll('resource').some(r => r.replace(/\/$/, '') !== mcpUrl);
    if (!clientId || !redirectUri || !isGemini(redirectUri) || elsewhere) return null;
    if (q.get('response_type') !== 'code' || q.get('code_challenge_method') !== 'S256' || !challenge || !/^[\w-]{43}$/.test(challenge)) return null;
    return { clientId, redirectUri, challenge, state: q.get('state') };
}

/** Where the browser goes with the answer. */
export function answerUrl({ redirectUri, state }: SignInRequest, answer: { code: string } | { error: string }): string {
    const url = new URL(redirectUri);
    for (const [name, value] of Object.entries(answer)) url.searchParams.set(name, value);
    if (state !== null) url.searchParams.set('state', state);
    return url.href;
}
