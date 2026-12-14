import { afterEach, expect, test, vi } from 'vitest';
import { neonUrls } from './neon.ts';
import { dataApi } from './rpc.ts';

const DATA = 'https://ep-a-b.apirest.c-2.ap-southeast-1.aws.neon.tech/neondb/rest/v1';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test('works out the sign-in address from the Data API URL', () => {
  const urls = { data: DATA, auth: 'https://ep-a-b.neonauth.c-2.ap-southeast-1.aws.neon.tech/neondb/auth' };
  expect(neonUrls(DATA)).toEqual(urls);
  expect(neonUrls(` ${DATA}/ `)).toEqual(urls);
});

test('refuses a connection string without repeating it, and anything else that is not a Data API URL', () => {
  for (const secret of ['postgresql://neondb_owner:npg_secret@ep-a-b.aws.neon.tech/neondb', 'https://neondb_owner:npg_secret@ep-a-b.aws.neon.tech/neondb']) {
    expect(() => neonUrls(secret)).toThrow(/database password/);
    expect(() => neonUrls(secret)).not.toThrow(/npg_secret/);
  }
  for (const wrong of [undefined, '', 'https://ep-a-b.aws.neon.tech/neondb', DATA.replace('apirest', 'neonauth')]) {
    expect(() => neonUrls(wrong)).toThrow(/Data API URL/);
  }
});

test('the agent’s server asks for a token once, and again when it runs out', async () => {
  vi.useFakeTimers({ now: 0 });
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url.endsWith('/token/anonymous')) return Response.json({ token: `t${asked.length}`, expires_at: Date.now() / 1000 + 900 });
    asked.push(`${url.split('/').pop()} ${new Headers(init?.headers).get('authorization')} ${init?.body}`);
    return Response.json(true);
  });
  const rpc = dataApi(neonUrls(DATA));
  await Promise.all([rpc('a', { p: 1 }), rpc('b', {})]);
  vi.setSystemTime(800_000);
  await rpc('c', {});
  vi.setSystemTime(850_000);
  await rpc('d', {});
  expect(asked).toEqual(['a Bearer t0 {"p":1}', 'b Bearer t0 {}', 'c Bearer t0 {}', 'd Bearer t3 {}']);
});
