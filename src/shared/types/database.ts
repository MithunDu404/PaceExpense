// Shape matches `supabase gen types typescript` output for supabase/migrations.
// Regenerate with `npm run db:types` once the CLI is linked to the project.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      agent_changes: {
        Row: {
          agent: string
          changes: Json
          created_at: string
          fingerprint: string | null
          id: string
          summary: string
          tool: string
          undone_at: string | null
          user_id: string
        }
        Insert: {
          agent: string
          changes: Json
          created_at?: string
          fingerprint?: string | null
          id?: string
          summary: string
          tool: string
          undone_at?: string | null
          user_id: string
        }
        Update: {
          agent?: string
          changes?: Json
          created_at?: string
          fingerprint?: string | null
          id?: string
          summary?: string
          tool?: string
          undone_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      agent_keys: {
        Row: {
          created_at: string
          id: string
          key_hash: string
          last_used_at: string | null
          name: string
          show_income: boolean
          timezone: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          key_hash: string
          last_used_at?: string | null
          name: string
          show_income?: boolean
          timezone?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          key_hash?: string
          last_used_at?: string | null
          name?: string
          show_income?: boolean
          timezone?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_usage: {
        Row: {
          calls: number
          day: string
          endpoint: string
          input_tok: number
          output_tok: number
          user_id: string
        }
        Insert: {
          calls?: number
          day: string
          endpoint: string
          input_tok?: number
          output_tok?: number
          user_id: string
        }
        Update: {
          calls?: number
          day?: string
          endpoint?: string
          input_tok?: number
          output_tok?: number
          user_id?: string
        }
        Relationships: []
      }
      budgets: {
        Row: {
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
        Insert: {
          amount: number
          category_ids?: string[]
          created_at?: string
          end_date?: string | null
          id?: string
          month?: string | null
          name?: string | null
          start_date?: string | null
          timeline_type?: string
          user_id: string
        }
        Update: {
          amount?: number
          category_ids?: string[]
          created_at?: string
          end_date?: string | null
          id?: string
          month?: string | null
          name?: string | null
          start_date?: string | null
          timeline_type?: string
          user_id?: string
        }
        Relationships: []
      }
      categories: {
        Row: {
          color: string
          created_at: string
          icon: string
          id: string
          name: string
          type: string
          user_id: string
        }
        Insert: {
          color?: string
          created_at?: string
          icon?: string
          id?: string
          name: string
          type: string
          user_id: string
        }
        Update: {
          color?: string
          created_at?: string
          icon?: string
          id?: string
          name?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      data_revisions: {
        Row: {
          revision: number
          user_id: string
        }
        Insert: {
          revision: number
          user_id: string
        }
        Update: {
          revision?: number
          user_id?: string
        }
        Relationships: []
      }
      goals: {
        Row: {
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
        Insert: {
          category_id?: string | null
          created_at?: string | null
          current_amount?: number | null
          deadline: string
          id?: string
          name: string
          status?: string | null
          target_amount: number
          updated_at?: string | null
          user_id: string
        }
        Update: {
          category_id?: string | null
          created_at?: string | null
          current_amount?: number | null
          deadline?: string
          id?: string
          name?: string
          status?: string | null
          target_amount?: number
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "goals_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      settings: {
        Row: {
          currency: string
          currency_symbol: string
          cycle_start_day: number
          income_pin_enabled: boolean
          income_pin_hash: string | null
          monthly_income_goal: number
          updated_at: string
          user_id: string
        }
        Insert: {
          currency?: string
          currency_symbol?: string
          cycle_start_day?: number
          income_pin_enabled?: boolean
          income_pin_hash?: string | null
          monthly_income_goal?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          currency?: string
          currency_symbol?: string
          cycle_start_day?: number
          income_pin_enabled?: boolean
          income_pin_hash?: string | null
          monthly_income_goal?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      transactions: {
        Row: {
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
        Insert: {
          amount: number
          budget_id?: string | null
          category_id: string
          created_at?: string
          currency?: string | null
          date: string
          description?: string
          id?: string
          notes?: string | null
          tags?: string[] | null
          type: string
          user_id: string
        }
        Update: {
          amount?: number
          budget_id?: string | null
          category_id?: string
          created_at?: string
          currency?: string | null
          date?: string
          description?: string
          id?: string
          notes?: string | null
          tags?: string[] | null
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transactions_budget_id_fkey"
            columns: ["budget_id"]
            isOneToOne: false
            referencedRelation: "budgets"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      ai_usage_calls_since: {
        Args: { p_since: string }
        Returns: number
      }
      monthly_summary: {
        Args: { p_from: string; p_start_day?: number; p_to: string }
        Returns: {
          category_id: string
          month: string
          total: number
          tx_count: number
          type: string
        }[]
      }
      delete_category: {
        Args: { p_id: string; p_move_to?: string }
        Returns: undefined
      }
      my_data: {
        Args: { p_known?: number }
        Returns: Json
      }
      restore_user_data: {
        Args: { p_data: Json }
        Returns: undefined
      }
      save_cycle_start: {
        Args: { p_budgets: Json; p_settings: Json }
        Returns: undefined
      }
      user_data: {
        Args: { p_for_agent?: boolean; p_known?: number; p_user: string }
        Returns: Json
      }
      undo_agent_change: {
        Args: { p_id?: string; p_user: string }
        Returns: Json
      }
      reserve_ai_call: {
        Args: {
          p_daily_limit: number
          p_endpoint: string
          p_month_limit: number
          p_user_id: string
        }
        Returns: string
      }
      record_ai_usage: {
        Args: {
          p_endpoint: string
          p_input: number
          p_output: number
          p_user_id: string
        }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type PublicSchema = Database["public"]

export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"]
export type TablesInsert<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Insert"]
export type TablesUpdate<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Update"]
