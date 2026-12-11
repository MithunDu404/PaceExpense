-- Create the goals table
create table if not exists goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users not null,
  name text not null,
  target_amount numeric not null,
  current_amount numeric default 0,
  deadline date not null,
  category_id uuid references categories(id) on delete set null,
  status text default 'active' check (status in ('active', 'completed', 'expired')),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Index for fast user-scoped queries
create index if not exists idx_goals_user_id on goals(user_id);

-- Enable Row Level Security
alter table goals enable row level security;

-- RLS policies: users can only access their own goals
create policy "Users can view own goals"
  on goals for select
  using (auth.uid() = user_id);

create policy "Users can insert own goals"
  on goals for insert
  with check (auth.uid() = user_id);

create policy "Users can update own goals"
  on goals for update
  using (auth.uid() = user_id);

create policy "Users can delete own goals"
  on goals for delete
  using (auth.uid() = user_id);
