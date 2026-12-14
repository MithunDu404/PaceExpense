-- Deleting a user now removes their goals, like every other table.
alter table public.goals drop constraint if exists goals_user_id_fkey;
alter table public.goals
  add constraint goals_user_id_fkey foreign key (user_id) references auth.users (id) on delete cascade;

-- Months follow the pay cycle: a period is named after the month it starts in,
-- which is the month of the date moved back by (start day - 1) days.
drop function if exists public.monthly_summary(date, date);

create function public.monthly_summary(p_from date, p_to date, p_start_day int default 1)
returns table (
  month       text,
  type        text,
  category_id uuid,
  total       numeric,
  tx_count    bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    to_char(t.date - (p_start_day - 1), 'YYYY-MM') as month,
    t.type,
    t.category_id,
    sum(t.amount) as total,
    count(*) as tx_count
  from public.transactions t
  where t.user_id = (select auth.uid())
    and t.date between p_from and p_to
  group by 1, 2, 3
  order by 1, 2, 3;
$$;

grant execute on function public.monthly_summary(date, date, int) to authenticated;

-- Checks the limits and counts the call in one step, before the model runs, so
-- parallel requests can't all pass. The lock makes callers take turns.
create function public.reserve_ai_call(
  p_user_id     uuid,
  p_endpoint    text,
  p_daily_limit int,
  p_month_limit bigint
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('public.ai_usage'));

  if coalesce((
    select u.calls from public.ai_usage u
    where u.user_id = p_user_id and u.day = current_date and u.endpoint = p_endpoint
  ), 0) >= p_daily_limit then
    return 'daily_limit';
  end if;

  if public.ai_usage_calls_since(date_trunc('month', current_date)::date) >= p_month_limit then
    return 'global_ceiling';
  end if;

  insert into public.ai_usage as u (user_id, day, endpoint, calls)
  values (p_user_id, current_date, p_endpoint, 1)
  on conflict (user_id, day, endpoint) do update set calls = u.calls + 1;
  return 'ok';
end;
$$;

revoke execute on function public.reserve_ai_call(uuid, text, int, bigint) from public, anon, authenticated;
grant execute on function public.reserve_ai_call(uuid, text, int, bigint) to service_role;

-- The call is already counted by reserve_ai_call; this only adds its tokens.
create or replace function public.record_ai_usage(
  p_user_id  uuid,
  p_endpoint text,
  p_input    int,
  p_output   int
)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.ai_usage as u (user_id, day, endpoint, calls, input_tok, output_tok)
  values (p_user_id, current_date, p_endpoint, 0, p_input, p_output)
  on conflict (user_id, day, endpoint) do update
    set input_tok  = u.input_tok + excluded.input_tok,
        output_tok = u.output_tok + excluded.output_tok;
$$;
