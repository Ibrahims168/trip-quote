-- ════════════════════════════════════════════════════════════════════
-- Extensions: per-workspace activation status and settings.
-- The catalog itself lives in code (lib/extensions/registry.ts); this table
-- only stores what each agency has chosen. Additive and safe to re-run.
-- ════════════════════════════════════════════════════════════════════

create table if not exists public.agency_extensions (
  agency_id                 uuid not null references public.agencies(id) on delete cascade,
  extension_id              text not null check (extension_id ~ '^[a-z0-9][a-z0-9-]{1,63}$'),
  enabled                   boolean not null default false,
  settings                  jsonb not null default '{}'::jsonb
                              check (jsonb_typeof(settings) = 'object' and octet_length(settings::text) <= 16000),
  enabled_at                timestamptz,
  enabled_by                uuid references auth.users(id) on delete set null,
  updated_by                uuid references auth.users(id) on delete set null,
  early_access_requested_at timestamptz,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  primary key (agency_id, extension_id)
);

drop trigger if exists agency_extensions_touch on public.agency_extensions;
create trigger agency_extensions_touch before update on public.agency_extensions
  for each row execute function public.touch_updated_at();

alter table public.agency_extensions enable row level security;

-- Every member sees which extensions are on (the app adapts for them too)…
drop policy if exists agency_extensions_select on public.agency_extensions;
create policy agency_extensions_select on public.agency_extensions for select to authenticated
  using (public.is_agency_member(agency_id));

-- …but only owners and admins change them.
drop policy if exists agency_extensions_insert on public.agency_extensions;
create policy agency_extensions_insert on public.agency_extensions for insert to authenticated
  with check (public.has_agency_role(agency_id, array['owner','admin']::public.member_role[]));

drop policy if exists agency_extensions_update on public.agency_extensions;
create policy agency_extensions_update on public.agency_extensions for update to authenticated
  using (public.has_agency_role(agency_id, array['owner','admin']::public.member_role[]))
  with check (public.has_agency_role(agency_id, array['owner','admin']::public.member_role[]));

drop policy if exists agency_extensions_delete on public.agency_extensions;
create policy agency_extensions_delete on public.agency_extensions for delete to authenticated
  using (public.has_agency_role(agency_id, array['owner','admin']::public.member_role[]));

revoke all on public.agency_extensions from anon;
grant select, insert, update, delete on public.agency_extensions to authenticated;
