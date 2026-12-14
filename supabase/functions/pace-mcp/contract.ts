// What the tools (src/agent, bundled into core.js) and this function agree on.

export type Json = Record<string, unknown>;

export interface Snapshot {
  userId: string;
  showIncome: boolean;
  timezone: string;
  settings: Json | null;
  transactions: Json[];
  categories: Json[];
  budgets: Json[];
  goals: Json[];
  /** `income` marks a change to an income entry or the income goal. */
  changes: { id: string; summary: string; at: string; undone: boolean; income: boolean }[];
}

/** One row to write (`after`, merged over what is there) or to delete (null). */
export interface Change {
  table: 'transactions' | 'categories' | 'budgets' | 'goals' | 'settings';
  id: string;
  after: Json | null;
}

export interface Commit {
  tool: string;
  summary: string;
  changes: Change[];
  /** Set when running the same request twice would count something twice. */
  fingerprint?: string;
}

export interface CommitResult {
  status: 'ok' | 'duplicate' | 'unauthorized';
  id?: string;
  summary?: string;
}

export interface UndoResult {
  status: 'ok' | 'nothing' | 'changed' | 'in_use' | 'unauthorized';
  summary?: string;
}

export interface Store {
  /** Null when the key is unknown. */
  snapshot(): Promise<Snapshot | null>;
  commit(commit: Commit): Promise<CommitResult>;
  undo(id: string | null): Promise<UndoResult>;
}

export interface ToolInfo {
  name: string;
  title: string;
  description: string;
  /** A Zod schema, which the MCP library turns into JSON Schema. */
  inputSchema: unknown;
  annotations: { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean };
}

export interface Agent {
  instructions: string;
  tools: ToolInfo[];
  /** Runs one tool. Error replies are worded for the model to act on. */
  run(tool: string, args: unknown, store: Store, now: Date): Promise<{ text: string; isError: boolean }>;
}
