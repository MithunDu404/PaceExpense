-- Adds income PIN fields to settings
alter table public.settings
  add column if not exists income_pin_enabled boolean not null default false;

alter table public.settings
  add column if not exists income_pin_hash text;
