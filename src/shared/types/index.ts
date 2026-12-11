// Types for the Expense Tracker App

export type TransactionType = 'income' | 'expense';

export interface Category {
    id: string;
    name: string;
    icon: string;
    color: string;
    type: TransactionType | 'both';
}

export interface Transaction {
    id: string;
    amount: number;
    type: TransactionType;
    categoryId: string;
    description: string;
    date: string; // ISO date string
    notes?: string;
    tags?: string[];
    budgetId?: string; // manual budget assignment; if absent, auto-resolved by category
    currency?: string; // ISO 4217; absent means the user's settings currency
}

export interface Budget {
    id: string;
    name: string;           // e.g. "Internship", "Vacation"
    categoryIds: string[];  // categories that auto-capture into this budget; empty = manual-only
    amount: number;
    month: string; // 'YYYY-MM' — used when timelineType is 'monthly'
    timelineType: 'monthly' | 'custom';
    startDate?: string;
    endDate?: string;
}

export interface AppSettings {
    currency: string;
    currencySymbol: string;
    theme: 'light' | 'dark';
    monthlyIncomeGoal: number;
    incomePinEnabled: boolean;
    incomePinHash: string | null;
    /** Day the budgeting month starts on, 1–28 (payday); 1 = calendar months. */
    cycleStartDay: number;
}

export type GoalStatus = 'active' | 'completed' | 'expired';

export interface Goal {
    id: string;
    name: string;
    targetAmount: number;
    currentAmount: number;
    deadline: string; // ISO date string (YYYY-MM-DD)
    categoryId?: string; // optional linked category
    status: GoalStatus;
    createdAt: string; // ISO timestamp
    updatedAt: string; // ISO timestamp
}

export interface MonthlyStats {
    month: string;
    totalIncome: number;
    totalExpense: number;
    balance: number;
}
