-- Reading everything in one request, and not at all when nothing changed.

-- Moves with every change to a user's data. A reader sends back the number it
-- has; if it still matches, what it holds is current.
create table public.data_revisions (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  revision bigint not null
);

alter table public.data_revisions enable row level security;
create policy "owner reads" on public.data_revisions for select to authenticated
  using ((select auth.uid()) = user_id);
grant select on public.data_revisions to authenticated, service_role;

-- Runs as its owner, because nobody else may write a revision. The join skips
-- an account that is being deleted, whose rows go after it.
create function public.bump_revision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.data_revisions as r (user_id, revision)
  select distinct c.user_id, 1 from changed c join auth.users u on u.id = c.user_id
  on conflict (user_id) do update set revision = r.revision + 1;
  return null;
end;
$$;

revoke execute on function public.bump_revision() from public, anon, authenticated;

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

insert into public.data_revisions (user_id, revision)
select user_id, 1 from public.settings
union select user_id, 1 from public.transactions;

-- Everything a user has, with its revision; only the revision when p_known is
-- still current. Entries travel as one list per column, which is several times
-- quicker to build and read than a list of rows. Being stable, it all comes
-- from one moment.
create function public.user_data(p_user uuid, p_known bigint default null, p_for_agent boolean default false)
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
        'amount', coalesce(json_agg(t.amount), '[]'),
        'type', coalesce(json_agg(t.type), '[]'),
        'category_id', coalesce(json_agg(t.category_id), '[]'),
        'description', coalesce(json_agg(t.description), '[]'),
        'date', coalesce(json_agg(t.date), '[]'),
        'notes', coalesce(json_agg(t.notes), '[]'),
        'tags', coalesce(json_agg(t.tags), '[]'),
        'budget_id', coalesce(json_agg(t.budget_id), '[]'),
        'currency', coalesce(json_agg(t.currency), '[]'))
      from (select * from public.transactions where user_id = p_user order by date desc, created_at desc, id) t)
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
  select public.user_data((select auth.uid()), p_known);
$$;

drop function public.agent_snapshot(text);

-- What an agent call needs, in one round trip. Null when the key is unknown.
create function public.agent_snapshot(p_key_hash text, p_known bigint default null)
returns json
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

  return json_build_object(
    'userId', k.user_id,
    'showIncome', k.show_income,
    'timezone', k.timezone,
    'changes', coalesce((
      select json_agg(json_build_object('id', a.id, 'summary', a.summary, 'at', a.created_at, 'undone', a.undone_at is not null,
                                        'income', a.changes @@ '$[*].*.type == "income"' or a.summary like '%income goal%')
                      order by a.created_at desc)
      from (select * from public.agent_changes where user_id = k.user_id order by created_at desc limit 10) a), '[]'),
    'data', public.user_data(k.user_id, p_known, true)
  );
end;
$$;

revoke execute on function public.user_data(uuid, bigint, boolean), public.my_data(bigint), public.agent_snapshot(text, bigint) from public, anon, authenticated;
grant execute on function public.user_data(uuid, bigint, boolean), public.my_data(bigint) to authenticated, service_role;
grant execute on function public.agent_snapshot(text, bigint) to service_role;
