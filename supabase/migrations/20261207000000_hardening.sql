-- ════════════════════════════════════════════════════════════════════
-- Production hardening: tenant-integrity guards, atomic quotation saves
-- with conflict detection, and safer public uploads.
-- Additive and safe to re-run. No existing data is changed or removed.
-- ════════════════════════════════════════════════════════════════════

-- ── 1. A quotation may only reference a customer of the same agency ─
-- Without this, a crafted request could link another agency's customer
-- id (the FK check ignores RLS) and the public quote page — which runs
-- as SECURITY DEFINER — would reveal that customer's name.
create or replace function public.quotes_customer_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.customer_id is not null and not exists (
    select 1 from customers c where c.id = new.customer_id and c.agency_id = new.agency_id
  ) then
    raise exception 'CUSTOMER_NOT_IN_AGENCY' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists quotes_customer_guard on public.quotes;
create trigger quotes_customer_guard before insert or update of customer_id, agency_id on public.quotes
  for each row execute function public.quotes_customer_guard();

-- Support tickets: a linked quotation must belong to the ticket's agency.
create or replace function public.tickets_quote_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.related_quote_id is not null and not exists (
    select 1 from quotes q where q.id = new.related_quote_id and q.agency_id = new.agency_id
  ) then
    new.related_quote_id := null;
  end if;
  return new;
end $$;
drop trigger if exists tickets_quote_guard on public.support_tickets;
create trigger tickets_quote_guard before insert or update of related_quote_id on public.support_tickets
  for each row execute function public.tickets_quote_guard();

-- ── 2. Content revision for conflict detection ──────────────────────
-- Bumped only when the quotation's content is saved (not by views,
-- tags or pipeline moves), so two tabs/teammates editing the same
-- quotation can't silently overwrite each other.
alter table public.quotes add column if not exists revision integer not null default 0;

-- ── 3. Atomic save: quotation + services + itinerary in ONE transaction
-- SECURITY INVOKER: row-level security applies exactly as for direct
-- table access. If anything fails, nothing is changed.
create or replace function public.save_quote(
  p_id uuid,
  p_expected_revision integer,
  p_quote jsonb,
  p_items jsonb,
  p_days jsonb
) returns jsonb language plpgsql security invoker set search_path = public as $$
declare
  v_id       uuid := p_id;
  v_agency   uuid := (p_quote->>'agency_id')::uuid;
  v_revision integer;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_typeof(p_days) <> 'array'
     or jsonb_array_length(p_items) > 200 or jsonb_array_length(p_days) > 120 then
    raise exception 'INVALID_PAYLOAD' using errcode = 'P0001';
  end if;

  if v_id is null then
    insert into quotes (
      agency_id, customer_id, created_by, reference, title, destination, start_date, end_date,
      adults, children, currency, cover_image_url, intro, included, excluded,
      cancellation_policy, payment_terms, terms, notes_internal, notes_customer,
      show_item_prices, valid_until, discount_type, discount_value, tax_rate,
      total_cost, subtotal, discount_amount, tax_amount, total, profit, trip_profile, revision
    ) values (
      v_agency, (p_quote->>'customer_id')::uuid, auth.uid(), 'pending', p_quote->>'title',
      coalesce(p_quote->>'destination', ''), (p_quote->>'start_date')::date, (p_quote->>'end_date')::date,
      (p_quote->>'adults')::int, (p_quote->>'children')::int, p_quote->>'currency',
      p_quote->>'cover_image_url', p_quote->>'intro',
      array(select jsonb_array_elements_text(coalesce(p_quote->'included', '[]'::jsonb))),
      array(select jsonb_array_elements_text(coalesce(p_quote->'excluded', '[]'::jsonb))),
      p_quote->>'cancellation_policy', p_quote->>'payment_terms', p_quote->>'terms',
      p_quote->>'notes_internal', p_quote->>'notes_customer',
      coalesce((p_quote->>'show_item_prices')::boolean, false), (p_quote->>'valid_until')::date,
      coalesce(p_quote->>'discount_type', 'amount'), coalesce((p_quote->>'discount_value')::numeric, 0),
      coalesce((p_quote->>'tax_rate')::numeric, 0),
      coalesce((p_quote->>'total_cost')::numeric, 0), coalesce((p_quote->>'subtotal')::numeric, 0),
      coalesce((p_quote->>'discount_amount')::numeric, 0), coalesce((p_quote->>'tax_amount')::numeric, 0),
      coalesce((p_quote->>'total')::numeric, 0), coalesce((p_quote->>'profit')::numeric, 0),
      coalesce(p_quote->'trip_profile', '{}'::jsonb), 1
    ) returning id, revision into v_id, v_revision;
    insert into quote_events (quote_id, agency_id, type) values (v_id, v_agency, 'created');
  else
    select revision into v_revision from quotes where id = v_id for update;
    if not found then
      raise exception 'NOT_FOUND' using errcode = 'P0001';
    end if;
    if p_expected_revision is not null and v_revision <> p_expected_revision then
      raise exception 'CONFLICT' using errcode = 'P0001';
    end if;
    update quotes set
      customer_id = (p_quote->>'customer_id')::uuid,
      title = p_quote->>'title',
      destination = coalesce(p_quote->>'destination', ''),
      start_date = (p_quote->>'start_date')::date,
      end_date = (p_quote->>'end_date')::date,
      adults = (p_quote->>'adults')::int,
      children = (p_quote->>'children')::int,
      currency = p_quote->>'currency',
      cover_image_url = p_quote->>'cover_image_url',
      intro = p_quote->>'intro',
      included = array(select jsonb_array_elements_text(coalesce(p_quote->'included', '[]'::jsonb))),
      excluded = array(select jsonb_array_elements_text(coalesce(p_quote->'excluded', '[]'::jsonb))),
      cancellation_policy = p_quote->>'cancellation_policy',
      payment_terms = p_quote->>'payment_terms',
      terms = p_quote->>'terms',
      notes_internal = p_quote->>'notes_internal',
      notes_customer = p_quote->>'notes_customer',
      show_item_prices = coalesce((p_quote->>'show_item_prices')::boolean, false),
      valid_until = (p_quote->>'valid_until')::date,
      discount_type = coalesce(p_quote->>'discount_type', 'amount'),
      discount_value = coalesce((p_quote->>'discount_value')::numeric, 0),
      tax_rate = coalesce((p_quote->>'tax_rate')::numeric, 0),
      total_cost = coalesce((p_quote->>'total_cost')::numeric, 0),
      subtotal = coalesce((p_quote->>'subtotal')::numeric, 0),
      discount_amount = coalesce((p_quote->>'discount_amount')::numeric, 0),
      tax_amount = coalesce((p_quote->>'tax_amount')::numeric, 0),
      total = coalesce((p_quote->>'total')::numeric, 0),
      profit = coalesce((p_quote->>'profit')::numeric, 0),
      trip_profile = coalesce(p_quote->'trip_profile', '{}'::jsonb),
      revision = revision + 1
    where id = v_id
    returning revision into v_revision;
    delete from quote_items where quote_id = v_id;
    delete from itinerary_days where quote_id = v_id;
  end if;

  insert into quote_items (quote_id, agency_id, category, title, description, details, image_url, quantity, unit_cost, unit_price, sort_order)
  select v_id, v_agency, coalesce(e->>'category', 'other')::item_category, e->>'title', e->>'description',
         coalesce(e->'details', '{}'::jsonb), e->>'image_url',
         coalesce((e->>'quantity')::numeric, 1), coalesce((e->>'unit_cost')::numeric, 0),
         coalesce((e->>'unit_price')::numeric, 0), (ord - 1)::int
  from jsonb_array_elements(p_items) with ordinality as t(e, ord);

  insert into itinerary_days (quote_id, agency_id, sort_order, title, location, description, image_url, accommodation, transport, activities)
  select v_id, v_agency, (ord - 1)::int, coalesce(e->>'title', ''), e->>'location', e->>'description', e->>'image_url',
         e->>'accommodation', e->>'transport',
         array(select jsonb_array_elements_text(coalesce(e->'activities', '[]'::jsonb)))
  from jsonb_array_elements(p_days) with ordinality as t(e, ord);

  return jsonb_build_object('id', v_id, 'revision', v_revision);
end $$;

revoke execute on function public.save_quote(uuid, integer, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.save_quote(uuid, integer, jsonb, jsonb, jsonb) to authenticated;

-- ── 4. Public uploads: no SVG ───────────────────────────────────────
-- SVG files can carry scripts. Existing SVG files keep working; only new
-- uploads are limited to raster images.
update storage.buckets
   set allowed_mime_types = array['image/png','image/jpeg','image/webp','image/gif']
 where id = 'agency-assets';

-- ── 5. Faster lookups used by the dashboard and public pages ────────
create index if not exists quote_events_quote_idx on public.quote_events(quote_id, created_at desc);
create index if not exists notifications_agency_idx on public.notifications(agency_id, created_at desc);

-- ── 6. Two-factor authentication enforced by the database ───────────
-- Users who turned on an authenticator app must present an aal2 session
-- (password + code). Users without two-factor are unaffected.
-- RESTRICTIVE policies are AND-ed with the existing ones, so they can only
-- ever narrow access, never widen it.
create or replace function public.mfa_satisfied()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2'
      or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified');
$$;
revoke execute on function public.mfa_satisfied() from public, anon;
grant execute on function public.mfa_satisfied() to authenticated;

do $$
declare t text;
begin
  foreach t in array array['agencies','customers','quotes','quote_items','itinerary_days','quote_events',
                           'library_items','notes','follow_ups','agency_extensions','notifications',
                           'support_tickets','ticket_messages']
  loop
    execute format('drop policy if exists mfa_required on public.%I', t);
    execute format('create policy mfa_required on public.%I as restrictive for all to authenticated
                      using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()))', t);
  end loop;
end $$;

notify pgrst, 'reload schema';
