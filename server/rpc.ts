import type { Rpc } from './mcp.ts';

const MINUTE_MS = 60_000;

/** Calls SQL functions through Neon's Data API as `anonymous`. The token says nothing
 * about who is asking: the functions check the agent key themselves. */
export function dataApi({ data, auth }: { data: string; auth: string }): Rpc {
  let token: Promise<{ token: string; until: number }> | null = null;

  const newToken = async () => {
    const res = await fetch(`${auth}/token/anonymous`);
    if (!res.ok) throw new Error(`Neon gave no token: ${res.status} ${await res.text()}`);
    const { token, expires_at } = (await res.json()) as { token: string; expires_at: number };
    return { token, until: expires_at * 1000 - MINUTE_MS };
  };
  const currentToken = async () => {
    if (token && (await token).until < Date.now()) token = null;
    token ??= newToken().catch((err) => {
      token = null;
      throw err;
    });
    return (await token).token;
  };

  return async (name, args) => {
    const res = await fetch(`${data}/rpc/${name}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await currentToken()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    if (res.status === 401) token = null;
    if (!res.ok) throw new Error(`${name}: ${res.status} ${await res.text()}`);
    return res.json();
  };
}
