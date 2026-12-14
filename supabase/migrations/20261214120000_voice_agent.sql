-- Access for an outside voice agent (the pace-mcp edge function), a log of
-- everything it changes so each change can be undone, and an atomic restore.

create table public.agent_keys (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name         text not null,
  key_hash     text not null unique,
  show_income  boolean not null default true,
  timezone     text not null default 'Asia/Kolkata',
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);

create table public.agent_changes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  agent       text not null,
  tool        text not null,
  summary     text not null,
  fingerprint text,
  changes     jsonb not null,
  created_at  timestamptz not null default clock_timestamp(),
  undone_at   timestamptz
);

create index idx_agent_changes_user on public.agent_changes (user_id, created_at desc);

alter table public.agent_keys enable row level security;
alter table public.agent_changes enable row level security;

create policy "owner full access" on public.agent_keys for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "owner reads" on public.agent_changes for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "owner marks undone" on public.agent_changes for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Projects created without automatic grants need these spelled out.
grant select, insert, update, delete on
  public.transactions, public.categories, public.budgets, public.goals, public.settings, public.agent_keys
  to authenticated, service_role;
grant select, update on public.agent_changes to authenticated;
grant select, insert, update, delete on public.agent_changes to service_role;

create function public.read_user_row(p_user uuid, p_table text, p_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_row jsonb;
begin
  if p_table not in ('transactions', 'categories', 'budgets', 'goals', 'settings') then
    raise exception 'Unknown table %', p_table;
  end if;
  execute format(
    'select to_jsonb(x) - ''user_id'' from public.%I x where x.user_id = $1 and x.%I = $2',
    p_table, case when p_table = 'settings' then 'user_id' else 'id' end
  ) into v_row using p_user, p_id;
  return v_row;
end;
$$;

-- Inserts or replaces one of the user's rows. A row id that belongs to someone
-- else matches nothing and raises.
create function public.put_user_row(p_user uuid, p_table text, p_row jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count int;
begin
  case p_table
    when 'transactions' then
      insert into public.transactions as x
        (id, user_id, amount, type, category_id, description, date, notes, tags, budget_id, currency, created_at)
      select r.id, p_user, r.amount, r.type, r.category_id, coalesce(r.description, ''), r.date, r.notes, r.tags,
             r.budget_id, r.currency, coalesce(r.created_at, clock_timestamp())
      from jsonb_populate_record(null::public.transactions, p_row) r
      on conflict (id) do update set
        amount = excluded.amount, type = excluded.type, category_id = excluded.category_id,
        description = excluded.description, date = excluded.date, notes = excluded.notes, tags = excluded.tags,
        budget_id = excluded.budget_id, currency = excluded.currency
      where x.user_id = p_user;
    when 'categories' then
      insert into public.categories as x (id, user_id, name, icon, color, type, created_at)
      select r.id, p_user, r.name, coalesce(r.icon, ''), r.color, r.type, coalesce(r.created_at, clock_timestamp())
      from jsonb_populate_record(null::public.categories, p_row) r
      on conflict (id) do update set
        name = excluded.name, icon = excluded.icon, color = excluded.color, type = excluded.type
      where x.user_id = p_user;
    when 'budgets' then
      insert into public.budgets as x
        (id, user_id, name, category_ids, amount, month, timeline_type, start_date, end_date, created_at)
      select r.id, p_user, r.name, coalesce(r.category_ids, '{}'), r.amount, r.month, r.timeline_type,
             r.start_date, r.end_date, coalesce(r.created_at, clock_timestamp())
      from jsonb_populate_record(null::public.budgets, p_row) r
      on conflict (id) do update set
        name = excluded.name, category_ids = excluded.category_ids, amount = excluded.amount, month = excluded.month,
        timeline_type = excluded.timeline_type, start_date = excluded.start_date, end_date = excluded.end_date
      where x.user_id = p_user;
    when 'goals' then
      insert into public.goals as x
        (id, user_id, name, target_amount, current_amount, deadline, category_id, status, created_at, updated_at)
      select r.id, p_user, r.name, r.target_amount, r.current_amount, r.deadline, r.category_id, r.status,
             coalesce(r.created_at, clock_timestamp()), coalesce(r.updated_at, clock_timestamp())
      from jsonb_populate_record(null::public.goals, p_row) r
      on conflict (id) do update set
        name = excluded.name, target_amount = excluded.target_amount, current_amount = excluded.current_amount,
        deadline = excluded.deadline, category_id = excluded.category_id, status = excluded.status,
        updated_at = excluded.updated_at
      where x.user_id = p_user;
    when 'settings' then
      insert into public.settings as x
        (user_id, currency, currency_symbol, monthly_income_goal, income_pin_enabled, income_pin_hash, cycle_start_day, updated_at)
      select p_user, r.currency, r.currency_symbol, r.monthly_income_goal, coalesce(r.income_pin_enabled, false),
             r.income_pin_hash, coalesce(r.cycle_start_day, 1), clock_timestamp()
      from jsonb_populate_record(null::public.settings, p_row) r
      on conflict (user_id) do update set
        currency = excluded.currency, currency_symbol = excluded.currency_symbol,
        monthly_income_goal = excluded.monthly_income_goal, income_pin_enabled = excluded.income_pin_enabled,
        income_pin_hash = excluded.income_pin_hash, cycle_start_day = excluded.cycle_start_day,
        updated_at = excluded.updated_at;
    else
      raise exception 'Unknown table %', p_table;
  end case;
  get diagnostics v_count = row_count;
  if v_count = 0 then
    raise exception 'Could not save to %: the row belongs to someone else', p_table;
  end if;
end;
$$;

create function public.drop_user_row(p_user uuid, p_table text, p_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_table not in ('transactions', 'categories', 'budgets', 'goals') then
    raise exception 'Cannot delete from %', p_table;
  end if;
  execute format('delete from public.%I where user_id = $1 and id = $2', p_table) using p_user, p_id;
end;
$$;

-- Everything the agent needs, in one round trip. Null when the key is unknown.
create function public.agent_snapshot(p_key_hash text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  k public.agent_keys;
begin
  select * into k from public.agent_keys where key_hash = p_key_hash;
  if not found then return null; end if;

  update public.agent_keys set last_used_at = now()
  where id = k.id and (last_used_at is null or last_used_at < now() - interval '1 minute');

  return jsonb_build_object(
    'userId', k.user_id,
    'showIncome', k.show_income,
    'timezone', k.timezone,
    'settings', (
      select to_jsonb(s) - 'user_id' - 'income_pin_hash' from public.settings s where s.user_id = k.user_id),
    'categories', coalesce((
      select jsonb_agg(to_jsonb(c) - 'user_id' - 'created_at' order by c.created_at, c.id)
      from public.categories c where c.user_id = k.user_id), '[]'),
    'budgets', coalesce((
      select jsonb_agg(to_jsonb(b) - 'user_id' - 'created_at' order by b.created_at, b.id)
      from public.budgets b where b.user_id = k.user_id), '[]'),
    'goals', coalesce((
      select jsonb_agg(to_jsonb(g) - 'user_id' order by g.created_at desc, g.id)
      from public.goals g where g.user_id = k.user_id), '[]'),
    'transactions', coalesce((
      select jsonb_agg(jsonb_strip_nulls(to_jsonb(t) - 'user_id' - 'created_at') order by t.date desc, t.created_at desc, t.id)
      from public.transactions t where t.user_id = k.user_id), '[]'),
    'changes', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'summary', a.summary, 'at', a.created_at, 'undone', a.undone_at is not null,
                                         'income', a.changes @@ '$[*].*.type == "income"' or a.summary like '%income goal%')
                       order by a.created_at desc)
      from (select * from public.agent_changes where user_id = k.user_id order by created_at desc limit 10) a), '[]')
  );
end;
$$;

-- Applies a set of changes as one unit and logs each row before and after.
-- A fingerprint seen in the last two minutes means the agent retried, so
-- nothing is written again.
create function public.agent_commit(
  p_key_hash    text,
  p_tool        text,
  p_summary     text,
  p_changes     jsonb,
  p_fingerprint text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  k        public.agent_keys;
  v_same   public.agent_changes;
  v_change jsonb;
  v_before jsonb;
  v_log    jsonb := '[]';
  v_id     uuid;
begin
  select * into k from public.agent_keys where key_hash = p_key_hash;
  if not found then return jsonb_build_object('status', 'unauthorized'); end if;

  perform pg_advisory_xact_lock(hashtext('agent:' || k.user_id));

  if p_fingerprint is not null then
    select * into v_same from public.agent_changes
    where user_id = k.user_id and fingerprint = p_fingerprint and undone_at is null
      and created_at > now() - interval '2 minutes'
    order by created_at desc limit 1;
    if found then
      return jsonb_build_object('status', 'duplicate', 'id', v_same.id, 'summary', v_same.summary);
    end if;
  end if;

  for v_change in select value from jsonb_array_elements(p_changes) loop
    v_before := public.read_user_row(k.user_id, v_change ->> 'table', (v_change ->> 'id')::uuid);
    if jsonb_typeof(v_change -> 'after') = 'object' then
      perform public.put_user_row(k.user_id, v_change ->> 'table', coalesce(v_before, '{}') || (v_change -> 'after'));
    elsif v_before is null then
      raise exception 'That % row is already gone', v_change ->> 'table';
    else
      perform public.drop_user_row(k.user_id, v_change ->> 'table', (v_change ->> 'id')::uuid);
    end if;
    v_log := v_log || jsonb_build_array(jsonb_build_object(
      'table', v_change ->> 'table',
      'id', v_change ->> 'id',
      'before', v_before,
      'after', public.read_user_row(k.user_id, v_change ->> 'table', (v_change ->> 'id')::uuid)
    ));
  end loop;

  delete from public.agent_changes where user_id = k.user_id and created_at < now() - interval '90 days';
  insert into public.agent_changes (user_id, agent, tool, summary, fingerprint, changes)
  values (k.user_id, k.name, p_tool, p_summary, p_fingerprint, v_log)
  returning id into v_id;
  return jsonb_build_object('status', 'ok', 'id', v_id);
end;
$$;

-- Puts back what one agent change did (the latest one when no id is given).
-- Only the fields it changed are restored, and nothing is touched when any of
-- them has been edited since.
create function public.undo_agent_change(p_user uuid, p_id uuid default null)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  a        public.agent_changes;
  v_change jsonb;
  v_now    jsonb;
  v_before jsonb;
  v_after  jsonb;
  v_fields jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('agent:' || p_user));
  select * into a from public.agent_changes
  where user_id = p_user and undone_at is null and (p_id is null or id = p_id)
  order by created_at desc limit 1;
  if not found then return jsonb_build_object('status', 'nothing'); end if;

  for v_change in
    select c.value from jsonb_array_elements(a.changes) with ordinality as c(value, n) order by c.n desc
  loop
    v_before := nullif(v_change -> 'before', 'null');
    v_after := nullif(v_change -> 'after', 'null') - 'updated_at';
    v_now := public.read_user_row(p_user, v_change ->> 'table', (v_change ->> 'id')::uuid);

    if v_after is null then
      if v_now is not null then raise exception 'changed' using errcode = 'PA001'; end if;
      perform public.put_user_row(p_user, v_change ->> 'table', v_before);
    elsif v_now is null then
      raise exception 'changed' using errcode = 'PA001';
    elsif v_before is null then
      if not v_now @> v_after then raise exception 'changed' using errcode = 'PA001'; end if;
      if v_change ->> 'table' = 'categories' and (
        exists (select 1 from public.transactions t where t.user_id = p_user and t.category_id = (v_change ->> 'id')::uuid)
        or exists (select 1 from public.budgets b where b.user_id = p_user and (v_change ->> 'id')::uuid = any (b.category_ids))
      ) then
        raise exception 'in_use' using errcode = 'PA002';
      end if;
      perform public.drop_user_row(p_user, v_change ->> 'table', (v_change ->> 'id')::uuid);
    else
      select coalesce(jsonb_object_agg(b.key, b.value), '{}') into v_fields
      from jsonb_each(v_before) b
      where b.key <> 'updated_at' and b.value is distinct from v_after -> b.key;
      if exists (select 1 from jsonb_object_keys(v_fields) f where v_now -> f is distinct from v_after -> f) then
        raise exception 'changed' using errcode = 'PA001';
      end if;
      perform public.put_user_row(p_user, v_change ->> 'table', v_now || v_fields);
    end if;
  end loop;

  update public.agent_changes set undone_at = now() where id = a.id;
  return jsonb_build_object('status', 'ok', 'id', a.id, 'summary', a.summary);
exception
  when sqlstate 'PA001' then return jsonb_build_object('status', 'changed', 'id', a.id, 'summary', a.summary);
  when sqlstate 'PA002' then return jsonb_build_object('status', 'in_use', 'id', a.id, 'summary', a.summary);
end;
$$;

create function public.agent_undo(p_key_hash text, p_id uuid default null)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid;
begin
  select user_id into v_user from public.agent_keys where key_hash = p_key_hash;
  if not found then return jsonb_build_object('status', 'unauthorized'); end if;
  return public.undo_agent_change(v_user, p_id);
end;
$$;

create function public.agent_key_valid(p_key_hash text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (select 1 from public.agent_keys where key_hash = p_key_hash);
$$;

-- Replaces everything the signed-in user has, or nothing at all.
create function public.restore_user_data(p_data jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user  uuid := (select auth.uid());
  v_table text;
  v_row   jsonb;
begin
  if v_user is null then raise exception 'Not signed in'; end if;
  delete from public.transactions where user_id = v_user;
  delete from public.goals where user_id = v_user;
  delete from public.budgets where user_id = v_user;
  delete from public.categories where user_id = v_user;
  foreach v_table in array array['categories', 'budgets', 'transactions', 'goals', 'settings'] loop
    for v_row in select value from jsonb_array_elements(p_data -> v_table) loop
      perform public.put_user_row(v_user, v_table, v_row);
    end loop;
  end loop;
end;
$$;

revoke execute on function
  public.read_user_row(uuid, text, uuid), public.put_user_row(uuid, text, jsonb), public.drop_user_row(uuid, text, uuid),
  public.undo_agent_change(uuid, uuid), public.restore_user_data(jsonb),
  public.agent_snapshot(text), public.agent_commit(text, text, text, jsonb, text), public.agent_undo(text, uuid),
  public.agent_key_valid(text)
  from public, anon, authenticated;
grant execute on function
  public.read_user_row(uuid, text, uuid), public.put_user_row(uuid, text, jsonb), public.drop_user_row(uuid, text, uuid),
  public.undo_agent_change(uuid, uuid), public.restore_user_data(jsonb)
  to authenticated, service_role;
grant execute on function
  public.agent_snapshot(text), public.agent_commit(text, text, text, jsonb, text), public.agent_undo(text, uuid),
  public.agent_key_valid(text)
  to service_role;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.agent_changes;
  end if;
end
$$;
