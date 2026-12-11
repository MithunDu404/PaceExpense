-- Exact money: every amount becomes numeric(14,2). PostgreSQL's own docs:
-- floating point "should not be used to handle money due to the potential for
-- rounding errors". Idempotent whatever type the columns had before.

alter table public.transactions
  alter column amount type numeric(14, 2) using round(amount::numeric, 2);

alter table public.budgets
  alter column amount type numeric(14, 2) using round(amount::numeric, 2);

alter table public.goals
  alter column target_amount type numeric(14, 2) using round(target_amount::numeric, 2),
  alter column current_amount type numeric(14, 2) using round(current_amount::numeric, 2);

alter table public.settings
  alter column monthly_income_goal type numeric(14, 2) using round(monthly_income_goal::numeric, 2);

-- Per-transaction currency (ISO 4217). Left nullable on purpose: null means
-- "the user's settings currency", so a client deployed before this migration
-- keeps working while the new one always writes it.
alter table public.transactions
  add column if not exists currency text check (currency ~ '^[A-Z]{3}$');

update public.transactions t
set currency = s.currency
from public.settings s
where s.user_id = t.user_id
  and t.currency is null;
