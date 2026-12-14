import { afterEach, expect, test, vi } from 'vitest';
import { NEON } from './neon.ts';
import { dataApi } from './rpc.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test('the address in vercel.json gives both services, and holds no password', () => {
  expect(NEON.auth).toMatch(/^https:\/\/[^/@]+\.neonauth\.[^/@]+\/\w+\/auth$/);
  expect(NEON.data).toMatch(/^https:\/\/[^/@]+\.apirest\.[^/@]+\/\w+\/rest\/v1$/);
});

test('the agent’s server asks for a token once, and again when it runs out', async () => {
  vi.useFakeTimers({ now: 0 });
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url.endsWith('/token/anonymous')) return Response.json({ token: `t${asked.length}`, expires_at: Date.now() / 1000 + 900 });
    asked.push(`${url.split('/').pop()} ${new Headers(init?.headers).get('authorization')} ${init?.body}`);
    return Response.json(true);
  });
  const rpc = dataApi(NEON);
  await Promise.all([rpc('a', { p: 1 }), rpc('b', {})]);
  vi.setSystemTime(800_000);
  await rpc('c', {});
  vi.setSystemTime(850_000);
  await rpc('d', {});
  expect(asked).toEqual(['a Bearer t0 {"p":1}', 'b Bearer t0 {}', 'c Bearer t0 {}', 'd Bearer t3 {}']);
});
