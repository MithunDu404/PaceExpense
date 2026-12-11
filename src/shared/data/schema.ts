import Dexie, { type Table } from 'dexie';

export interface LocalTransactionRow {
    id: string;
    userId: string;
    amount: number;
    type: 'income' | 'expense';
    categoryId: string;
    description: string;
    date: string;
    notes: string | null;
    tags: string[] | null;
    budgetId: string | null;
    currency?: string | null;
    createdAt: string;
}

export interface LocalCategoryRow {
    id: string;
    userId: string;
    name: string;
    icon: string;
    color: string;
    type: 'income' | 'expense' | 'both';
    createdAt: string;
}

export interface LocalBudgetRow {
    id: string;
    userId: string;
    name: string;
    categoryIds: string[];
    amount: number;
    month: string;
    timelineType: 'monthly' | 'custom';
    startDate: string | null;
    endDate: string | null;
    createdAt: string;
}

export interface LocalGoalRow {
    id: string;
    userId: string;
    name: string;
    targetAmount: number;
    currentAmount: number;
    deadline: string;
    categoryId: string | null;
    status: 'active' | 'completed' | 'expired';
    createdAt: string;
    updatedAt: string;
}

export interface LocalSettingsRow {
    id: string;
    userId: string;
    currency: string;
    currencySymbol: string;
    theme: 'light' | 'dark';
    monthlyIncomeGoal: number;
    incomePinEnabled: boolean;
    incomePinHash: string | null;
    /** Absent on rows written before pay cycles existed. */
    cycleStartDay?: number;
    updatedAt: string;
}

export class PaceLocalDatabase extends Dexie {
    transactions!: Table<LocalTransactionRow, string>;
    categories!: Table<LocalCategoryRow, string>;
    budgets!: Table<LocalBudgetRow, string>;
    goals!: Table<LocalGoalRow, string>;
    settings!: Table<LocalSettingsRow, string>;

    constructor() {
        super('pace_local_db');
        this.version(1).stores({
            transactions: 'id, userId, date, categoryId, budgetId, createdAt',
            categories: 'id, userId, name, createdAt',
            budgets: 'id, userId, month, createdAt',
            goals: 'id, userId, categoryId, status, createdAt',
            settings: 'id, userId',
        });
    }
}

export const localDb = new PaceLocalDatabase();
