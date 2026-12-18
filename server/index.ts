// Pace for voice agents, as the Vercel function api/mcp.js serves it.
// `npm run agent:build` bundles this with the tools in src/agent.
import { agent } from '@/agent';
import { createHandler } from './mcp.ts';
import { createOAuth } from './oauth.ts';
import { NEON } from './neon.ts';
import { dataApi } from './rpc.ts';

interface VercelRequestContext {
  get?(): { waitUntil?(work: Promise<unknown>): void } | undefined;
}

// What waitUntil from @vercel/functions reads, without the package.
const later = (work: Promise<unknown>) =>
  (globalThis as { [key: symbol]: VercelRequestContext | undefined })[Symbol.for('@vercel/request-context')]?.get?.()?.waitUntil?.(work);

const rpc = dataApi(NEON);

export const handler = createHandler(agent, rpc, { later });
export const oauth = createOAuth(rpc);
