-- ════════════════════════════════════════════════════════════════════
-- Phase 1 upgrade — Smart builder, agency library, change requests
-- Additive only: no existing column, row or policy is removed.
-- ════════════════════════════════════════════════════════════════════

-- ── Trip profile (package type, hotel class, meal plan, transfers…) ─
alter table public.quotes add column if not exists trip_profile jsonb not null default '{}'::jsonb;

-- ── Reusable agency library ─────────────────────────────────────────
create table if not exists public.library_items (
  id            uuid primary key default gen_random_uuid(),
  agency_id     uuid not null references public.agencies(id) on delete cascade,
  kind          text not null check (kind in ('hotel','destination','transfer','activity','flight','supplier','description','policy','terms','package')),
  title         text not null check (char_length(title) between 1 and 200),
  summary       text check (summary is null or char_length(summary) <= 500),
  data          jsonb not null default '{}'::jsonb,   -- may contain supplier costs: agency-only via RLS
  favorite      boolean not null default false,
  use_count     integer not null default 0,
  last_used_at  timestamptz,
  created_by    uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists library_items_agency_idx on public.library_items(agency_id, kind, last_used_at desc nulls last);

drop trigger if exists library_items_touch on public.library_items;
create trigger library_items_touch before update on public.library_items for each row execute function public.touch_updated_at();

alter table public.library_items enable row level security;
drop policy if exists library_items_all on public.library_items;
create policy library_items_all on public.library_items for all to authenticated
  using (public.is_agency_member(agency_id)) with check (public.is_agency_member(agency_id));

-- ── Customer change requests ────────────────────────────────────────
alter table public.quote_events drop constraint if exists quote_events_type_check;
alter table public.quote_events add constraint quote_events_type_check
  check (type in ('created','updated','sent','viewed','accepted','rejected','expired','reminder_sent','change_requested'));

create or replace function public.request_quote_changes(p_token text, p_note text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  q quotes;
  v_recent integer;
  v_note text := left(trim(coalesce(p_note, '')), 2000);
begin
  if char_length(v_note) < 3 then
    raise exception 'NOTE_REQUIRED' using errcode = 'P0001';
  end if;

  select * into q from quotes where public_token = p_token for update;
  if not found or q.status = 'draft' then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if q.status in ('accepted','rejected') then
    raise exception 'ALREADY_RESPONDED' using errcode = 'P0001';
  end if;
  if q.status = 'expired' or (q.valid_until is not null and q.valid_until < current_date) then
    raise exception 'EXPIRED' using errcode = 'P0001';
  end if;

  -- Abuse guard: at most 5 requests per quotation per day
  select count(*) into v_recent from quote_events
   where quote_id = q.id and type = 'change_requested' and created_at > now() - interval '1 day';
  if v_recent >= 5 then
    raise exception 'TOO_MANY' using errcode = 'P0001';
  end if;

  insert into quote_events (quote_id, agency_id, type, meta)
  values (q.id, q.agency_id, 'change_requested', jsonb_build_object('note', v_note));

  return (
    select jsonb_build_object('quote_id', q.id, 'reference', q.reference, 'title', q.title,
      'agency_email', a.email, 'agency_name', a.name,
      'customer_name', (select full_name from customers where id = q.customer_id))
    from agencies a where a.id = q.agency_id
  );
end $$;
grant execute on function public.request_quote_changes(text, text) to anon, authenticated;

-- ── Public API: also return the trip profile (contains no cost data) ─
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
      'responded_at', q.responded_at, 'created_at', q.created_at,
      'trip_profile', q.trip_profile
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
