-- ════════════════════════════════════════════════════════════════════
-- Integrations Hub & Automations
--
--   integration_connections  one row per workspace per connected service
--   integration_secrets      encrypted credentials — NO browser access at all
--   integration_activity     activity + audit log (server-written only)
--   integration_webhook_receipts  replay protection for inbound webhooks
--   automations / automation_runs / automation_events (outbox)
--   api_keys                 Developer API keys (hashed)
--   quote_payments + quotes.booking_*   bookings & payment schedules
--   customers.* consent      messaging consent & verified chat links
--
-- Additive and safe to re-run. Nothing existing is removed or rewritten.
-- ════════════════════════════════════════════════════════════════════

-- ── 1. Connections ──────────────────────────────────────────────────
create table if not exists public.integration_connections (
  id             uuid primary key default gen_random_uuid(),
  agency_id      uuid not null references public.agencies(id) on delete cascade,
  integration_id text not null check (integration_id ~ '^[a-z0-9][a-z0-9-]{1,63}$'),
  status         text not null default 'connected' check (status in ('connected','error','expired','disconnected')),
  account_label  text check (account_label is null or char_length(account_label) <= 200),
  scopes         text[] not null default '{}',
  config         jsonb not null default '{}'::jsonb
                   check (jsonb_typeof(config) = 'object' and octet_length(config::text) <= 16000),
  allowed_roles  public.member_role[] not null default array['owner','admin','agent']::public.member_role[],
  last_sync_at   timestamptz,
  last_error     text check (last_error is null or char_length(last_error) <= 1000),
  last_error_at  timestamptz,
  error_count    integer not null default 0,
  connected_by   uuid references auth.users(id) on delete set null,
  connected_at   timestamptz not null default now(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (agency_id, integration_id)
);
create index if not exists integration_connections_agency_idx on public.integration_connections(agency_id);

drop trigger if exists integration_connections_touch on public.integration_connections;
create trigger integration_connections_touch before update on public.integration_connections
  for each row execute function public.touch_updated_at();

alter table public.integration_connections enable row level security;
-- Members can see what is connected (so the app adapts for them).
-- All writes go through server code that checks the member's role first.
drop policy if exists integration_connections_select on public.integration_connections;
create policy integration_connections_select on public.integration_connections for select to authenticated
  using (public.is_agency_member(agency_id));
revoke all on public.integration_connections from anon;
revoke insert, update, delete on public.integration_connections from authenticated;
grant select on public.integration_connections to authenticated;

-- ── 2. Secrets (encrypted at rest, server-only) ─────────────────────
-- Ciphertext is AES-256-GCM, bound to (agency_id, connection_id) so a value
-- copied into another workspace's row can't be decrypted.
create table if not exists public.integration_secrets (
  connection_id uuid primary key references public.integration_connections(id) on delete cascade,
  agency_id     uuid not null references public.agencies(id) on delete cascade,
  ciphertext    text not null check (char_length(ciphertext) <= 20000),
  updated_at    timestamptz not null default now()
);
alter table public.integration_secrets enable row level security;
-- No policies on purpose: only the service role can read or write.
revoke all on public.integration_secrets from anon, authenticated;

-- ── 3. Activity & audit log ─────────────────────────────────────────
create table if not exists public.integration_activity (
  id             bigint generated always as identity primary key,
  agency_id      uuid not null references public.agencies(id) on delete cascade,
  integration_id text,
  connection_id  uuid references public.integration_connections(id) on delete set null,
  automation_id  uuid,
  actor_id       uuid references auth.users(id) on delete set null,
  kind           text not null check (kind in ('connect','disconnect','configure','permission','sync','action','webhook','error','api_key','automation','consent')),
  level          text not null default 'info' check (level in ('info','warn','error')),
  message        text not null check (char_length(message) between 1 and 500),
  meta           jsonb not null default '{}'::jsonb check (jsonb_typeof(meta) = 'object' and octet_length(meta::text) <= 8000),
  created_at     timestamptz not null default now()
);
create index if not exists integration_activity_agency_idx on public.integration_activity(agency_id, created_at desc);
create index if not exists integration_activity_integration_idx on public.integration_activity(agency_id, integration_id, created_at desc);
alter table public.integration_activity enable row level security;
drop policy if exists integration_activity_select on public.integration_activity;
create policy integration_activity_select on public.integration_activity for select to authenticated
  using (public.is_agency_member(agency_id));
-- Server-written only, so entries can't be forged or erased from the browser.
revoke all on public.integration_activity from anon;
revoke insert, update, delete on public.integration_activity from authenticated;
grant select on public.integration_activity to authenticated;

-- ── 4. Webhook replay protection ────────────────────────────────────
create table if not exists public.integration_webhook_receipts (
  connection_id uuid not null references public.integration_connections(id) on delete cascade,
  external_id   text not null check (char_length(external_id) <= 200),
  received_at   timestamptz not null default now(),
  primary key (connection_id, external_id)
);
alter table public.integration_webhook_receipts enable row level security;
revoke all on public.integration_webhook_receipts from anon, authenticated;

-- ── 5. Automations ──────────────────────────────────────────────────
create table if not exists public.automations (
  id             uuid primary key default gen_random_uuid(),
  agency_id      uuid not null references public.agencies(id) on delete cascade,
  name           text not null check (char_length(name) between 1 and 120),
  description    text check (description is null or char_length(description) <= 500),
  trigger        text not null check (trigger in ('quotation.created','quotation.accepted','quotation.expired','booking.confirmed','payment.received','payment.overdue','customer.added','departure.upcoming')),
  trigger_config jsonb not null default '{}'::jsonb check (jsonb_typeof(trigger_config) = 'object' and octet_length(trigger_config::text) <= 4000),
  conditions     jsonb not null default '{"match":"all","rules":[]}'::jsonb check (jsonb_typeof(conditions) = 'object' and octet_length(conditions::text) <= 8000),
  actions        jsonb not null default '[]'::jsonb check (jsonb_typeof(actions) = 'array' and jsonb_array_length(actions) <= 10 and octet_length(actions::text) <= 32000),
  enabled        boolean not null default false,
  template_id    text check (template_id is null or char_length(template_id) <= 64),
  run_count      integer not null default 0,
  last_run_at    timestamptz,
  last_status    text,
  created_by     uuid references auth.users(id) on delete set null,
  updated_by     uuid references auth.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists automations_trigger_idx on public.automations(agency_id, trigger) where enabled;

drop trigger if exists automations_touch on public.automations;
create trigger automations_touch before update on public.automations
  for each row execute function public.touch_updated_at();

alter table public.automations enable row level security;
drop policy if exists automations_select on public.automations;
create policy automations_select on public.automations for select to authenticated
  using (public.is_agency_member(agency_id));
drop policy if exists automations_insert on public.automations;
create policy automations_insert on public.automations for insert to authenticated
  with check (public.has_agency_role(agency_id, array['owner','admin']::public.member_role[]));
drop policy if exists automations_update on public.automations;
create policy automations_update on public.automations for update to authenticated
  using (public.has_agency_role(agency_id, array['owner','admin']::public.member_role[]))
  with check (public.has_agency_role(agency_id, array['owner','admin']::public.member_role[]));
drop policy if exists automations_delete on public.automations;
create policy automations_delete on public.automations for delete to authenticated
  using (public.has_agency_role(agency_id, array['owner','admin']::public.member_role[]));
revoke all on public.automations from anon;
grant select, insert, update, delete on public.automations to authenticated;

-- Event outbox, filled by triggers below and drained by the server.
create table if not exists public.automation_events (
  id           bigint generated always as identity primary key,
  agency_id    uuid not null references public.agencies(id) on delete cascade,
  type         text not null,
  subject_type text not null check (subject_type in ('quote','customer','payment')),
  subject_id   uuid not null,
  payload      jsonb not null default '{}'::jsonb,
  dedupe_key   text not null,
  status       text not null default 'pending' check (status in ('pending','processing','done','failed')),
  attempts     integer not null default 0,
  available_at timestamptz not null default now(),
  locked_at    timestamptz,
  processed_at timestamptz,
  error        text,
  created_at   timestamptz not null default now(),
  unique (agency_id, dedupe_key)
);
create index if not exists automation_events_pending_idx on public.automation_events(available_at) where status in ('pending','processing');
alter table public.automation_events enable row level security;
revoke all on public.automation_events from anon, authenticated;

create table if not exists public.automation_runs (
  id            uuid primary key default gen_random_uuid(),
  agency_id     uuid not null references public.agencies(id) on delete cascade,
  automation_id uuid not null references public.automations(id) on delete cascade,
  event_id      bigint references public.automation_events(id) on delete set null,
  trigger       text not null,
  subject       jsonb not null default '{}'::jsonb,
  status        text not null default 'running' check (status in ('running','success','partial','failed','skipped')),
  steps         jsonb not null default '[]'::jsonb,
  error         text check (error is null or char_length(error) <= 1000),
  attempts      integer not null default 1,
  next_retry_at timestamptz,
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  unique (automation_id, event_id)
);
create index if not exists automation_runs_agency_idx on public.automation_runs(agency_id, started_at desc);
create index if not exists automation_runs_retry_idx on public.automation_runs(next_retry_at) where next_retry_at is not null;
alter table public.automation_runs enable row level security;
drop policy if exists automation_runs_select on public.automation_runs;
create policy automation_runs_select on public.automation_runs for select to authenticated
  using (public.is_agency_member(agency_id));
revoke all on public.automation_runs from anon;
revoke insert, update, delete on public.automation_runs from authenticated;
grant select on public.automation_runs to authenticated;

-- ── 6. Developer API keys ───────────────────────────────────────────
create table if not exists public.api_keys (
  id           uuid primary key default gen_random_uuid(),
  agency_id    uuid not null references public.agencies(id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 80),
  prefix       text not null check (prefix ~ '^tq_live_[A-Za-z0-9]{4,8}$'),
  key_hash     text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  scopes       text[] not null default '{}' check (scopes <@ array['quotes:read','customers:read','customers:write']::text[]),
  created_by   uuid references auth.users(id) on delete set null,
  last_used_at timestamptz,
  expires_at   timestamptz,
  revoked_at   timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists api_keys_agency_idx on public.api_keys(agency_id, created_at desc);
alter table public.api_keys enable row level security;
drop policy if exists api_keys_select on public.api_keys;
create policy api_keys_select on public.api_keys for select to authenticated
  using (public.has_agency_role(agency_id, array['owner','admin']::public.member_role[]));
revoke all on public.api_keys from anon;
revoke insert, update, delete on public.api_keys from authenticated;
grant select on public.api_keys to authenticated;

-- ── 7. Bookings & payments ──────────────────────────────────────────
alter table public.quotes
  add column if not exists booking_status    text not null default 'none',
  add column if not exists booked_at         timestamptz,
  add column if not exists booking_reference text;
do $$ begin
  alter table public.quotes add constraint quotes_booking_status_check check (booking_status in ('none','confirmed','cancelled'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.quotes add constraint quotes_booking_reference_check check (booking_reference is null or char_length(booking_reference) <= 80);
exception when duplicate_object then null; end $$;

create table if not exists public.quote_payments (
  id           uuid primary key default gen_random_uuid(),
  agency_id    uuid not null references public.agencies(id) on delete cascade,
  quote_id     uuid not null references public.quotes(id) on delete cascade,
  label        text not null check (char_length(label) between 1 and 120),
  amount       numeric(14,2) not null check (amount > 0 and amount < 100000000),
  currency     text not null check (currency ~ '^[A-Z]{3}$'),
  due_date     date,
  status       text not null default 'pending' check (status in ('pending','paid','cancelled')),
  paid_at      timestamptz,
  method       text check (method is null or char_length(method) <= 40),
  external_ref text check (external_ref is null or char_length(external_ref) <= 200),
  checkout_url text check (checkout_url is null or (checkout_url ~ '^https://' and char_length(checkout_url) <= 2000)),
  created_by   uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists quote_payments_quote_idx on public.quote_payments(quote_id, due_date);
create index if not exists quote_payments_due_idx on public.quote_payments(agency_id, due_date) where status = 'pending';

drop trigger if exists quote_payments_touch on public.quote_payments;
create trigger quote_payments_touch before update on public.quote_payments
  for each row execute function public.touch_updated_at();

-- A payment may only belong to a quotation of the same agency.
create or replace function public.quote_payments_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from quotes q where q.id = new.quote_id and q.agency_id = new.agency_id) then
    raise exception 'QUOTE_NOT_IN_AGENCY' using errcode = 'P0001';
  end if;
  if new.status = 'paid' and new.paid_at is null then new.paid_at := now(); end if;
  if new.status <> 'paid' then new.paid_at := null; end if;
  return new;
end $$;
drop trigger if exists quote_payments_guard on public.quote_payments;
create trigger quote_payments_guard before insert or update on public.quote_payments
  for each row execute function public.quote_payments_guard();

alter table public.quote_payments enable row level security;
drop policy if exists quote_payments_all on public.quote_payments;
create policy quote_payments_all on public.quote_payments for all to authenticated
  using (public.is_agency_member(agency_id))
  with check (public.is_agency_member(agency_id));
revoke all on public.quote_payments from anon;
grant select, insert, update, delete on public.quote_payments to authenticated;

-- ── 8. Messaging consent on customers ───────────────────────────────
alter table public.customers
  add column if not exists whatsapp_consent_at      timestamptz,
  add column if not exists whatsapp_consent_source  text,
  add column if not exists whatsapp_opted_out_at    timestamptz,
  add column if not exists whatsapp_last_inbound_at timestamptz,
  add column if not exists telegram_chat_id         text,
  add column if not exists telegram_linked_at       timestamptz;
do $$ begin
  alter table public.customers add constraint customers_whatsapp_consent_source_check check (whatsapp_consent_source is null or char_length(whatsapp_consent_source) <= 200);
exception when duplicate_object then null; end $$;

-- Opt-outs, inbound timestamps and Telegram links are only ever set by
-- verified webhooks (service role). Agents can record or withdraw consent,
-- but can't erase a customer's opt-out or invent a chat link.
create or replace function public.customers_messaging_guard()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.whatsapp_opted_out_at := null;
      new.whatsapp_last_inbound_at := null;
      new.telegram_chat_id := null;
      new.telegram_linked_at := null;
    else
      new.whatsapp_opted_out_at := old.whatsapp_opted_out_at;
      new.whatsapp_last_inbound_at := old.whatsapp_last_inbound_at;
      new.telegram_chat_id := old.telegram_chat_id;
      new.telegram_linked_at := old.telegram_linked_at;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists customers_messaging_guard on public.customers;
create trigger customers_messaging_guard before insert or update on public.customers
  for each row execute function public.customers_messaging_guard();

-- ── 9. Notifications can come from automations & integrations ───────
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('billing','support','quotation','system','automation','integration'));

-- ── 10. Event emission (outbox) ─────────────────────────────────────
-- Only queues an event when the workspace has an enabled automation for it.
create or replace function public.emit_automation_event(
  p_agency uuid, p_type text, p_subject_type text, p_subject_id uuid, p_payload jsonb, p_dedupe text
) returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from automations a where a.agency_id = p_agency and a.trigger = p_type and a.enabled) then
    return;
  end if;
  insert into automation_events (agency_id, type, subject_type, subject_id, payload, dedupe_key)
  values (p_agency, p_type, p_subject_type, p_subject_id, coalesce(p_payload, '{}'::jsonb), p_dedupe)
  on conflict (agency_id, dedupe_key) do nothing;
end $$;
revoke all on function public.emit_automation_event(uuid, text, text, uuid, jsonb, text) from public, anon, authenticated;

create or replace function public.quotes_automation_events()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform emit_automation_event(new.agency_id, 'quotation.created', 'quote', new.id, '{}'::jsonb, 'quotation.created:' || new.id);
    return new;
  end if;
  if new.status is distinct from old.status then
    if new.status = 'accepted' then
      perform emit_automation_event(new.agency_id, 'quotation.accepted', 'quote', new.id, '{}'::jsonb,
        'quotation.accepted:' || new.id || ':' || coalesce(floor(extract(epoch from new.responded_at))::bigint, 0));
    elsif new.status = 'expired' then
      perform emit_automation_event(new.agency_id, 'quotation.expired', 'quote', new.id, '{}'::jsonb, 'quotation.expired:' || new.id);
    end if;
  end if;
  if new.booking_status = 'confirmed' and old.booking_status is distinct from 'confirmed' then
    perform emit_automation_event(new.agency_id, 'booking.confirmed', 'quote', new.id, '{}'::jsonb,
      'booking.confirmed:' || new.id || ':' || coalesce(floor(extract(epoch from new.booked_at))::bigint, 0));
  end if;
  return new;
end $$;
drop trigger if exists quotes_automation_events on public.quotes;
create trigger quotes_automation_events after insert or update on public.quotes
  for each row execute function public.quotes_automation_events();

create or replace function public.payments_automation_events()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'paid' and (tg_op = 'INSERT' or old.status is distinct from 'paid') then
    perform emit_automation_event(new.agency_id, 'payment.received', 'payment', new.id, '{}'::jsonb, 'payment.received:' || new.id);
  end if;
  return new;
end $$;
drop trigger if exists quote_payments_automation_events on public.quote_payments;
create trigger quote_payments_automation_events after insert or update on public.quote_payments
  for each row execute function public.payments_automation_events();

create or replace function public.customers_automation_events()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform emit_automation_event(new.agency_id, 'customer.added', 'customer', new.id, '{}'::jsonb, 'customer.added:' || new.id);
  return new;
end $$;
drop trigger if exists customers_automation_events on public.customers;
create trigger customers_automation_events after insert on public.customers
  for each row execute function public.customers_automation_events();

-- Time-based events (run daily by the cron job). Each threshold fires once,
-- even if a run was missed, thanks to the dedupe key.
create or replace function public.scan_time_based_automation_events()
returns integer language plpgsql security definer set search_path = public as $$
declare v_count integer := 0; v_n integer;
begin
  insert into automation_events (agency_id, type, subject_type, subject_id, payload, dedupe_key)
  select p.agency_id, 'payment.overdue', 'payment', p.id,
         jsonb_build_object('days_overdue', current_date - p.due_date), 'payment.overdue:' || p.id
  from quote_payments p
  where p.status = 'pending' and p.due_date < current_date
    and exists (select 1 from automations a where a.agency_id = p.agency_id and a.enabled and a.trigger = 'payment.overdue')
  on conflict (agency_id, dedupe_key) do nothing;
  get diagnostics v_n = row_count; v_count := v_count + v_n;

  insert into automation_events (agency_id, type, subject_type, subject_id, payload, dedupe_key)
  select distinct q.agency_id, 'departure.upcoming', 'quote', q.id,
         jsonb_build_object('days_until', q.start_date - current_date, 'days_before', t.days_before),
         'departure.upcoming:' || q.id || ':' || t.days_before || ':' || q.start_date
  from quotes q
  join (
    select a.agency_id, least(greatest(coalesce(public.try_int(a.trigger_config->>'days_before'), 7), 0), 60) as days_before
    from automations a where a.enabled and a.trigger = 'departure.upcoming'
  ) t on t.agency_id = q.agency_id
  where (q.status = 'accepted' or q.booking_status = 'confirmed')
    and q.booking_status <> 'cancelled'
    and q.start_date is not null
    and q.start_date >= current_date
    and q.start_date - current_date <= t.days_before
  on conflict (agency_id, dedupe_key) do nothing;
  get diagnostics v_n = row_count; v_count := v_count + v_n;
  return v_count;
end $$;
revoke all on function public.scan_time_based_automation_events() from public, anon, authenticated;

create or replace function public.try_int(p text)
returns integer language plpgsql immutable as $$
begin
  return p::integer;
exception when others then
  return null;
end $$;

-- Claims a batch of events for processing. Stuck "processing" rows are
-- re-claimed after 10 minutes; events give up after 5 attempts.
create or replace function public.claim_automation_events(p_limit integer default 25)
returns setof public.automation_events language sql security definer set search_path = public as $$
  update automation_events e
     set status = 'processing', attempts = e.attempts + 1, locked_at = now()
   where e.id in (
     select id from automation_events
      where attempts < 5
        and ((status = 'pending' and available_at <= now())
          or (status = 'processing' and locked_at < now() - interval '10 minutes'))
      order by id
      limit least(greatest(p_limit, 1), 100)
      for update skip locked
   )
  returning e.*;
$$;
revoke all on function public.claim_automation_events(integer) from public, anon, authenticated;
grant execute on function public.claim_automation_events(integer) to service_role;
grant execute on function public.scan_time_based_automation_events() to service_role;
