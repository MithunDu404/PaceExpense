// The rows of db/schema.sql that the app and the voice agent read. A new column goes in both.

export interface Tables {
  transactions: {
    amount: number
    budget_id: string | null
    category_id: string
    created_at: string
    currency: string | null
    date: string
    description: string
    id: string
    notes: string | null
    tags: string[] | null
    type: string
    user_id: string
  }
  categories: {
    color: string
    created_at: string
    icon: string
    id: string
    name: string
    type: string
    user_id: string
  }
  budgets: {
    amount: number
    category_ids: string[]
    created_at: string
    end_date: string | null
    id: string
    month: string | null
    name: string | null
    start_date: string | null
    timeline_type: string
    user_id: string
  }
  goals: {
    category_id: string | null
    created_at: string | null
    current_amount: number | null
    deadline: string
    id: string
    name: string
    status: string | null
    target_amount: number
    updated_at: string | null
    user_id: string
  }
  settings: {
    currency: string
    currency_symbol: string
    cycle_start_day: number
    income_pin_enabled: boolean
    income_pin_hash: string | null
    monthly_income_goal: number
    updated_at: string
    user_id: string
  }
}
