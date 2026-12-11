-- Core schema. These tables were originally created by hand in the Supabase
-- dashboard and never captured as a migration; this file reconstructs them
-- from the columns src/shared/data/cloud.ts reads and writes. On the existing
-- hosted project, mark it applied instead of running it
-- (`supabase migration repair --status applied 20260101000000`), then compare
-- against `supabase db pull` and fold in any drift.

create table if not exists public.categories (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  name       text not null,
  icon       text not null default '📌',
  color      text not null default '#94a3b8',
  type       text not null check (type in ('income', 'expense', 'both')),
  created_at timestamptz not null default now()
);

create table if not exists public.budgets (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  name          text,
  category_ids  uuid[] not null default '{}',
  amount        numeric(14, 2) not null check (amount >= 0),
  month         text,
  timeline_type text not null default 'monthly' check (timeline_type in ('monthly', 'custom')),
  start_date    date,
  end_date      date,
  created_at    timestamptz not null default now()
);

create table if not exists public.transactions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  amount      numeric(14, 2) not null check (amount > 0),
  type        text not null check (type in ('income', 'expense')),
  category_id uuid not null,
  description text not null default '',
  date        date not null,
  notes       text,
  tags        text[],
  budget_id   uuid references public.budgets (id) on delete set null,
  created_at  timestamptz not null default now()
);

create table if not exists public.settings (
  user_id             uuid primary key references auth.users (id) on delete cascade,
  currency            text not null default 'INR',
  currency_symbol     text not null default '₹',
  monthly_income_goal numeric(14, 2) not null default 0,
  updated_at          timestamptz not null default now()
);

create index if not exists idx_categories_user on public.categories (user_id);
create index if not exists idx_budgets_user on public.budgets (user_id);
create index if not exists idx_transactions_user_date on public.transactions (user_id, date desc, created_at desc);

alter table public.categories enable row level security;
alter table public.budgets enable row level security;
alter table public.transactions enable row level security;
alter table public.settings enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array['categories', 'budgets', 'transactions', 'settings'] loop
    if not exists (
      select 1 from pg_policies
      where schemaname = 'public' and tablename = t and policyname = 'owner full access'
    ) then
      execute format(
        'create policy "owner full access" on public.%I for all to authenticated
           using ((select auth.uid()) = user_id)
           with check ((select auth.uid()) = user_id)',
        t
      );
    end if;
  end loop;
end
$$;
