import type { Transaction, Category, Budget, AppSettings, Goal } from '@/shared/types';
import type { SignInRequest } from '@/shared/lib/agentSignIn';

export const DEFAULT_CATEGORIES: Omit<Category, 'id'>[] = [
    { name: 'Food & Dining', icon: 'food', color: '#f97316', type: 'expense' },
    { name: 'Transport', icon: 'car', color: '#3b82f6', type: 'expense' },
    { name: 'Shopping', icon: 'shopping', color: '#ec4899', type: 'expense' },
    { name: 'Entertainment', icon: 'entertainment', color: '#8b5cf6', type: 'expense' },
    { name: 'Health & Medical', icon: 'health', color: '#ef4444', type: 'expense' },
    { name: 'Bills & Utilities', icon: 'utilities', color: '#eab308', type: 'expense' },
    { name: 'Education', icon: 'education', color: '#06b6d4', type: 'expense' },
    { name: 'Rent & Housing', icon: 'home', color: '#84cc16', type: 'expense' },
    { name: 'Travel', icon: 'travel', color: '#14b8a6', type: 'expense' },
    { name: 'Personal Care', icon: 'personal-care', color: '#f43f5e', type: 'expense' },
    { name: 'Salary', icon: 'salary', color: '#22c55e', type: 'income' },
    { name: 'Freelance', icon: 'freelance', color: '#10b981', type: 'income' },
    { name: 'Investments', icon: 'investments', color: '#6366f1', type: 'income' },
    { name: 'Gifts', icon: 'gifts', color: '#a855f7', type: 'both' },
    { name: 'Other', icon: 'other', color: '#94a3b8', type: 'both' },
];

export const DEFAULT_SETTINGS: AppSettings = {
    currency: 'INR',
    currencySymbol: '₹',
    theme: 'dark',
    monthlyIncomeGoal: 0,
    incomePinEnabled: false,
    incomePinHash: null,
    cycleStartDay: 1,
};

export const ENTRY_GONE = 'It was deleted somewhere else, so there is nothing to change.';

export interface RestoreData {
    transactions: Transaction[];
    categories: Category[];
    budgets: Budget[];
    goals: Goal[];
    settings: AppSettings;
}

export function checkRestoreAmounts(data: RestoreData): void {
    const empty = data.transactions.find(t => !(t.amount > 0));
    if (empty) throw new Error(`"${empty.description}" on ${empty.date.slice(0, 10)} has no amount above zero, which an account can't hold.`);
}

/** Everything a user has. `revision` moves with every change, wherever it was made. */
export interface UserData extends RestoreData {
    revision: number;
}

export interface SavedCopy {
    read(userId: string): Promise<UserData | null>;
    write(userId: string, data: UserData): Promise<void>;
    clear(): Promise<void>;
}

export interface AgentKey {
    id: string;
    name: string;
    showIncome: boolean;
    createdAt: string;
    lastUsedAt: string | null;
}

export interface AgentChange {
    id: string;
    agent: string;
    summary: string;
    at: string;
    undone: boolean;
}

export interface AgentAccess {
    /** Where an agent connects. */
    url: string;
    listKeys(): Promise<AgentKey[]>;
    /** Returns the key itself, which is never shown again: only its hash is stored. */
    createKey(name: string): Promise<string>;
    /** Lets an agent that signs in have a key. Returns the code it swaps for one. */
    approve(name: string, request: SignInRequest, showIncome: boolean): Promise<string>;
    setShowIncome(id: string, showIncome: boolean): Promise<void>;
    removeKey(id: string): Promise<void>;
    listChanges(): Promise<AgentChange[]>;
    undoChange(userId: string, id: string): Promise<'ok' | 'changed' | 'in_use' | 'nothing'>;
}

export interface DataLayer {
    /** Everything in one read, with the defaults added on a first run. Null when nothing changed since `known`. */
    loadUserData(userId: string, known: number | null): Promise<UserData | null>;
    /** What to show while the first read is on its way; null where reading is already instant. */
    savedCopy: SavedCopy | null;
    /** Changes an entry that is there. Fails when it was deleted meanwhile, instead of bringing it back. */
    saveTransaction(userId: string, transaction: Transaction): Promise<void>;
    /** New entries in one go: all or none. The last one counts as the newest. */
    addTransactions(userId: string, transactions: Transaction[]): Promise<void>;
    /** Changes to existing entries in one go: all or none. */
    saveTransactions(userId: string, transactions: Transaction[]): Promise<void>;
    deleteTransactions(userId: string, ids: string[]): Promise<void>;
    saveCategory(userId: string, category: Category): Promise<void>;
    /** Its entries, budgets and goals move to another category, or go on without one. */
    deleteCategory(userId: string, id: string, moveTo?: string): Promise<void>;
    saveBudget(userId: string, budget: Budget): Promise<void>;
    /** New budgets in one go: all or none, in this order. */
    addBudgets(userId: string, budgets: Budget[]): Promise<void>;
    deleteBudget(userId: string, id: string): Promise<void>;
    saveGoal(userId: string, goal: Goal): Promise<void>;
    deleteGoal(userId: string, id: string): Promise<void>;
    saveSettings(userId: string, settings: AppSettings): Promise<void>;
    /** A new month start day together with the monthly budgets it moves. */
    saveCycleStart(userId: string, settings: AppSettings, budgets: Budget[]): Promise<void>;
    /** Replaces everything the user has with this data, keeping its ids. All or nothing. */
    restoreUserData(userId: string, data: RestoreData): Promise<void>;
    /** Calls back when something outside this tab may have changed the data. Returns how to stop. */
    watchChanges(userId: string, onChange: () => void): () => void;
    /** Keys and activity of outside agents; null where none can reach the data. */
    agentAccess: AgentAccess | null;
}
