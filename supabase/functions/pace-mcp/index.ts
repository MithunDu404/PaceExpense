// Pace for voice agents. `npm run agent:build` makes core.js from src/agent, and server.js
// from server.ts with its library inside: one small file starts quicker than a package.
// @ts-types="./core.d.ts"
import { agent } from './core.js';
// @ts-types="./server.ts"
import { createHandler } from './server.js';
import type { Rpc } from './server.ts';

declare const EdgeRuntime: { waitUntil(work: Promise<unknown>): void };

const url = Deno.env.get('SUPABASE_URL') ?? '';
const key = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default;
if (!key) throw new Error('No default secret key. Create one in Supabase under Settings, API Keys.');

// Plain fetch instead of supabase-js keeps the cold start short.
const rpc: Rpc = async (name, args) => {
  const res = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: key, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`${name}: ${res.status} ${await res.text()}`);
  return res.json();
};

Deno.serve(createHandler(agent, rpc, { later: (work) => EdgeRuntime.waitUntil(work) }));
