-- AI foundations: per-user/per-endpoint daily usage ledger, used to rate
-- limit calls to the Gemini/OpenRouter-backed edge functions and to guard
-- the shared API key against runaway cost.

create table if not exists ai_usage (
  user_id    uuid not null references auth.users(id) on delete cascade,
  day        date not null,
  endpoint   text not null,
  calls      int  not null default 0,
  input_tok  int  not null default 0,
  output_tok int  not null default 0,
  primary key (user_id, day, endpoint)
);

alter table ai_usage enable row level security;

-- Reads only. Edge functions write via the service-role key, which bypasses
-- RLS entirely, so no insert/update policy is needed for normal operation.
create policy "own usage" on ai_usage
  for select
  using (auth.uid() = user_id);
