-- Budgeting months can start on payday instead of the 1st (1 keeps calendar months).
alter table public.settings
  add column if not exists cycle_start_day smallint not null default 1
    constraint settings_cycle_start_day_range check (cycle_start_day between 1 and 28);
