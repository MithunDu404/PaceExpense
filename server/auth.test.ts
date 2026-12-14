import { afterEach, expect, test, vi } from 'vitest';
import { signIn } from './auth.ts';
import { NEON } from './neon.ts';

afterEach(() => vi.unstubAllGlobals());

test('passes a sign-in on without saying which site it came through, and brings the cookies back', async () => {
  const asked: { url: string; method?: string; headers: Record<string, string>; body: unknown }[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    asked.push({ url, method: init.method, headers: Object.fromEntries(new Headers(init.headers)), body: init.body });
    const headers = new Headers({ 'content-type': 'application/json', 'content-encoding': 'br', 'set-auth-jwt': 'a.b.c' });
    headers.append('set-cookie', 'one=1; HttpOnly');
    headers.append('set-cookie', 'two=2; HttpOnly');
    return new Response('{"code":"X"}', { status: 401, headers });
  });
  const answer = await signIn(new Request('https://pace.example/api/auth?path=sign-in/email', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: 'one=0', origin: 'https://pace.example', 'x-forwarded-host': 'pace.example', 'x-vercel-id': 'bom1' },
    body: '{"email":"a@b.co"}',
  }));
  expect(asked).toEqual([{
    url: `${NEON.auth}/sign-in/email`,
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: 'one=0', origin: 'https://pace.example' },
    body: '{"email":"a@b.co"}',
  }]);
  expect(answer.status).toBe(401);
  expect(await answer.json()).toEqual({ code: 'X' });
  expect(answer.headers.getSetCookie()).toEqual(['one=1; HttpOnly', 'two=2; HttpOnly']);
  expect(Object.fromEntries([...answer.headers].filter(([name]) => name !== 'set-cookie')))
    .toEqual({ 'content-type': 'application/json', 'set-auth-jwt': 'a.b.c', 'cache-control': 'no-store' });
});

test('goes nowhere but Neon Auth', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  for (const path of ['', '../rest/v1', 'https://evil.test', 'a?b=c', '/a', 'a//b']) {
    expect((await signIn(new Request(`https://pace.example/api/auth?path=${encodeURIComponent(path)}`))).status).toBe(404);
  }
  expect(fetch).not.toHaveBeenCalled();
});
