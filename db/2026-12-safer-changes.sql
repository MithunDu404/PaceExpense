-- For the live database, once: deletes and Tidy up change all entries or none, a backup
-- can go into another account, two agent changes at once both count, an undo no longer
-- drops later edits, and income hidden from an agent never leaves the database.
-- Run it in Neon's SQL Editor, then "Refresh schema cache" on the Data API page.
begin;

drop function if exists public.user_data(uuid, bigint, boolean);

-- ─── Reading ────────────────────────────────────────────────────────────────
-- Everything a user has, with its revision; only the revision when p_known is
-- still current. Entries travel as one list per column, which is several times
-- quicker to build and read than a list of rows. Being stable, it all comes
-- from one moment. With p_hide_income, income entries come last and say only which
-- category and budget they use: deleting one of those still has to count them.
create or replace function public.user_data(p_user uuid, p_known bigint default null, p_for_agent boolean default false, p_hide_income boolean default false)
returns json
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_revision bigint := coalesce((select revision from public.data_revisions where user_id = p_user), 0);
begin
  if v_revision = p_known then
    return json_build_object('revision', v_revision);
  end if;
  return json_build_object(
    'revision', v_revision,
    'settings', (
      select to_jsonb(s) - 'user_id' - (case when p_for_agent then array['income_pin_hash'] else '{}' end)
             || (case when p_hide_income then '{"monthly_income_goal": 0}' else '{}' end)::jsonb
      from public.settings s where s.user_id = p_user),
    'categories', coalesce((
      select jsonb_agg(to_jsonb(c) - 'user_id' - 'created_at' order by c.created_at, c.id)
      from public.categories c where c.user_id = p_user), '[]'),
    'budgets', coalesce((
      select jsonb_agg(to_jsonb(b) - 'user_id' - 'created_at' order by b.created_at, b.id)
      from public.budgets b where b.user_id = p_user), '[]'),
    'goals', coalesce((
      select jsonb_agg(to_jsonb(g) - 'user_id' order by g.created_at desc, g.id)
      from public.goals g where g.user_id = p_user), '[]'),
    'transactions', (
      select json_build_object(
        'id', coalesce(json_agg(t.id), '[]'),
        'amount', coalesce(json_agg(case when t.hidden then 0 else t.amount end), '[]'),
        'type', coalesce(json_agg(t.type), '[]'),
        'category_id', coalesce(json_agg(t.category_id), '[]'),
        'description', coalesce(json_agg(case when t.hidden then '' else t.description end), '[]'),
        'date', coalesce(json_agg(case when not t.hidden then t.date end), '[]'),
        'notes', coalesce(json_agg(case when not t.hidden then t.notes end), '[]'),
        'tags', coalesce(json_agg(case when not t.hidden then t.tags end), '[]'),
        'budget_id', coalesce(json_agg(t.budget_id), '[]'),
        'currency', coalesce(json_agg(case when not t.hidden then t.currency end), '[]'))
      from (
        select x.*, p_hide_income and x.type = 'income' as hidden from public.transactions x where x.user_id = p_user
        order by hidden, x.date desc, x.created_at desc, x.id
      ) t)
  );
end;
$$;

-- All of them, or none.
create or replace function public.delete_entries(p_ids uuid[])
returns void
language sql
security invoker
set search_path = ''
as $$
  delete from public.transactions where user_id = public.signed_in_user() and id = any (p_ids);
$$;

-- Changes entries that are there: all of them, or none when one is gone.
create or replace function public.change_entries(p_rows jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := public.signed_in_user();
  v_row  jsonb;
begin
  if v_user is null then raise exception 'Not signed in'; end if;
  for v_row in select value from jsonb_array_elements(p_rows) loop
    if public.read_user_row(v_user, 'transactions', (v_row ->> 'id')::uuid) is null then
      raise exception 'One of these entries was deleted somewhere else';
    end if;
    perform public.put_user_row(v_user, 'transactions', v_row);
  end loop;
end;
$$;

-- A new id for each of these that is on somebody else's row. Runs as its owner,
-- because nobody can see those rows.
create or replace function public.replace_taken_ids(p_ids uuid[])
returns jsonb
language sql
volatile
security definer
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(x.id, gen_random_uuid()), '{}')
  from (
    select id, user_id from public.categories where id = any (p_ids)
    union all select id, user_id from public.budgets where id = any (p_ids)
    union all select id, user_id from public.transactions where id = any (p_ids)
    union all select id, user_id from public.goals where id = any (p_ids)
  ) x
  where x.user_id <> public.signed_in_user();
$$;

-- A row with its own id and the ids it points at swapped as p_new says.
create or replace function public.with_new_ids(p_row jsonb, p_new jsonb)
returns jsonb
language sql
immutable
security invoker
set search_path = ''
as $$
  select p_row
    || coalesce((
      select jsonb_object_agg(k, p_new -> (p_row ->> k))
      from unnest(array['id', 'category_id', 'budget_id']) k where p_new ? (p_row ->> k)), '{}')
    || case when p_row ? 'category_ids' then jsonb_build_object('category_ids', coalesce((
      select jsonb_agg(coalesce(p_new -> c.id, to_jsonb(c.id)) order by c.n)
      from jsonb_array_elements_text(p_row -> 'category_ids') with ordinality as c(id, n)), '[]')) else '{}' end;
$$;

-- Replaces everything the signed-in user has, or nothing at all. A backup made in
-- another account gets new ids where that account's rows still use them.
create or replace function public.restore_user_data(p_data jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user  uuid := public.signed_in_user();
  v_table text;
  v_row   jsonb;
  v_new   jsonb;
begin
  if v_user is null then raise exception 'Not signed in'; end if;
  v_new := public.replace_taken_ids(array(
    select (r.value ->> 'id')::uuid
    from unnest(array['categories', 'budgets', 'transactions', 'goals']) t, jsonb_array_elements(p_data -> t) r));
  delete from public.transactions where user_id = v_user;
  delete from public.goals where user_id = v_user;
  delete from public.budgets where user_id = v_user;
  delete from public.categories where user_id = v_user;
  foreach v_table in array array['categories', 'budgets', 'transactions', 'goals', 'settings'] loop
    for v_row in select value from jsonb_array_elements(p_data -> v_table) loop
      perform public.put_user_row(v_user, v_table, case when v_new = '{}' then v_row else public.with_new_ids(v_row, v_new) end);
    end loop;
  end loop;
end;
$$;

-- Whether a logged change touched an income entry or the income goal.
create or replace function public.is_income_change(p_changes jsonb, p_summary text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_changes @@ '$[*].*.type == "income"' or p_summary like '%income goal%';
$$;

-- What an agent call needs, in one round trip. Null when the key is unknown.
create or replace function public.agent_snapshot(p_key text, p_known bigint default null)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  k public.agent_keys;
begin
  select * into k from public.agent_keys where key_hash = public.hash_key(p_key);
  if not found then return null; end if;

  update public.agent_keys set last_used_at = now()
  where id = k.id and (last_used_at is null or last_used_at < now() - interval '1 minute');

  return json_build_object(
    'userId', k.user_id,
    'showIncome', k.show_income,
    'timezone', k.timezone,
    'changes', coalesce((
      select json_agg(json_build_object('id', a.id, 'summary', a.summary, 'at', a.created_at, 'undone', a.undone_at is not null,
                                        'income', public.is_income_change(a.changes, a.summary))
                      order by a.created_at desc)
      from (
        select * from public.agent_changes c
        where c.user_id = k.user_id and (k.show_income or not public.is_income_change(c.changes, c.summary))
        order by c.created_at desc limit 10
      ) a), '[]'),
    'data', public.user_data(k.user_id, p_known, true, not k.show_income)
  );
end;
$$;

-- Applies a set of changes as one unit and logs each row before and after.
-- A fingerprint seen in the last two minutes means the agent retried, so
-- nothing is written again. A change may carry the values it was worked out from
-- (`was`): when one has moved on, nothing is written and the status is 'stale'.
create or replace function public.agent_commit(
  p_key    text,
  p_tool        text,
  p_summary     text,
  p_changes     jsonb,
  p_fingerprint text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  k        public.agent_keys;
  v_same   public.agent_changes;
  v_change jsonb;
  v_before jsonb;
  v_after  jsonb;
  v_log    jsonb := '[]';
  v_id     uuid;
begin
  select * into k from public.agent_keys where key_hash = public.hash_key(p_key);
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
    if v_change ? 'was' and (v_before is null or exists (
      select 1 from jsonb_each(v_change -> 'was') w where v_before -> w.key is distinct from w.value
    )) then
      return jsonb_build_object('status', 'stale');
    end if;

    v_after := nullif(v_change -> 'after', 'null');
    if not k.show_income and (
      (v_change ->> 'table' = 'transactions' and 'income' in (v_before ->> 'type', v_after ->> 'type') and (v_after is null or exists (
        select 1 from jsonb_each(v_after) f where f.key not in ('category_id', 'budget_id') and v_before -> f.key is distinct from f.value)))
      or (v_change ->> 'table' = 'settings' and v_after ? 'monthly_income_goal' and v_before -> 'monthly_income_goal' is distinct from v_after -> 'monthly_income_goal')
    ) then
      raise exception 'Income is hidden from this agent';
    end if;
  end loop;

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
create or replace function public.undo_agent_change(p_user uuid, p_id uuid default null)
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
      if exists (select 1 from jsonb_each(v_after) f where v_now -> f.key is distinct from f.value) then
        raise exception 'changed' using errcode = 'PA001';
      end if;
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

create or replace function public.agent_undo(p_key text, p_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  k    public.agent_keys;
  v_id uuid;
begin
  select * into k from public.agent_keys where key_hash = public.hash_key(p_key);
  if not found then return jsonb_build_object('status', 'unauthorized'); end if;
  select id into v_id from public.agent_changes
  where user_id = k.user_id and undone_at is null and (p_id is null or id = p_id)
    and (k.show_income or not public.is_income_change(changes, summary))
  order by created_at desc limit 1;
  if not found then return jsonb_build_object('status', 'nothing'); end if;
  return public.undo_agent_change(k.user_id, v_id);
end;
$$;

-- Everyone may run a new function until told otherwise.
revoke execute on function public.user_data(uuid, bigint, boolean, boolean), public.is_income_change(jsonb, text),
  public.delete_entries(uuid[]), public.change_entries(jsonb), public.replace_taken_ids(uuid[]), public.with_new_ids(jsonb, jsonb)
  from public, anonymous, authenticated;
grant execute on function public.user_data(uuid, bigint, boolean, boolean),
  public.delete_entries(uuid[]), public.change_entries(jsonb), public.replace_taken_ids(uuid[]), public.with_new_ids(jsonb, jsonb)
  to authenticated;

commit;
