import { expect, test } from 'vitest';
import { answerUrl, readSignIn } from './agentSignIn';

const MCP = 'https://pace.test/api/mcp';
const BACK = 'https://oauth-redirect.googleusercontent.com/r/user_bound_custom-mcp-123-pace_test';
const good = { response_type: 'code', client_id: 'c', redirect_uri: BACK, code_challenge: 'a'.repeat(43), code_challenge_method: 'S256', state: 's&=1' };
const read = (change: Record<string, string> = {}) => readSignIn(`?${new URLSearchParams({ ...good, ...change })}`, MCP);

test('reads a request from Gemini and answers it with its state untouched', () => {
    const request = read({ resource: `${MCP}/`, scope: 'anything' })!;
    expect(request.clientId).toBe('c');
    const url = new URL(answerUrl(request, { code: 'x' }));
    expect(url.origin + url.pathname).toBe(BACK);
    expect(Object.fromEntries(url.searchParams)).toEqual({ code: 'x', state: 's&=1' });
});

test.each([
    ['another site', { redirect_uri: 'https://evil.test/r/user_bound_custom-mcp-1' }],
    ['a lookalike host', { redirect_uri: 'https://oauth-redirect.googleusercontent.com.evil.test/r/user_bound_custom-mcp-1' }],
    ['a host hidden behind a user name', { redirect_uri: 'https://oauth-redirect.googleusercontent.com@evil.test/r/user_bound_custom-mcp-1' }],
    ['somebody’s Google project', { redirect_uri: 'https://oauth-redirect.googleusercontent.com/r/their-project' }],
    ['a path that climbs out', { redirect_uri: `${BACK}/../../their-project` }],
    ['a key meant for another server', { resource: 'https://evil.test/mcp' }],
    ['no PKCE', { code_challenge: '' }],
    ['plain PKCE', { code_challenge_method: 'plain' }],
    ['a token instead of a code', { response_type: 'token' }],
])('refuses %s', (_, change) => {
    expect(read(change)).toBeNull();
});
