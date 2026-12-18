// Sign-in for agents that only speak OAuth, such as Gemini. The app's own page asks the user
// (src/features/agent-sign-in); this hands out an ordinary agent key for that approval.
import { createHash, randomBytes } from 'node:crypto';
import { AUTHORIZE_PATH, isGemini } from '@/shared/lib/agentSignIn';
import type { Rpc } from './mcp.ts';

const MONTH_S = 30 * 24 * 3600;
const WITH_SECRET = 'secret-';

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const refuse = (error: string, description: string, status = 400) => reply({ error, error_description: description }, status);
const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

/** Says where to sign in, to a client that came to the MCP address without a key. */
export const challenge = (req: Request) =>
  `Bearer resource_metadata="${new URL(req.url).origin}/.well-known/oauth-protected-resource/api/mcp"`;

/** Nothing is stored about a client: the id of one with a secret is that secret's hash. */
async function register(req: Request) {
  const asked = (await req.json().catch(() => null)) as { redirect_uris?: unknown; token_endpoint_auth_method?: unknown; client_name?: unknown } | null;
  const uris = Array.isArray(asked?.redirect_uris) ? asked.redirect_uris.filter((u): u is string => typeof u === 'string' && isGemini(u)) : [];
  if (!uris.length) return refuse('invalid_redirect_uri', 'Pace only lets Gemini sign in this way. Other agents use a key from Settings, Voice agent.');

  const method = asked?.token_endpoint_auth_method ?? 'client_secret_basic';
  const secret = method === 'none' ? null : randomBytes(32).toString('hex');
  return reply({
    client_id: secret ? WITH_SECRET + sha256(secret) : `public-${randomBytes(16).toString('hex')}`,
    client_id_issued_at: Math.floor(Date.now() / 1000),
    ...(secret && { client_secret: secret, client_secret_expires_at: 0 }),
    ...(typeof asked?.client_name === 'string' && { client_name: asked.client_name }),
    redirect_uris: uris,
    token_endpoint_auth_method: method,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
  }, 201);
}

function clientFrom(req: Request, form: URLSearchParams) {
  const basic = req.headers.get('authorization')?.match(/^Basic\s+(\S+)$/i)?.[1];
  if (!basic) return { id: form.get('client_id'), secret: form.get('client_secret') };
  const [id, secret] = new URLSearchParams(`a=${Buffer.from(basic, 'base64').toString().replace(':', '&b=')}`).values();
  return { id, secret };
}

async function token(req: Request, form: URLSearchParams, rpc: Rpc) {
  const { id, secret } = clientFrom(req, form);
  if (!id || (id.startsWith(WITH_SECRET) && id !== WITH_SECRET + sha256(secret ?? ''))) return refuse('invalid_client', 'Unknown client.', 401);

  // The key lasts until it is removed in Settings, so it also serves as its own refresh token.
  const grant = (key: string) => reply({ access_token: key, token_type: 'Bearer', expires_in: MONTH_S, refresh_token: key });

  if (form.get('grant_type') === 'refresh_token') {
    const key = form.get('refresh_token');
    return key && (await rpc('agent_key_valid', { p_key: key })) === true ? grant(key) : refuse('invalid_grant', 'This key was removed in Pace.');
  }
  if (form.get('grant_type') !== 'authorization_code') return refuse('unsupported_grant_type', 'Use authorization_code or refresh_token.');

  const code = form.get('code');
  const redirectUri = form.get('redirect_uri');
  const verifier = form.get('code_verifier');
  if (!code || !redirectUri || !verifier) return refuse('invalid_request', 'code, redirect_uri and code_verifier are all needed.');
  const key = await rpc('agent_exchange', { p_code: code, p_client_id: id, p_redirect_uri: redirectUri, p_verifier: verifier });
  return typeof key === 'string' ? grant(key) : refuse('invalid_grant', 'This approval is wrong, used or too old. Connect again.');
}

async function answer(req: Request, rpc: Rpc): Promise<Response> {
  const { origin, searchParams } = new URL(req.url);
  const path = searchParams.get('path');
  if (req.method === 'GET') {
    if (path === 'oauth-protected-resource') {
      return reply({ resource: `${origin}/api/mcp`, authorization_servers: [origin], bearer_methods_supported: ['header'], resource_name: 'Pace' });
    }
    if (path === 'oauth-authorization-server') {
      const methods = ['none', 'client_secret_post', 'client_secret_basic'];
      return reply({
        issuer: origin,
        authorization_endpoint: origin + AUTHORIZE_PATH,
        token_endpoint: `${origin}/api/oauth/token`,
        registration_endpoint: `${origin}/api/oauth/register`,
        revocation_endpoint: `${origin}/api/oauth/revoke`,
        response_types_supported: ['code'],
        grant_types_supported: ['authorization_code', 'refresh_token'],
        code_challenge_methods_supported: ['S256'],
        token_endpoint_auth_methods_supported: methods,
        revocation_endpoint_auth_methods_supported: methods,
      });
    }
  }
  if (req.method === 'POST') {
    if (path === 'register') return register(req);
    if (path === 'token') return token(req, new URLSearchParams(await req.text()), rpc);
    if (path === 'revoke') {
      const key = new URLSearchParams(await req.text()).get('token');
      if (key) await rpc('agent_sign_out', { p_key: key });
      return reply({});
    }
  }
  return refuse('not_found', 'Nothing here.', 404);
}

export const createOAuth = (rpc: Rpc) => async (req: Request): Promise<Response> => {
  const step = `oauth ${req.method} ${new URL(req.url).searchParams.get('path')}`;
  try {
    const res = await answer(req, rpc);
    console.log(step, res.status);
    return res;
  } catch (err) {
    console.error(`${step} failed`, err);
    return refuse('server_error', 'Pace could not answer just now.', 500);
  }
};
