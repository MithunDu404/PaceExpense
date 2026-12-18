-- For the live database, once: lets agents such as Gemini sign in (OAuth).
-- Run it in Neon's SQL Editor, then "Refresh schema cache" on the Data API page.
begin;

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

alter table public.agent_codes enable row level security;
create policy "owner full access" on public.agent_codes for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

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

-- The Data API grants more than this by itself, so start from nothing.
revoke all on public.agent_codes from public, anonymous, authenticated;
revoke execute on function public.agent_exchange(text, text, text, text), public.agent_sign_out(text) from public, anonymous, authenticated;
grant select, insert, update, delete on public.agent_codes to authenticated;
grant execute on function public.agent_exchange(text, text, text, text), public.agent_sign_out(text) to anonymous;

commit;
