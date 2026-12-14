// The MCP server: checks the agent key, then hands each call to the tools in
// src/agent. It holds no state, and no AI runs here.
import { createMcpHandler, McpServer, type StandardSchemaWithJSON } from 'npm:@modelcontextprotocol/server@2.4.0';
import type { Agent, CommitResult, Snapshot, Store, UndoResult } from './contract.ts';

/** Calls one SQL function as the service role. */
export type Rpc = (name: string, args: Record<string, unknown>) => Promise<unknown>;

async function sha256(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** From `Authorization: Bearer …` or `x-api-key`, whichever the client can send. */
function keyFrom(req: Request): string | null {
  const bearer = req.headers.get('authorization')?.match(/^(?:Bearer\s+)?(pace_\S+)$/i)?.[1];
  return bearer ?? req.headers.get('x-api-key')?.trim() ?? null;
}

function storeFor(rpc: Rpc, hash: string): Store {
  return {
    snapshot: () => rpc('agent_snapshot', { p_key_hash: hash }) as Promise<Snapshot | null>,
    commit: (c) =>
      rpc('agent_commit', {
        p_key_hash: hash, p_tool: c.tool, p_summary: c.summary, p_changes: c.changes, p_fingerprint: c.fingerprint ?? null,
      }) as Promise<CommitResult>,
    undo: (id) => rpc('agent_undo', { p_key_hash: hash, p_id: id }) as Promise<UndoResult>,
  };
}

const unauthorized = () =>
  Response.json(
    { jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Missing or unknown agent key. Make one in Pace: Settings, Voice agent.' } },
    { status: 401 },
  );

export function createHandler(agent: Agent, rpc: Rpc, now: () => Date = () => new Date()) {
  return async (req: Request): Promise<Response> => {
    const key = keyFrom(req);
    if (!key) return unauthorized();
    const hash = await sha256(key);
    const store = storeFor(rpc, hash);

    const mcp = createMcpHandler(() => {
      const server = new McpServer({ name: 'pace', title: 'Pace', version: '1.0.0' }, { instructions: agent.instructions });
      for (const { name, inputSchema, ...info } of agent.tools) {
        server.registerTool(name, { ...info, inputSchema: inputSchema as StandardSchemaWithJSON }, async (args: unknown) => {
          const started = performance.now();
          try {
            const { text, isError } = await agent.run(name, args, store, now());
            console.log(`${name} ${isError ? 'refused' : 'ok'} ${Math.round(performance.now() - started)}ms`);
            return { content: [{ type: 'text' as const, text }], isError };
          } catch (err) {
            console.error(`${name} failed`, err);
            return { content: [{ type: 'text' as const, text: 'Pace could not answer just now. If this was a change, look at recent_changes before trying again: it may have been saved.' }], isError: true };
          }
        });
      }
      return server;
    });

    // The check runs beside the call to save a round trip. That is safe: every
    // read and write looks the key up again itself.
    const [valid, response] = await Promise.all([rpc('agent_key_valid', { p_key_hash: hash }), mcp.fetch(req)]);
    return valid === true ? response : unauthorized();
  };
}
