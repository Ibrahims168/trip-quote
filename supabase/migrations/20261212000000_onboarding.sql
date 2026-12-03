-- ════════════════════════════════════════════════════════════════════
-- Onboarding & learning progress (setup assistant, product tours,
-- dismissed tips, checklist, Learning Center). One row per user per
-- workspace; readable and writable only by that user, and only while they
-- are a member of the workspace. Additive only — safe to re-run.
-- ════════════════════════════════════════════════════════════════════

create table if not exists public.user_onboarding (
  user_id     uuid not null references auth.users(id) on delete cascade,
  agency_id   uuid not null references public.agencies(id) on delete cascade,
  state       jsonb not null default '{}'::jsonb
                check (jsonb_typeof(state) = 'object' and octet_length(state::text) <= 32768),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (user_id, agency_id)
);

create index if not exists user_onboarding_agency on public.user_onboarding (agency_id);

alter table public.user_onboarding enable row level security;

drop policy if exists user_onboarding_self on public.user_onboarding;
create policy user_onboarding_self on public.user_onboarding for all to authenticated
  using (user_id = auth.uid() and public.is_agency_member(agency_id))
  with check (user_id = auth.uid() and public.is_agency_member(agency_id));

-- Same 2FA rule as the other workspace tables.
drop policy if exists mfa_required on public.user_onboarding;
create policy mfa_required on public.user_onboarding as restrictive for all to authenticated
  using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));

revoke all on public.user_onboarding from anon;
grant select, insert, update, delete on public.user_onboarding to authenticated;

notify pgrst, 'reload schema';
