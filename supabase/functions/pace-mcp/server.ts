// The MCP server: checks the agent key, then hands each call to the tools in
// src/agent. No AI runs here. Between calls it keeps the data it last read,
// and asks the database only whether that is still current.
import { createMcpHandler, McpServer, type StandardSchemaWithJSON } from 'npm:@modelcontextprotocol/server@2.4.0';
import type { Agent, CommitResult, Json, Snapshot, Store, UndoResult, UserData } from './contract.ts';

/** Calls one SQL function as the service role. */
export type Rpc = (name: string, args: Record<string, unknown>) => Promise<unknown>;

export interface HandlerOptions {
  now?: () => Date;
  /** Lets work finish after the reply has gone out. */
  later?: (work: Promise<unknown>) => void;
}

const CARD = 'ui://pace/entries';
const CARD_TYPE = 'text/html;profile=mcp-app';
/** Where Claude keeps the font it offers to cards. */
const FONTS = 'https://assets.claude.ai';

/** Passed on as it is: the tools check their own arguments, with words the model can act on. */
const plainSchema = (schema: Json): StandardSchemaWithJSON => ({
  '~standard': {
    version: 1,
    vendor: 'pace',
    validate: (value) => ({ value }),
    jsonSchema: { input: () => schema, output: () => schema },
  },
});

const KEPT_KEYS = 10;
const HOUR_MS = 3_600_000;

async function sha256(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** From `Authorization: Bearer …` or `x-api-key`, whichever the client can send. */
function keyFrom(req: Request): string | null {
  const bearer = req.headers.get('authorization')?.match(/^(?:Bearer\s+)?(pace_\S+)$/i)?.[1];
  return bearer ?? req.headers.get('x-api-key')?.trim() ?? null;
}

const unauthorized = () =>
  Response.json(
    { jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Missing or unknown agent key. Make one in Pace: Settings, Voice agent.' } },
    { status: 401 },
  );

export function createHandler(agent: Agent, rpc: Rpc, { now = () => new Date(), later = () => {} }: HandlerOptions = {}) {
  const kept = new Map<string, UserData>();

  const snapshot = async (hash: string): Promise<Snapshot | null> => {
    const known = kept.get(hash);
    const s = (await rpc('agent_snapshot', { p_key_hash: hash, p_known: known?.revision ?? null })) as Snapshot | null;
    if (!s) {
      kept.delete(hash);
      return null;
    }
    // A reply without the lists says that what is kept is still current.
    const data = known && !s.data.transactions ? known : s.data;
    if (kept.size >= KEPT_KEYS && !kept.has(hash)) kept.clear();
    kept.set(hash, data);
    return { ...s, data };
  };

  /** Reads ahead, so the next call finds its data here. */
  const warm = (hash: string) => later(snapshot(hash).catch((err) => console.error('Reading ahead failed', err)));

  const storeFor = (hash: string, first: Promise<Snapshot | null> | null): Store => {
    const write = async <T extends { status: string }>(name: string, args: Record<string, unknown>) => {
      const result = (await rpc(name, { p_key_hash: hash, ...args })) as T;
      if (result.status === 'ok') warm(hash);
      return result;
    };
    return {
      snapshot: () => {
        const s = first ?? snapshot(hash);
        first = null;
        return s;
      },
      commit: (c) => write<CommitResult>('agent_commit', { p_tool: c.tool, p_summary: c.summary, p_changes: c.changes, p_fingerprint: c.fingerprint ?? null }),
      undo: (id) => write<UndoResult>('agent_undo', { p_id: id }),
    };
  };

  const serve = (store: Store, req: Request) => createMcpHandler(() => {
    const server = new McpServer(
      { name: 'pace', title: 'Pace', version: '1.0.0' },
      { instructions: agent.instructions, cacheHints: { 'tools/list': { ttlMs: HOUR_MS, cacheScope: 'private' } } },
    );
    server.registerResource('Entry card', CARD, { mimeType: CARD_TYPE }, () => ({
      contents: [{ uri: CARD, mimeType: CARD_TYPE, text: agent.cardHtml, _meta: { ui: { prefersBorder: true, csp: { resourceDomains: [FONTS] } } } }],
    }));
    for (const { name, inputSchema, card: onCard, ...info } of agent.tools) {
      const ui = onCard === 'shown' ? { resourceUri: CARD } : onCard === 'only' ? { visibility: ['app'] } : null;
      server.registerTool(name, { ...info, inputSchema: plainSchema(inputSchema), ...(ui && { _meta: { ui } }) }, async (args: unknown) => {
        const started = performance.now();
        try {
          const { text, isError, card, change } = await agent.run(name, args, store, now());
          console.log(`${name} ${isError ? 'refused' : 'ok'} ${Math.round(performance.now() - started)}ms`);
          return {
            content: [{ type: 'text' as const, text }],
            isError,
            // What `_meta` holds reaches the card but not the model. Only the card calls its own tool.
            ...(onCard === 'only' ? { structuredContent: card } : change && { _meta: { card, change } }),
          };
        } catch (err) {
          console.error(`${name} failed`, err);
          return { content: [{ type: 'text' as const, text: 'Pace could not answer just now. If this was a change, look at recent_changes before trying again: it may have been saved.' }], isError: true };
        }
      });
    }
    return server;
  }).fetch(req);

  return async (req: Request): Promise<Response> => {
    const key = keyFrom(req);
    if (!key) return unauthorized();
    const hash = await sha256(key);

    // A tool needs the data anyway, and reading it checks the key in the same trip.
    if (req.method === 'POST' && (await req.clone().text()).includes('"tools/call"')) {
      const first = snapshot(hash);
      // A failed read is not a wrong key: the tool meets the same failure and says so.
      const known = await first.then((s) => s !== null, () => true);
      return known ? serve(storeFor(hash, first), req) : unauthorized();
    }

    // The rest only describes the tools, so a key seen before needs no new check.
    if (!kept.has(hash)) {
      if ((await rpc('agent_key_valid', { p_key_hash: hash })) !== true) return unauthorized();
      warm(hash);
    }
    return serve(storeFor(hash, null), req);
  };
}
