-- Totals are computed in Postgres instead of from a row sample: a PostgREST
-- select silently stops at the project's max-rows limit (1000 by default).

create or replace function public.monthly_summary(p_from date, p_to date)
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
    to_char(t.date, 'YYYY-MM') as month,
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

grant execute on function public.monthly_summary(date, date) to authenticated;

-- AI usage: atomic increment (the old read-then-upsert lost counts under
-- concurrent calls) and an aggregate for the global monthly ceiling.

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
  values (p_user_id, current_date, p_endpoint, 1, p_input, p_output)
  on conflict (user_id, day, endpoint) do update
    set calls      = u.calls + 1,
        input_tok  = u.input_tok + excluded.input_tok,
        output_tok = u.output_tok + excluded.output_tok;
$$;

create or replace function public.ai_usage_calls_since(p_since date)
returns bigint
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(sum(calls), 0)::bigint from public.ai_usage where day >= p_since;
$$;

revoke execute on function public.record_ai_usage(uuid, text, int, int) from public, anon, authenticated;
revoke execute on function public.ai_usage_calls_since(date) from public, anon, authenticated;
grant execute on function public.record_ai_usage(uuid, text, int, int) to service_role;
grant execute on function public.ai_usage_calls_since(date) to service_role;
