import { NEON } from './neon.ts';

const SENT = ['content-type', 'cookie', 'origin', 'user-agent'];
const RETURNED = ['content-type', 'set-auth-jwt'];

const only = (names: string[], from: Headers) => {
  const headers = new Headers();
  for (const name of names) {
    const value = from.get(name);
    if (value) headers.set(name, value);
  }
  return headers;
};

/** Passes a sign-in request on to Neon Auth. A plain rewrite can't: Vercel names this site in
 * x-forwarded-host, and Neon then answers INVALID_HOSTNAME. */
export async function signIn(request: Request): Promise<Response> {
  const path = new URL(request.url).searchParams.get('path') ?? '';
  if (!/^[\w-]+(\/[\w-]+)*$/.test(path)) return new Response(null, { status: 404 });
  const answer = await fetch(`${NEON.auth}/${path}`, {
    method: request.method,
    headers: only(SENT, request.headers),
    body: request.body ? await request.text() : undefined,
  });
  const headers = only(RETURNED, answer.headers);
  for (const cookie of answer.headers.getSetCookie()) headers.append('set-cookie', cookie);
  headers.set('cache-control', 'no-store');
  return new Response(answer.body, { status: answer.status, headers });
}
