// The MCP server: checks the agent key, then hands each call to the tools in
// src/agent. No AI runs here. Between calls it keeps the data it last read,
// and asks the database only whether that is still current.
import { createMcpHandler, McpServer, type StandardSchemaWithJSON } from '@modelcontextprotocol/server';
import { challenge } from './oauth.ts';
import type { Agent, CommitResult, Json, Snapshot, Store, UndoResult, UserData } from '@/agent/contract';

/** Calls one SQL function in db/schema.sql. */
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

/** From `Authorization: Bearer …` or `x-api-key`, whichever the client can send. */
function keyFrom(req: Request): string | null {
  const bearer = req.headers.get('authorization')?.match(/^(?:Bearer\s+)?(pace_\S+)$/i)?.[1];
  return bearer ?? req.headers.get('x-api-key')?.trim() ?? null;
}

const unauthorized = (req: Request) =>
  Response.json(
    { jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Missing or unknown agent key. Make one in Pace: Settings, Voice agent.' } },
    { status: 401, headers: { 'www-authenticate': challenge(req) } },
  );

export function createHandler(agent: Agent, rpc: Rpc, { now = () => new Date(), later = () => {} }: HandlerOptions = {}) {
  const kept = new Map<string, { data: UserData; showIncome: boolean }>();

  const snapshot = async (key: string): Promise<Snapshot | null> => {
    const known = kept.get(key);
    const read = async (revision: number | null) => (await rpc('agent_snapshot', { p_key: key, p_known: revision })) as Snapshot | null;
    let s = await read(known?.data.revision ?? null);
    // What is kept holds only what the key was allowed to see at the time.
    if (s && known && !s.data.transactions && s.showIncome !== known.showIncome) s = await read(null);
    if (!s) {
      kept.delete(key);
      return null;
    }
    // A reply without the lists says that what is kept is still current.
    const data = known && !s.data.transactions ? known.data : s.data;
    if (kept.size >= KEPT_KEYS && !kept.has(key)) kept.clear();
    kept.set(key, { data, showIncome: s.showIncome });
    return { ...s, data };
  };

  /** Reads ahead, so the next call finds its data here. */
  const warm = (key: string) => later(snapshot(key).catch((err) => console.error('Reading ahead failed', err)));

  const storeFor = (key: string, first: Promise<Snapshot | null> | null): Store => {
    const write = async <T extends { status: string }>(name: string, args: Record<string, unknown>) => {
      const result = (await rpc(name, { p_key: key, ...args })) as T;
      if (result.status === 'ok') warm(key);
      return result;
    };
    return {
      snapshot: () => {
        const s = first ?? snapshot(key);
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
    if (!key) return unauthorized(req);

    // A tool needs the data anyway, and reading it checks the key in the same trip.
    if (req.method === 'POST' && (await req.clone().text()).includes('"tools/call"')) {
      const first = snapshot(key);
      // A failed read is not a wrong key: the tool meets the same failure and says so.
      const known = await first.then((s) => s !== null, () => true);
      return known ? serve(storeFor(key, first), req) : unauthorized(req);
    }

    // The rest only describes the tools, so a key seen before needs no new check.
    if (!kept.has(key)) {
      if ((await rpc('agent_key_valid', { p_key: key })) !== true) return unauthorized(req);
      warm(key);
    }
    return serve(storeFor(key, null), req);
  };
}
