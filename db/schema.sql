-- Pace's whole database, for a new Neon project. Turn on the Data API with Neon
-- Auth first: that makes the roles and auth.uid() used here.
--
-- The app reaches the Data API as `authenticated`, with a signed-in user's token.
-- The voice agent's server reaches it as `anonymous`, so it needs no password:
-- each agent_* function checks the agent key it is given and does nothing without it.

do $$
begin
  if to_regrole('authenticated') is null or to_regrole('anonymous') is null then
    raise exception 'Turn on the Data API first, then run this again.';
  end if;
end
$$;

create table public.categories (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null,
  name       text not null,
  icon       text not null default '',
  color      text not null default '#94a3b8',
  type       text not null check (type in ('income', 'expense', 'both')),
  created_at timestamptz not null default now()
);

create table public.budgets (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null,
  name          text,
  category_ids  uuid[] not null default '{}',
  amount        numeric(14, 2) not null check (amount >= 0),
  month         text,
  timeline_type text not null default 'monthly' check (timeline_type in ('monthly', 'custom')),
  start_date    date,
  end_date      date,
  created_at    timestamptz not null default now()
);

create table public.transactions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null,
  amount      numeric(14, 2) not null check (amount > 0),
  type        text not null check (type in ('income', 'expense')),
  category_id uuid not null,
  description text not null default '',
  date        date not null,
  notes       text,
  tags        text[],
  budget_id   uuid references public.budgets (id) on delete set null,
  currency    text check (currency ~ '^[A-Z]{3}$'),
  created_at  timestamptz not null default now()
);

create table public.goals (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null,
  name           text not null,
  target_amount  numeric(14, 2) not null,
  current_amount numeric(14, 2) default 0,
  deadline       date not null,
  category_id    uuid references public.categories (id) on delete set null,
  status         text default 'active' check (status in ('active', 'completed', 'expired')),
  created_at     timestamptz default now(),
  updated_at     timestamptz default now()
);

create table public.settings (
  user_id             uuid primary key,
  currency            text not null default 'INR',
  currency_symbol     text not null default '₹',
  monthly_income_goal numeric(14, 2) not null default 0,
  income_pin_enabled  boolean not null default false,
  income_pin_hash     text,
  cycle_start_day     smallint not null default 1 check (cycle_start_day between 1 and 28),
  updated_at          timestamptz not null default now()
);

-- A voice agent signs in with a key; only the key's SHA-256 is kept.
create table public.agent_keys (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid(),
  name         text not null,
  key_hash     text not null unique,
  show_income  boolean not null default true,
  timezone     text not null default 'Asia/Kolkata',
  created_at   timestamptz not null default now(),
  last_used_at timestamptz
);

-- An approval on its way to an agent that signs in (OAuth): good once, for five minutes.
create table public.agent_codes (
  code_hash    text primary key,
  user_id      uuid not null default auth.uid(),
  name         text not null,
  client_id    text not null,
  redirect_uri text not null,
  challenge    text not null,
  show_income  boolean not null,
  timezone     text not null,
  expires_at   timestamptz not null default now() + interval '5 minutes'
);

-- Each change an agent made, with its rows before and after, so it can be undone.
create table public.agent_changes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null,
  agent       text not null,
  tool        text not null,
  summary     text not null,
  fingerprint text,
  changes     jsonb not null,
  created_at  timestamptz not null default clock_timestamp(),
  undone_at   timestamptz
);

-- Moves with every change to a user's data. A reader sends back the number it
-- has; if it still matches, what it holds is current.
create table public.data_revisions (
  user_id  uuid primary key,
  revision bigint not null
);

create index on public.categories (user_id);
create index on public.budgets (user_id);
create index on public.goals (user_id);
create index on public.transactions (user_id, date desc, created_at desc);
create index on public.agent_changes (user_id, created_at desc);

-- ─── Who may touch which rows ───────────────────────────────────────────────
do $$
declare
  t text;
begin
  foreach t in array array['transactions', 'categories', 'budgets', 'goals', 'settings', 'agent_keys', 'agent_codes', 'agent_changes', 'data_revisions'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
  foreach t in array array['transactions', 'categories', 'budgets', 'goals', 'settings', 'agent_keys', 'agent_codes'] loop
    execute format('create policy "owner full access" on public.%I for all to authenticated
      using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
  end loop;
end
$$;

create policy "owner reads" on public.agent_changes for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "owner marks undone" on public.agent_changes for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "owner reads" on public.data_revisions for select to authenticated
  using ((select auth.uid()) = user_id);

-- ─── Revisions ──────────────────────────────────────────────────────────────
-- Runs as its owner, because nobody else may write a revision.
create function public.bump_revision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.data_revisions as r (user_id, revision)
  select distinct user_id, 1 from changed
  on conflict (user_id) do update set revision = r.revision + 1;
  return null;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['transactions', 'categories', 'budgets', 'goals', 'settings'] loop
    execute format('create trigger bump_on_insert after insert on public.%I referencing new table as changed for each statement execute function public.bump_revision()', t);
    execute format('create trigger bump_on_update after update on public.%I referencing new table as changed for each statement execute function public.bump_revision()', t);
    execute format('create trigger bump_on_delete after delete on public.%I referencing old table as changed for each statement execute function public.bump_revision()', t);
  end loop;
end
$$;

-- Neon lets a rule call auth.uid(), but not a function that looks the name up when it
-- runs. "return" settles the name here, once.
create function public.signed_in_user()
returns uuid
language sql
stable
return auth.uid();

-- ─── Reading ────────────────────────────────────────────────────────────────
-- Everything a user has, with its revision; only the revision when p_known is
-- still current. Entries travel as one list per column, which is several times
-- quicker to build and read than a list of rows. Being stable, it all comes
-- from one moment. With p_hide_income, income entries come last and say only which
-- category and budget they use: deleting one of those still has to count them.
create function public.user_data(p_user uuid, p_known bigint default null, p_for_agent boolean default false, p_hide_income boolean default false)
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

create function public.my_data(p_known bigint default null)
returns json
language sql
stable
security invoker
set search_path = ''
as $$
  select public.user_data(public.signed_in_user(), p_known);
$$;

-- ─── Writing ────────────────────────────────────────────────────────────────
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

-- All of them, or none.
create function public.delete_entries(p_ids uuid[])
returns void
language sql
security invoker
set search_path = ''
as $$
  delete from public.transactions where user_id = public.signed_in_user() and id = any (p_ids);
$$;

-- Changes entries that are there: all of them, or none when one is gone.
create function public.change_entries(p_rows jsonb)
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

-- Deletes a category. Its entries move to p_move_to, or stay without one;
-- budgets that counted it take the new category instead.
create function public.delete_category(p_id uuid, p_move_to uuid default null)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := public.signed_in_user();
begin
  if v_user is null then raise exception 'Not signed in'; end if;
  if p_move_to is not null then
    if p_move_to = p_id or not exists (select 1 from public.categories where id = p_move_to and user_id = v_user) then
      raise exception 'That category is not there any more';
    end if;
    update public.transactions set category_id = p_move_to where user_id = v_user and category_id = p_id;
    update public.goals set category_id = p_move_to where user_id = v_user and category_id = p_id;
  end if;
  update public.budgets
  set category_ids = case
    when p_move_to is null or p_move_to = any (category_ids) then array_remove(category_ids, p_id)
    else array_replace(category_ids, p_id, p_move_to) end
  where user_id = v_user and p_id = any (category_ids);
  delete from public.categories where user_id = v_user and id = p_id;
end;
$$;

-- A new month start together with the monthly budgets it moves.
create function public.save_cycle_start(p_settings jsonb, p_budgets jsonb)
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
  perform public.put_user_row(v_user, 'settings', p_settings);
  for v_row in select value from jsonb_array_elements(p_budgets) loop
    perform public.put_user_row(v_user, 'budgets', v_row);
  end loop;
end;
$$;

-- A new id for each of these that is on somebody else's row. Runs as its owner,
-- because nobody can see those rows.
create function public.replace_taken_ids(p_ids uuid[])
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
create function public.with_new_ids(p_row jsonb, p_new jsonb)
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
create function public.restore_user_data(p_data jsonb)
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

-- ─── Voice agent ────────────────────────────────────────────────────────────
create function public.hash_key(p_key text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(p_key, 'UTF8')), 'hex');
$$;

create function public.agent_key_valid(p_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.agent_keys where key_hash = public.hash_key(p_key));
$$;

-- Swaps an approval for a new key. Null when the code is wrong, used or late, or was
-- made for somebody else. Any try uses the code up.
create function public.agent_exchange(p_code text, p_client_id text, p_redirect_uri text, p_verifier text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  c     public.agent_codes;
  v_key text;
begin
  delete from public.agent_codes where code_hash = public.hash_key(p_code) returning * into c;
  if not found then return null; end if;
  delete from public.agent_codes where expires_at < now();

  if c.expires_at < now() or c.client_id is distinct from p_client_id or c.redirect_uri is distinct from p_redirect_uri
     or c.challenge is distinct from rtrim(translate(encode(sha256(convert_to(p_verifier, 'UTF8')), 'base64'), '+/', '-_'), '=') then
    return null;
  end if;

  v_key := 'pace_' || replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.agent_keys (user_id, name, key_hash, show_income, timezone)
  values (c.user_id, c.name, public.hash_key(v_key), c.show_income, c.timezone);
  return v_key;
end;
$$;

-- An agent giving up its own key, when it is disconnected on its side.
create function public.agent_sign_out(p_key text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.agent_keys where key_hash = public.hash_key(p_key);
  return found;
end;
$$;

-- Whether a logged change touched an income entry or the income goal.
create function public.is_income_change(p_changes jsonb, p_summary text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_changes @@ '$[*].*.type == "income"' or p_summary like '%income goal%';
$$;

-- What an agent call needs, in one round trip. Null when the key is unknown.
create function public.agent_snapshot(p_key text, p_known bigint default null)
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
create function public.agent_commit(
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

create function public.agent_undo(p_key text, p_id uuid default null)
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

-- ─── Who may call and read what ─────────────────────────────────────────────
-- The Data API grants more than this by itself, so start from nothing.
revoke all on all tables in schema public from public, anonymous, authenticated;
revoke execute on all functions in schema public from public, anonymous, authenticated;

grant usage on schema public to anonymous, authenticated;
grant select, insert, update, delete on
  public.transactions, public.categories, public.budgets, public.goals, public.settings, public.agent_keys, public.agent_codes
  to authenticated;
grant select, update on public.agent_changes to authenticated;
grant select on public.data_revisions to authenticated;

grant execute on function
  public.signed_in_user(), public.user_data(uuid, bigint, boolean, boolean), public.my_data(bigint),
  public.read_user_row(uuid, text, uuid), public.put_user_row(uuid, text, jsonb), public.drop_user_row(uuid, text, uuid),
  public.delete_entries(uuid[]), public.change_entries(jsonb), public.replace_taken_ids(uuid[]), public.with_new_ids(jsonb, jsonb),
  public.delete_category(uuid, uuid), public.save_cycle_start(jsonb, jsonb), public.restore_user_data(jsonb),
  public.undo_agent_change(uuid, uuid)
  to authenticated;
grant execute on function
  public.agent_key_valid(text), public.agent_snapshot(text, bigint),
  public.agent_commit(text, text, text, jsonb, text), public.agent_undo(text, uuid),
  public.agent_exchange(text, text, text, text), public.agent_sign_out(text)
  to anonymous;
