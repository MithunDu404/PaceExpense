import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';

export type TransactionRow = {
  id: string;
  amount: number;
  type: 'income' | 'expense';
  category_id: string;
  description: string;
  date: string;
  budget_id?: string | null;
};

export type BudgetRow = {
  id: string;
  name: string | null;
  category_ids: string[] | null;
  amount: number;
  month: string | null;
  timeline_type: 'monthly' | 'custom' | null;
  start_date: string | null;
  end_date: string | null;
};

export type GoalRow = {
  id: string;
  name: string;
  target_amount: number;
  current_amount: number | null;
  deadline: string;
  status: string | null;
  created_at: string;
  updated_at: string;
};

export type CategoryRow = {
  id: string;
  name: string;
};

export type MonthlySummaryRow = {
  month: string;
  type: 'income' | 'expense';
  category_id: string;
  total: number;
  tx_count: number;
};

export type FinanceContextPayload = {
  meta: {
    generatedAt: string;
    /** The budgeting month today falls in, named after the month it starts in. */
    month: string;
    from: string;
    to: string;
  };
  /** Exact totals for meta.month, computed in Postgres over every transaction. */
  summary: {
    income: number;
    expense: number;
    balance: number;
    transactions: number;
    activeBudgets: number;
    activeGoals: number;
    recurringBills: number;
  };
  /** Exact per-month totals for the last TREND_MONTHS months, oldest first. */
  trend: Array<{ m: string; i: number; e: number }>;
  /** Exact expense totals by category for meta.month, largest first. */
  cat: Array<{ n: string; e: number }>;
  tx: Array<[string, 'i' | 'e', number, string, string]>;
  bd: Array<{
    i: string;
    n: string;
    a: number;
    s: number;
    r: number;
    m?: string;
    t?: 'monthly' | 'custom';
    c?: string[];
  }>;
  go: Array<{
    i: string;
    n: string;
    t: number;
    c: number;
    d: string;
    s: string;
  }>;
  rb: Array<{
    d: string;
    a: number;
    p: string;
    n: number;
    interval: number;
    next: string;
  }>;
};

const TREND_MONTHS = 6;
const SAMPLE_SIZE = 60;
const RECURRING_SCAN_SIZE = 120;
const PAGE_SIZE = 1000;

function toMinor(amount: number): number {
  return Math.round(amount * 100);
}

function sumMoney(amounts: Iterable<number>): number {
  let minor = 0;
  for (const amount of amounts) minor += toMinor(amount);
  return minor / 100;
}

export function monthKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** The user's own date, which near midnight isn't the server's. Anything that
 * can't be today somewhere in the world is ignored. */
export function localToday(value: unknown, now = new Date()): string {
  const near = [-1, 0, 1].map((days) => isoDate(new Date(now.getTime() + days * 86_400_000)));
  return typeof value === 'string' && near.includes(value) ? value : isoDate(now);
}

/** The last `count` budgeting months up to the one holding `today`, oldest first. */
export function recentPeriods(today: string, startDay: number, count: number): string[] {
  const [year, month, day] = today.split('-').map(Number);
  const current = day >= startDay ? month - 1 : month - 2;
  return Array.from({ length: count }, (_, index) => monthKey(new Date(Date.UTC(year, current - (count - 1 - index), 1))));
}

export function normalizeDescription(description: string): string {
  return description
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b\d+\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Inclusive YYYY-MM-DD bounds of a budget's timeline, or null if it has none.
 * A monthly budget covers the budgeting month that starts on `startDay` of its
 * month (settings.cycle_start_day), like the client's shared/lib/cycle.ts. */
export function budgetRange(budget: BudgetRow, startDay: number): { start: string; end: string } | null {
  if (budget.timeline_type === 'custom' && budget.start_date && budget.end_date) {
    return { start: budget.start_date, end: budget.end_date };
  }
  if (!budget.month) return null;
  return /^\d{4}-\d{2}$/.test(budget.month) ? periodRange(budget.month, startDay) : null;
}

function periodRange(key: string, startDay: number): { start: string; end: string } {
  const [year, month] = key.split('-').map(Number);
  return {
    start: isoDate(new Date(Date.UTC(year, month - 1, startDay))),
    end: isoDate(new Date(Date.UTC(year, month, startDay - 1))),
  };
}

export function isBudgetActive(budget: BudgetRow, today: string, startDay: number): boolean {
  const range = budgetRange(budget, startDay);
  return range !== null && today >= range.start && today <= range.end;
}

/** Same rule as the client's resolveTransactionBudget: an explicit budget_id
 * wins; otherwise the first budget (creation order) whose categories include
 * the transaction's category and whose timeline contains its date. */
export function resolveBudgetId(transaction: TransactionRow, budgets: BudgetRow[], startDay: number): string | undefined {
  if (transaction.budget_id) return transaction.budget_id;
  if (transaction.type !== 'expense') return undefined;
  for (const budget of budgets) {
    if (!budget.category_ids?.includes(transaction.category_id)) continue;
    const range = budgetRange(budget, startDay);
    if (range && transaction.date >= range.start && transaction.date <= range.end) return budget.id;
  }
  return undefined;
}

export function budgetSpend(transactions: TransactionRow[], budgets: BudgetRow[], startDay: number): Map<string, number> {
  const minorByBudget = new Map<string, number>();
  for (const transaction of transactions) {
    if (transaction.type !== 'expense') continue;
    const budgetId = resolveBudgetId(transaction, budgets, startDay);
    if (!budgetId) continue;
    minorByBudget.set(budgetId, (minorByBudget.get(budgetId) ?? 0) + toMinor(transaction.amount));
  }
  return new Map([...minorByBudget].map(([id, minor]) => [id, minor / 100]));
}

function estimateNextOccurrence(dates: string[]): { interval: number; next: string } {
  if (dates.length < 2) {
    const last = new Date(`${dates[0]}T00:00:00Z`);
    last.setUTCDate(last.getUTCDate() + 30);
    return { interval: 30, next: isoDate(last) };
  }

  const sorted = [...dates]
    .map((value) => new Date(`${value}T00:00:00Z`).getTime())
    .sort((a, b) => a - b);
  const gaps = [] as number[];
  for (let index = 1; index < sorted.length; index += 1) {
    gaps.push(Math.max(1, Math.round((sorted[index] - sorted[index - 1]) / 86_400_000)));
  }
  const interval = Math.max(1, Math.round(gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length));
  const lastDate = new Date(sorted[sorted.length - 1]);
  lastDate.setUTCDate(lastDate.getUTCDate() + interval);
  return { interval, next: isoDate(lastDate) };
}

export function detectRecurringBills(transactions: TransactionRow[]): FinanceContextPayload['rb'] {
  const groups = new Map<string, TransactionRow[]>();

  for (const transaction of transactions) {
    if (transaction.type !== 'expense') continue;
    const normalized = normalizeDescription(transaction.description);
    if (!normalized) continue;
    const bucketKey = `${transaction.amount}|${normalized}`;
    const bucket = groups.get(bucketKey) ?? [];
    bucket.push(transaction);
    groups.set(bucketKey, bucket);
  }

  return [...groups.entries()]
    .map(([key, bucket]) => {
      if (bucket.length < 2) return null;
      const [amountText, normalizedDescription] = key.split('|');
      const dates = bucket.map((item) => item.date).sort();
      const { interval, next } = estimateNextOccurrence(dates);
      if (interval > 45) return null;
      return {
        d: bucket[0].description.slice(0, 80),
        a: Number(amountText),
        p: normalizedDescription.slice(0, 80),
        n: bucket.length,
        interval,
        next,
      };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item))
    .sort((a, b) => b.n - a.n || a.interval - b.interval)
    .slice(0, 8);
}

export function summarizeMonths(rows: MonthlySummaryRow[], months: string[]) {
  const trend = months.map((m) => {
    const inMonth = rows.filter((row) => row.month === m);
    return {
      m,
      i: sumMoney(inMonth.filter((row) => row.type === 'income').map((row) => Number(row.total))),
      e: sumMoney(inMonth.filter((row) => row.type === 'expense').map((row) => Number(row.total))),
    };
  });
  const current = months[months.length - 1];
  const currentRows = rows.filter((row) => row.month === current);
  return {
    trend,
    currentCount: currentRows.reduce((count, row) => count + Number(row.tx_count), 0),
    currentExpenseByCategory: currentRows.filter((row) => row.type === 'expense'),
  };
}

function check<T>(label: string, result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(`${label}: ${result.error.message}`);
  return result.data as T;
}

async function transactionsBetween(
  supabase: SupabaseClient,
  userId: string,
  start: string,
  end: string,
): Promise<TransactionRow[]> {
  const rows: TransactionRow[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const page = check(
      'Loading budget transactions',
      await supabase
        .from('transactions')
        .select('id, amount, type, category_id, description, date, budget_id')
        .eq('user_id', userId)
        .gte('date', start)
        .lte('date', end)
        .order('id', { ascending: true })
        .range(from, from + PAGE_SIZE - 1),
    ) as TransactionRow[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

export async function buildFinanceContextPayload(
  supabase: SupabaseClient,
  userId: string,
  today: string,
): Promise<FinanceContextPayload> {
  const settingsRow = check(
    'Loading settings',
    await supabase.from('settings').select('cycle_start_day').eq('user_id', userId).maybeSingle(),
  ) as { cycle_start_day: number } | null;
  const startDay = settingsRow?.cycle_start_day ?? 1;
  const months = recentPeriods(today, startDay, TREND_MONTHS);
  const trendStart = periodRange(months[0], startDay).start;
  const period = periodRange(months[months.length - 1], startDay);

  const [summaryRes, recentRes, budgetsRes, goalsRes, categoriesRes] = await Promise.all([
    supabase.rpc('monthly_summary', { p_from: trendStart, p_to: today, p_start_day: startDay }),
    supabase
      .from('transactions')
      .select('id, amount, type, category_id, description, date')
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .limit(RECURRING_SCAN_SIZE),
    supabase
      .from('budgets')
      .select('id, name, category_ids, amount, month, timeline_type, start_date, end_date')
      .eq('user_id', userId)
      .order('created_at', { ascending: true }),
    supabase
      .from('goals')
      .select('id, name, target_amount, current_amount, deadline, status, created_at, updated_at')
      .eq('user_id', userId)
      .eq('status', 'active')
      .order('created_at', { ascending: false }),
    supabase
      .from('categories')
      .select('id, name')
      .eq('user_id', userId),
  ]);

  const summaryRows = check('Loading monthly summary', summaryRes) as MonthlySummaryRow[];
  const recent = check('Loading recent transactions', recentRes) as TransactionRow[];
  const budgets = check('Loading budgets', budgetsRes) as BudgetRow[];
  const goals = check('Loading goals', goalsRes) as GoalRow[];
  const categories = check('Loading categories', categoriesRes) as CategoryRow[];
  const categoryMap = new Map(categories.map((category) => [category.id, category.name]));

  const activeBudgets = budgets.filter((budget) => isBudgetActive(budget, today, startDay));
  const ranges = activeBudgets.map((budget) => budgetRange(budget, startDay)).filter((range): range is { start: string; end: string } => range !== null);
  const budgetTransactions = ranges.length
    ? await transactionsBetween(
      supabase,
      userId,
      ranges.map((range) => range.start).sort()[0],
      ranges.map((range) => range.end).sort().at(-1) as string,
    )
    : [];
  const spentByBudget = budgetSpend(budgetTransactions, budgets, startDay);

  const budgetSummaries = activeBudgets.map((budget) => {
    const spent = spentByBudget.get(budget.id) ?? 0;
    return {
      i: budget.id.slice(0, 8),
      n: budget.name ?? 'Budget',
      a: budget.amount,
      s: spent,
      r: Math.max(0, (toMinor(budget.amount) - toMinor(spent)) / 100),
      m: budget.month ?? undefined,
      t: budget.timeline_type ?? undefined,
      c: budget.category_ids ?? undefined,
    };
  });

  const goalSummaries = goals.map((goal) => ({
    i: goal.id.slice(0, 8),
    n: goal.name,
    t: goal.target_amount,
    c: goal.current_amount ?? 0,
    d: goal.deadline,
    s: goal.status ?? 'active',
  }));

  const recurringBills = detectRecurringBills(recent);
  const { trend, currentCount, currentExpenseByCategory } = summarizeMonths(summaryRows, months);
  const current = trend[trend.length - 1];

  const compactTransactions = recent
    .slice(0, SAMPLE_SIZE)
    .map((transaction) => [
      transaction.date,
      transaction.type === 'income' ? 'i' : 'e',
      transaction.amount,
      categoryMap.get(transaction.category_id) ?? transaction.category_id.slice(0, 8),
      normalizeDescription(transaction.description).slice(0, 48),
    ] as const);

  return {
    meta: {
      generatedAt: new Date().toISOString(),
      month: months[months.length - 1],
      from: period.start,
      to: period.end,
    },
    summary: {
      income: current.i,
      expense: current.e,
      balance: (toMinor(current.i) - toMinor(current.e)) / 100,
      transactions: currentCount,
      activeBudgets: activeBudgets.length,
      activeGoals: goals.length,
      recurringBills: recurringBills.length,
    },
    trend,
    cat: currentExpenseByCategory
      .map((row) => ({ n: categoryMap.get(row.category_id) ?? 'Other', e: Number(row.total) }))
      .sort((a, b) => b.e - a.e),
    tx: compactTransactions as FinanceContextPayload['tx'],
    bd: budgetSummaries,
    go: goalSummaries,
    rb: recurringBills,
  };
}

/** For a user whose income is PIN-locked in the app: drops every income
 * figure, and the balance that would reveal it, before the model sees it. */
export function withoutIncome(payload: FinanceContextPayload) {
  const { expense, transactions, activeBudgets, activeGoals, recurringBills } = payload.summary;
  return {
    ...payload,
    summary: { expense, transactions, activeBudgets, activeGoals, recurringBills },
    trend: payload.trend.map(({ m, e }) => ({ m, e })),
    tx: payload.tx.filter((row) => row[1] !== 'i'),
  };
}

export function serializeFinanceContext(payload: FinanceContextPayload | ReturnType<typeof withoutIncome>): string {
  return JSON.stringify(payload);
}
