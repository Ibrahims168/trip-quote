-- ════════════════════════════════════════════════════════════════════
-- Home page preferences (shortcuts, sections, spacing, landing page).
-- Stored per user AND per workspace: `home` holds { "<agency id>": {...} }.
-- Self-contained: also creates user_preferences if 20261210 wasn't run.
-- Additive only — safe to re-run.
-- ════════════════════════════════════════════════════════════════════

create table if not exists public.user_preferences (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  dashboard   jsonb not null default '{}'::jsonb check (octet_length(dashboard::text) <= 32768),
  updated_at  timestamptz not null default now()
);

alter table public.user_preferences
  add column if not exists home jsonb not null default '{}'::jsonb;

do $$ begin
  alter table public.user_preferences add constraint user_preferences_home_size check (octet_length(home::text) <= 32768);
exception when duplicate_object then null; end $$;

alter table public.user_preferences enable row level security;

drop policy if exists user_preferences_self on public.user_preferences;
create policy user_preferences_self on public.user_preferences for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists mfa_required on public.user_preferences;
create policy mfa_required on public.user_preferences as restrictive for all to authenticated
  using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));

revoke all on public.user_preferences from anon;
grant select, insert, update, delete on public.user_preferences to authenticated;

notify pgrst, 'reload schema';
