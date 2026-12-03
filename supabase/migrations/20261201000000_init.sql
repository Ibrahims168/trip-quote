-- ════════════════════════════════════════════════════════════════════
-- TripQuote — initial schema
-- Multi-tenant: every tenant-owned row carries agency_id and is guarded
-- by row-level security. Supplier costs live only in tables that anon
-- users can never read; customers see quotes exclusively through the
-- SECURITY DEFINER function get_public_quote(), which omits all cost data.
-- ════════════════════════════════════════════════════════════════════

create extension if not exists pgcrypto;

-- ── Enums ───────────────────────────────────────────────────────────
create type public.plan_tier    as enum ('free', 'professional', 'business');
create type public.member_role  as enum ('owner', 'admin', 'agent');
create type public.quote_status as enum ('draft', 'sent', 'viewed', 'accepted', 'rejected', 'expired');
create type public.item_category as enum ('flight', 'hotel', 'transfer', 'activity', 'insurance', 'service', 'other');

-- ── Agencies (tenants) ──────────────────────────────────────────────
create table public.agencies (
  id                         uuid primary key default gen_random_uuid(),
  name                       text not null check (char_length(name) between 1 and 120),
  logo_url                   text,
  brand_color                text not null default '#1d4ed8' check (brand_color ~ '^#[0-9a-fA-F]{6}$'),
  accent_color               text not null default '#0b1b33' check (accent_color ~ '^#[0-9a-fA-F]{6}$'),
  email                      text,
  phone                      text,
  whatsapp                   text,
  website                    text,
  address                    text,
  social                     jsonb not null default '{}'::jsonb,
  default_currency           text not null default 'USD' check (default_currency in ('USD','EUR','GBP','ILS','AED','THB')),
  quote_language             text not null default 'en'  check (quote_language in ('en','ar','he')),
  quote_template             text not null default 'classic' check (quote_template in ('classic','editorial','minimal')),
  default_terms              text,
  default_payment_terms      text,
  default_cancellation_policy text,
  default_tax_rate           numeric(5,2) not null default 0 check (default_tax_rate between 0 and 100),
  default_markup             numeric(6,2) not null default 15 check (default_markup between 0 and 1000),
  custom_domain              text unique,
  -- Billing (writable only by service role — see column grants below)
  plan                       public.plan_tier not null default 'free',
  billing_interval           text check (billing_interval in ('month','year')),
  subscription_status        text not null default 'none',
  stripe_customer_id         text unique,
  stripe_subscription_id     text unique,
  current_period_end         timestamptz,
  cancel_at_period_end       boolean not null default false,
  -- Platform moderation
  suspended                  boolean not null default false,
  suspended_reason           text,
  quote_seq                  integer not null default 1000,
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now()
);

-- ── Users / membership ──────────────────────────────────────────────
create table public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text,
  full_name   text not null default '',
  locale      text not null default 'en',
  created_at  timestamptz not null default now()
);

create table public.agency_members (
  agency_id  uuid not null references public.agencies(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  role       public.member_role not null default 'agent',
  created_at timestamptz not null default now(),
  primary key (agency_id, user_id)
);
create index agency_members_user_idx on public.agency_members(user_id);

create table public.platform_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ── CRM ─────────────────────────────────────────────────────────────
create table public.customers (
  id          uuid primary key default gen_random_uuid(),
  agency_id   uuid not null references public.agencies(id) on delete cascade,
  full_name   text not null check (char_length(full_name) between 1 and 160),
  email       text,
  phone       text,
  country     text,
  notes       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index customers_agency_idx on public.customers(agency_id, created_at desc);

-- ── Quotes ──────────────────────────────────────────────────────────
create table public.quotes (
  id                   uuid primary key default gen_random_uuid(),
  agency_id            uuid not null references public.agencies(id) on delete cascade,
  customer_id          uuid references public.customers(id) on delete set null,
  created_by           uuid references auth.users(id) on delete set null,
  reference            text not null,
  title                text not null check (char_length(title) between 1 and 200),
  destination          text not null default '',
  start_date           date,
  end_date             date,
  adults               integer not null default 2 check (adults between 0 and 500),
  children             integer not null default 0 check (children between 0 and 500),
  currency             text not null default 'USD' check (currency in ('USD','EUR','GBP','ILS','AED','THB')),
  status               public.quote_status not null default 'draft',
  cover_image_url      text,
  intro                text,
  included             text[] not null default '{}',
  excluded             text[] not null default '{}',
  cancellation_policy  text,
  payment_terms        text,
  terms                text,
  notes_internal       text,       -- never shown to customer
  notes_customer       text,
  show_item_prices     boolean not null default false,
  valid_until          date,
  discount_type        text not null default 'amount' check (discount_type in ('amount','percent')),
  discount_value       numeric(12,2) not null default 0 check (discount_value >= 0),
  tax_rate             numeric(5,2) not null default 0 check (tax_rate between 0 and 100),
  -- Cached totals (recomputed server-side on every save)
  total_cost           numeric(14,2) not null default 0,   -- private
  subtotal             numeric(14,2) not null default 0,
  discount_amount      numeric(14,2) not null default 0,
  tax_amount           numeric(14,2) not null default 0,
  total                numeric(14,2) not null default 0,
  profit               numeric(14,2) not null default 0,   -- private
  -- Sharing / tracking
  public_token         text not null unique default encode(gen_random_bytes(18), 'hex'),
  sent_at              timestamptz,
  first_viewed_at      timestamptz,
  last_viewed_at       timestamptz,
  view_count           integer not null default 0,
  responded_at         timestamptz,
  response_note        text,
  reminder_sent_at     timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (agency_id, reference),
  check (end_date is null or start_date is null or end_date >= start_date)
);
create index quotes_agency_idx on public.quotes(agency_id, created_at desc);
create index quotes_status_idx on public.quotes(agency_id, status);
create index quotes_valid_idx  on public.quotes(valid_until) where status in ('sent','viewed');

create table public.quote_items (
  id           uuid primary key default gen_random_uuid(),
  quote_id     uuid not null references public.quotes(id) on delete cascade,
  agency_id    uuid not null references public.agencies(id) on delete cascade,
  category     public.item_category not null default 'other',
  title        text not null check (char_length(title) between 1 and 200),
  description  text,
  details      jsonb not null default '{}'::jsonb,
  image_url    text,
  quantity     numeric(10,2) not null default 1 check (quantity >= 0),
  unit_cost    numeric(12,2) not null default 0 check (unit_cost >= 0),   -- private
  unit_price   numeric(12,2) not null default 0 check (unit_price >= 0),
  sort_order   integer not null default 0
);
create index quote_items_quote_idx on public.quote_items(quote_id, sort_order);

create table public.itinerary_days (
  id             uuid primary key default gen_random_uuid(),
  quote_id       uuid not null references public.quotes(id) on delete cascade,
  agency_id      uuid not null references public.agencies(id) on delete cascade,
  sort_order     integer not null default 0,
  title          text not null default '',
  location       text,
  description    text,
  image_url      text,
  accommodation  text,
  transport      text,
  activities     text[] not null default '{}'
);
create index itinerary_days_quote_idx on public.itinerary_days(quote_id, sort_order);

create table public.quote_events (
  id         bigint generated always as identity primary key,
  quote_id   uuid not null references public.quotes(id) on delete cascade,
  agency_id  uuid not null references public.agencies(id) on delete cascade,
  type       text not null check (type in ('created','updated','sent','viewed','accepted','rejected','expired','reminder_sent')),
  meta       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index quote_events_agency_idx on public.quote_events(agency_id, created_at desc);

-- ── Platform tables ─────────────────────────────────────────────────
create table public.coupons (
  id                 uuid primary key default gen_random_uuid(),
  code               text not null unique check (code ~ '^[A-Z0-9_-]{3,32}$'),
  percent_off        numeric(5,2) check (percent_off > 0 and percent_off <= 100),
  duration           text not null default 'once' check (duration in ('once','repeating','forever')),
  duration_in_months integer,
  max_redemptions    integer,
  expires_at         timestamptz,
  active             boolean not null default true,
  stripe_coupon_id   text,
  stripe_promotion_code_id text,
  created_at         timestamptz not null default now()
);

create table public.support_tickets (
  id          uuid primary key default gen_random_uuid(),
  agency_id   uuid references public.agencies(id) on delete cascade,
  user_id     uuid references auth.users(id) on delete set null,
  email       text,
  subject     text not null check (char_length(subject) between 3 and 200),
  message     text not null check (char_length(message) between 5 and 5000),
  status      text not null default 'open' check (status in ('open','pending','resolved')),
  admin_reply text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.platform_settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);
insert into public.platform_settings(key, value) values
  ('signups_enabled', 'true'::jsonb),
  ('announcement', '""'::jsonb),
  ('support_email', '"support@tripquote.app"'::jsonb);

create table public.stripe_events (
  id          text primary key,
  type        text not null,
  received_at timestamptz not null default now()
);

-- ════════════════════════════════════════════════════════════════════
-- Helper functions (SECURITY DEFINER so RLS policies can call them
-- without recursive policy evaluation)
-- ════════════════════════════════════════════════════════════════════
create or replace function public.is_agency_member(p_agency uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from agency_members m
    join agencies a on a.id = m.agency_id
    where m.agency_id = p_agency and m.user_id = auth.uid() and a.suspended = false
  );
$$;

create or replace function public.has_agency_role(p_agency uuid, p_roles public.member_role[])
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from agency_members m
    join agencies a on a.id = m.agency_id
    where m.agency_id = p_agency and m.user_id = auth.uid()
      and m.role = any(p_roles) and a.suspended = false
  );
$$;

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from platform_admins where user_id = auth.uid());
$$;

create or replace function public.try_uuid(p text)
returns uuid language plpgsql immutable as $$
begin
  return p::uuid;
exception when others then
  return null;
end $$;

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create trigger agencies_touch  before update on public.agencies  for each row execute function public.touch_updated_at();
create trigger customers_touch before update on public.customers for each row execute function public.touch_updated_at();
create trigger quotes_touch    before update on public.quotes    for each row execute function public.touch_updated_at();
create trigger tickets_touch   before update on public.support_tickets for each row execute function public.touch_updated_at();

-- ── New user → profile + agency + owner membership ──────────────────
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_agency   uuid;
  v_currency text := upper(coalesce(new.raw_user_meta_data->>'currency', 'USD'));
  v_name     text := left(coalesce(nullif(trim(new.raw_user_meta_data->>'agency_name'), ''), 'My Travel Agency'), 120);
begin
  insert into profiles (id, email, full_name)
  values (new.id, new.email, left(coalesce(new.raw_user_meta_data->>'full_name', ''), 120));

  -- Team invites / platform admins set skip_agency=true
  if coalesce(new.raw_user_meta_data->>'skip_agency', 'false') <> 'true' then
    if v_currency not in ('USD','EUR','GBP','ILS','AED','THB') then v_currency := 'USD'; end if;
    insert into agencies (name, email, default_currency)
    values (v_name, new.email, v_currency)
    returning id into v_agency;
    insert into agency_members (agency_id, user_id, role) values (v_agency, new.id, 'owner');
  end if;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ── Quote numbering + plan limits (enforced in the database) ────────
create or replace function public.before_quote_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_plan  public.plan_tier;
  v_seq   integer;
  v_count integer;
begin
  update agencies set quote_seq = quote_seq + 1
   where id = new.agency_id
   returning plan, quote_seq into v_plan, v_seq;

  if v_plan = 'free' then
    select count(*) into v_count from quotes
     where agency_id = new.agency_id
       and created_at >= date_trunc('month', now());
    if v_count >= 3 then
      raise exception 'PLAN_LIMIT_REACHED: The Free plan includes 3 quotations per month.'
        using errcode = 'P0001';
    end if;
  end if;

  new.reference := 'Q-' || v_seq::text;
  return new;
end $$;

create trigger quotes_before_insert
  before insert on public.quotes
  for each row execute function public.before_quote_insert();

-- ════════════════════════════════════════════════════════════════════
-- Row-level security
-- ════════════════════════════════════════════════════════════════════
alter table public.agencies          enable row level security;
alter table public.profiles          enable row level security;
alter table public.agency_members    enable row level security;
alter table public.platform_admins   enable row level security;
alter table public.customers         enable row level security;
alter table public.quotes            enable row level security;
alter table public.quote_items       enable row level security;
alter table public.itinerary_days    enable row level security;
alter table public.quote_events      enable row level security;
alter table public.coupons           enable row level security;
alter table public.support_tickets   enable row level security;
alter table public.platform_settings enable row level security;
alter table public.stripe_events     enable row level security;

-- Agencies: members read; owners/admins update branding columns only.
create policy agencies_select on public.agencies for select to authenticated
  using (exists (select 1 from agency_members m where m.agency_id = agencies.id and m.user_id = auth.uid()));
create policy agencies_update on public.agencies for update to authenticated
  using (public.has_agency_role(id, array['owner','admin']::public.member_role[]))
  with check (public.has_agency_role(id, array['owner','admin']::public.member_role[]));

revoke insert, update, delete on public.agencies from anon, authenticated;
grant update (name, logo_url, brand_color, accent_color, email, phone, whatsapp, website, address,
              social, default_currency, quote_language, quote_template, default_terms,
              default_payment_terms, default_cancellation_policy, default_tax_rate,
              default_markup, custom_domain)
  on public.agencies to authenticated;

-- Profiles: self only.
create policy profiles_self_select on public.profiles for select to authenticated using (id = auth.uid());
create policy profiles_self_update on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_team_select on public.profiles for select to authenticated
  using (exists (
    select 1 from agency_members me join agency_members them on them.agency_id = me.agency_id
    where me.user_id = auth.uid() and them.user_id = profiles.id
  ));

-- Membership: members see their agency's roster.
create policy members_select on public.agency_members for select to authenticated
  using (user_id = auth.uid() or public.is_agency_member(agency_id));
revoke insert, update, delete on public.agency_members from anon, authenticated;

create policy platform_admins_self on public.platform_admins for select to authenticated using (user_id = auth.uid());

-- Tenant-owned tables: full CRUD for members of the owning agency.
create policy customers_all on public.customers for all to authenticated
  using (public.is_agency_member(agency_id)) with check (public.is_agency_member(agency_id));

create policy quotes_all on public.quotes for all to authenticated
  using (public.is_agency_member(agency_id)) with check (public.is_agency_member(agency_id));

create policy quote_items_all on public.quote_items for all to authenticated
  using (public.is_agency_member(agency_id))
  with check (public.is_agency_member(agency_id)
              and exists (select 1 from quotes q where q.id = quote_id and q.agency_id = quote_items.agency_id));

create policy itinerary_days_all on public.itinerary_days for all to authenticated
  using (public.is_agency_member(agency_id))
  with check (public.is_agency_member(agency_id)
              and exists (select 1 from quotes q where q.id = quote_id and q.agency_id = itinerary_days.agency_id));

create policy quote_events_select on public.quote_events for select to authenticated
  using (public.is_agency_member(agency_id));
create policy quote_events_insert on public.quote_events for insert to authenticated
  with check (public.is_agency_member(agency_id)
              and exists (select 1 from quotes q where q.id = quote_id and q.agency_id = quote_events.agency_id));

-- Support: agency members create & read their own tickets.
create policy tickets_select on public.support_tickets for select to authenticated
  using (user_id = auth.uid() or (agency_id is not null and public.is_agency_member(agency_id)));
create policy tickets_insert on public.support_tickets for insert to authenticated
  with check (user_id = auth.uid() and (agency_id is null or public.is_agency_member(agency_id)));

-- Platform settings: readable by everyone (no secrets stored here).
create policy settings_read on public.platform_settings for select to anon, authenticated using (true);

-- coupons / stripe_events: no policies → service role only.

-- ════════════════════════════════════════════════════════════════════
-- Public (customer-facing) API — the ONLY path anonymous users have.
-- ════════════════════════════════════════════════════════════════════
create or replace function public.get_public_quote(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  q quotes;
  a agencies;
  c customers;
begin
  if p_token is null or char_length(p_token) < 20 then return null; end if;

  select * into q from quotes where public_token = p_token;
  if not found then return null; end if;
  if q.status = 'draft' and not public.is_agency_member(q.agency_id) then return null; end if;

  select * into a from agencies where id = q.agency_id;
  if a.suspended then return null; end if;
  select * into c from customers where id = q.customer_id;

  return jsonb_build_object(
    'is_preview', q.status = 'draft' or public.is_agency_member(q.agency_id),
    'quote', jsonb_build_object(
      'reference', q.reference, 'title', q.title, 'destination', q.destination,
      'start_date', q.start_date, 'end_date', q.end_date,
      'adults', q.adults, 'children', q.children, 'currency', q.currency,
      'status', case when q.status in ('sent','viewed') and q.valid_until < current_date then 'expired' else q.status::text end,
      'cover_image_url', q.cover_image_url, 'intro', q.intro,
      'included', q.included, 'excluded', q.excluded,
      'cancellation_policy', q.cancellation_policy, 'payment_terms', q.payment_terms,
      'terms', q.terms, 'notes_customer', q.notes_customer,
      'show_item_prices', q.show_item_prices, 'valid_until', q.valid_until,
      'subtotal', q.subtotal, 'discount_amount', q.discount_amount,
      'tax_rate', q.tax_rate, 'tax_amount', q.tax_amount, 'total', q.total,
      'responded_at', q.responded_at, 'created_at', q.created_at
    ),
    'customer', case when c.id is null then null else jsonb_build_object('full_name', c.full_name) end,
    'agency', jsonb_build_object(
      'name', a.name, 'logo_url', a.logo_url,
      'brand_color', case when a.plan = 'free' then '#1d4ed8' else a.brand_color end,
      'accent_color', case when a.plan = 'free' then '#0b1b33' else a.accent_color end,
      'email', a.email, 'phone', a.phone, 'whatsapp', a.whatsapp, 'website', a.website,
      'address', a.address, 'social', a.social, 'plan', a.plan,
      'quote_language', a.quote_language,
      'quote_template', case when a.plan = 'free' then 'classic' else a.quote_template end
    ),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'category', i.category, 'title', i.title, 'description', i.description,
        'details', i.details, 'image_url', i.image_url, 'quantity', i.quantity,
        'line_total', case when q.show_item_prices then round(i.quantity * i.unit_price, 2) else null end
      ) order by i.sort_order)
      from quote_items i where i.quote_id = q.id), '[]'::jsonb),
    'days', coalesce((
      select jsonb_agg(jsonb_build_object(
        'title', d.title, 'location', d.location, 'description', d.description,
        'image_url', d.image_url, 'accommodation', d.accommodation,
        'transport', d.transport, 'activities', d.activities
      ) order by d.sort_order)
      from itinerary_days d where d.quote_id = q.id), '[]'::jsonb)
  );
end $$;

-- Records a customer view. Returns info for the "first view" notification.
create or replace function public.track_quote_view(p_token text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  q quotes;
  v_first boolean;
begin
  select * into q from quotes where public_token = p_token for update;
  if not found or q.status = 'draft' then return null; end if;
  if public.is_agency_member(q.agency_id) then return jsonb_build_object('skipped', true); end if;

  v_first := q.first_viewed_at is null;

  update quotes set
    view_count      = view_count + 1,
    first_viewed_at = coalesce(first_viewed_at, now()),
    last_viewed_at  = now(),
    status          = case when status = 'sent' then 'viewed'::quote_status else status end
  where id = q.id;

  if v_first or q.last_viewed_at < now() - interval '30 minutes' then
    insert into quote_events (quote_id, agency_id, type) values (q.id, q.agency_id, 'viewed');
  end if;

  return (
    select jsonb_build_object('first_view', v_first, 'quote_id', q.id, 'reference', q.reference,
      'title', q.title, 'agency_email', a.email, 'agency_name', a.name, 'plan', a.plan,
      'customer_name', (select full_name from customers where id = q.customer_id))
    from agencies a where a.id = q.agency_id
  );
end $$;

-- Customer accepts or rejects. Returns info for the agent notification.
create or replace function public.respond_to_quote(p_token text, p_response text, p_note text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  q quotes;
begin
  if p_response not in ('accepted','rejected') then
    raise exception 'INVALID_RESPONSE' using errcode = 'P0001';
  end if;

  select * into q from quotes where public_token = p_token for update;
  if not found or q.status = 'draft' then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if q.status in ('accepted','rejected') then
    raise exception 'ALREADY_RESPONDED' using errcode = 'P0001';
  end if;
  if q.status = 'expired' or (q.valid_until is not null and q.valid_until < current_date) then
    update quotes set status = 'expired' where id = q.id and status <> 'expired';
    raise exception 'EXPIRED' using errcode = 'P0001';
  end if;

  update quotes set
    status = p_response::quote_status,
    responded_at = now(),
    response_note = left(p_note, 2000)
  where id = q.id;

  insert into quote_events (quote_id, agency_id, type, meta)
  values (q.id, q.agency_id, p_response, jsonb_build_object('note', left(p_note, 2000)));

  return (
    select jsonb_build_object('quote_id', q.id, 'reference', q.reference, 'title', q.title,
      'total', q.total, 'currency', q.currency, 'agency_email', a.email, 'agency_name', a.name,
      'customer_name', (select full_name from customers where id = q.customer_id))
    from agencies a where a.id = q.agency_id
  );
end $$;

-- Daily job: expire overdue quotes. Called by the cron route with the service role.
create or replace function public.expire_overdue_quotes()
returns integer language plpgsql volatile security definer set search_path = public as $$
declare v_count integer;
begin
  with expired as (
    update quotes set status = 'expired'
     where status in ('sent','viewed') and valid_until < current_date
     returning id, agency_id
  ), ev as (
    insert into quote_events (quote_id, agency_id, type) select id, agency_id, 'expired' from expired
  )
  select count(*) into v_count from expired;
  return v_count;
end $$;

revoke execute on function public.expire_overdue_quotes() from public, anon, authenticated;
grant execute on function public.get_public_quote(text)  to anon, authenticated;
grant execute on function public.track_quote_view(text)  to anon, authenticated;
grant execute on function public.respond_to_quote(text, text, text) to anon, authenticated;

-- ════════════════════════════════════════════════════════════════════
-- Storage: public-read bucket, writes restricted to <agency_id>/… paths
-- ════════════════════════════════════════════════════════════════════
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('agency-assets', 'agency-assets', true, 5242880,
        array['image/png','image/jpeg','image/webp','image/gif','image/svg+xml'])
on conflict (id) do nothing;

create policy "agency assets: members upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'agency-assets'
              and public.is_agency_member(public.try_uuid((storage.foldername(name))[1])));
create policy "agency assets: members update" on storage.objects for update to authenticated
  using (bucket_id = 'agency-assets'
         and public.is_agency_member(public.try_uuid((storage.foldername(name))[1])));
create policy "agency assets: members delete" on storage.objects for delete to authenticated
  using (bucket_id = 'agency-assets'
         and public.is_agency_member(public.try_uuid((storage.foldername(name))[1])));
