-- ════════════════════════════════════════════════════════════════════
-- Sales workspace & CRM: tags, archive, negotiation flag, assignment,
-- customer segments/preferences, notes and follow-up reminders.
-- Additive only: no existing column, row or policy is removed.
-- ════════════════════════════════════════════════════════════════════

-- ── Quotations ──────────────────────────────────────────────────────
alter table public.quotes
  add column if not exists archived_at    timestamptz,
  add column if not exists tags           text[] not null default '{}',
  add column if not exists assigned_to    uuid references auth.users(id) on delete set null,
  -- Agent-set pipeline flag. Never changes the customer-driven status.
  add column if not exists in_negotiation boolean not null default false;

create index if not exists quotes_active_idx on public.quotes(agency_id, updated_at desc) where archived_at is null;
create index if not exists quotes_tags_idx on public.quotes using gin (tags);

-- Negotiation only makes sense while a quotation is open.
create or replace function public.quotes_negotiation_guard()
returns trigger language plpgsql as $$
begin
  if new.in_negotiation and new.status not in ('sent','viewed') then
    new.in_negotiation := false;
  end if;
  return new;
end $$;
drop trigger if exists quotes_negotiation_guard on public.quotes;
create trigger quotes_negotiation_guard before insert or update on public.quotes
  for each row execute function public.quotes_negotiation_guard();

-- Assignee must belong to the same agency.
create or replace function public.quotes_assignee_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.assigned_to is not null and not exists (
    select 1 from agency_members m where m.agency_id = new.agency_id and m.user_id = new.assigned_to
  ) then
    raise exception 'ASSIGNEE_NOT_MEMBER' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists quotes_assignee_guard on public.quotes;
create trigger quotes_assignee_guard before insert or update of assigned_to on public.quotes
  for each row execute function public.quotes_assignee_guard();

-- ── Customers ───────────────────────────────────────────────────────
alter table public.customers
  -- null = automatic segment computed from real quotation history
  add column if not exists status             text check (status is null or status in ('new_lead','active_lead','existing','returning','vip','inactive')),
  add column if not exists tags               text[] not null default '{}',
  add column if not exists preferred_language text check (preferred_language is null or char_length(preferred_language) <= 10),
  add column if not exists preferred_currency text check (preferred_currency is null or preferred_currency in ('USD','EUR','GBP','ILS','AED','THB')),
  add column if not exists preferences        jsonb not null default '{}'::jsonb,
  add column if not exists archived_at        timestamptz;

create index if not exists customers_email_idx on public.customers(agency_id, lower(email)) where email is not null;
create index if not exists customers_phone_idx on public.customers(agency_id, phone) where phone is not null;
create index if not exists customers_tags_idx on public.customers using gin (tags);
create index if not exists quotes_customer_idx on public.quotes(customer_id);

-- ── Notes (private to the agency) ───────────────────────────────────
create table if not exists public.notes (
  id          uuid primary key default gen_random_uuid(),
  agency_id   uuid not null references public.agencies(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete cascade,
  quote_id    uuid references public.quotes(id) on delete cascade,
  body        text not null check (char_length(body) between 1 and 5000),
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  check (customer_id is not null or quote_id is not null)
);
create index if not exists notes_customer_idx on public.notes(customer_id, created_at desc);
create index if not exists notes_quote_idx on public.notes(quote_id, created_at desc);
alter table public.notes enable row level security;
drop policy if exists notes_all on public.notes;
create policy notes_all on public.notes for all to authenticated
  using (public.is_agency_member(agency_id))
  with check (
    public.is_agency_member(agency_id)
    and (customer_id is null or exists (select 1 from customers c where c.id = customer_id and c.agency_id = notes.agency_id))
    and (quote_id is null or exists (select 1 from quotes q where q.id = quote_id and q.agency_id = notes.agency_id))
  );

-- ── Follow-up reminders ─────────────────────────────────────────────
create table if not exists public.follow_ups (
  id          uuid primary key default gen_random_uuid(),
  agency_id   uuid not null references public.agencies(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete cascade,
  quote_id    uuid references public.quotes(id) on delete cascade,
  due_date    date not null,
  note        text check (note is null or char_length(note) <= 1000),
  done_at     timestamptz,
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  check (customer_id is not null or quote_id is not null)
);
create index if not exists follow_ups_open_idx on public.follow_ups(agency_id, due_date) where done_at is null;
alter table public.follow_ups enable row level security;
drop policy if exists follow_ups_all on public.follow_ups;
create policy follow_ups_all on public.follow_ups for all to authenticated
  using (public.is_agency_member(agency_id))
  with check (
    public.is_agency_member(agency_id)
    and (customer_id is null or exists (select 1 from customers c where c.id = customer_id and c.agency_id = follow_ups.agency_id))
    and (quote_id is null or exists (select 1 from quotes q where q.id = quote_id and q.agency_id = follow_ups.agency_id))
  );
