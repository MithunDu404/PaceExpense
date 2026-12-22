// What the tools here and the server (server/mcp.ts) agree on.

export type Json = Record<string, unknown>;

/** Everything a user has, as the SQL function user_data sends it. Entries are
 * one list per column; `revision` moves with every change. */
export interface UserData {
  revision: number;
  settings: Json | null;
  transactions: Record<string, unknown[]>;
  categories: Json[];
  budgets: Json[];
  goals: Json[];
}

export interface Snapshot {
  userId: string;
  showIncome: boolean;
  timezone: string;
  data: UserData;
  /** `income` marks a change to an income entry or the income goal. */
  changes: { id: string; summary: string; at: string; undone: boolean; income: boolean }[];
}

/** One row to write (`after`, merged over what is there) or to delete (null). */
export interface Change {
  table: 'transactions' | 'categories' | 'budgets' | 'goals' | 'settings';
  id: string;
  after: Json | null;
  /** What the changed fields held when the change was worked out. The database refuses it if they moved on. */
  was?: Json;
}

export interface Commit {
  tool: string;
  summary: string;
  changes: Change[];
  /** Set when running the same request twice would count something twice. */
  fingerprint?: string;
}

export interface CommitResult {
  /** 'stale': the data changed since it was read, so nothing was saved. */
  status: 'ok' | 'duplicate' | 'stale' | 'unauthorized';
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
  /** Plain JSON Schema. `run` checks the arguments itself. */
  inputSchema: Json;
  annotations: { readOnlyHint: boolean; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean };
  /** 'shown': clients that can show the card under its result do. 'only': for the card itself, hidden from the model. */
  card?: 'shown' | 'only';
}

export interface Reply {
  /** What the model reads. */
  text: string;
  isError: boolean;
  /** What the card shows. The model never gets it, so it costs no tokens. */
  card?: Json;
  /** Id of the saved change, for the card's undo. */
  change?: string;
}

export interface Agent {
  instructions: string;
  tools: ToolInfo[];
  /** The page that shows saved entries inside the chat (MCP Apps). */
  cardHtml: string;
  /** Runs one tool. Error replies are worded for the model to act on. */
  run(tool: string, args: unknown, store: Store, now: Date): Promise<Reply>;
}
