-- Changes that touch several rows, saved as one unit for the signed-in user.

-- Deletes a category. Its entries move to p_move_to, or stay without one;
-- budgets that counted it take the new category instead.
create function public.delete_category(p_id uuid, p_move_to uuid default null)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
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
  v_user uuid := (select auth.uid());
  v_row  jsonb;
begin
  if v_user is null then raise exception 'Not signed in'; end if;
  perform public.put_user_row(v_user, 'settings', p_settings);
  for v_row in select value from jsonb_array_elements(p_budgets) loop
    perform public.put_user_row(v_user, 'budgets', v_row);
  end loop;
end;
$$;

revoke execute on function public.delete_category(uuid, uuid), public.save_cycle_start(jsonb, jsonb) from public, anon;
grant execute on function public.delete_category(uuid, uuid), public.save_cycle_start(jsonb, jsonb) to authenticated, service_role;
