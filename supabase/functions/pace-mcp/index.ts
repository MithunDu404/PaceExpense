// Pace for voice agents. core.js is built from src/agent by `npm run agent:build`.
// @ts-types="./core.d.ts"
import { agent } from './core.js';
import { createHandler, type Rpc } from './server.ts';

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

Deno.serve(createHandler(agent, rpc));
