-- ════════════════════════════════════════════════════════════════════
-- TripQuote demo data — loaded by `npx supabase db reset` (local only).
--
--   Agency login:  demo@tripquote.app   /  Demo1234!   (Business plan)
--   Free login:    free@tripquote.app   /  Demo1234!   (Free plan)
--   Admin login:   admin@tripquote.app  /  Admin1234!  (platform admin)
-- ════════════════════════════════════════════════════════════════════

create or replace function pg_temp.demo_user(p_id uuid, p_email text, p_password text, p_meta jsonb, p_created timestamptz default now())
returns void language plpgsql as $$
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email,
    crypt(p_password, gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, p_meta, p_created, p_created, '', '', '', '');

  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), p_id, p_id::text,
    jsonb_build_object('sub', p_id::text, 'email', p_email, 'email_verified', true),
    'email', now(), p_created, p_created);
end $$;

-- ── Users (the signup trigger creates their agencies) ────────────────
select pg_temp.demo_user('11111111-1111-4111-8111-111111111111', 'demo@tripquote.app',  'Demo1234!',
  '{"full_name":"Maya Levin","agency_name":"Horizon Journeys"}', now() - interval '150 days');
select pg_temp.demo_user('22222222-2222-4222-8222-222222222222', 'free@tripquote.app',  'Demo1234!',
  '{"full_name":"Daniel Brooks","agency_name":"Brooks Travel Co.","currency":"GBP"}', now() - interval '20 days');
select pg_temp.demo_user('99999999-9999-4999-8999-999999999999', 'admin@tripquote.app', 'Admin1234!',
  '{"full_name":"Platform Admin","skip_agency":"true"}');
insert into public.platform_admins (user_id) values ('99999999-9999-4999-8999-999999999999');

-- Extra agencies so the admin dashboard has growth / MRR data
select pg_temp.demo_user('33333333-3333-4333-8333-333333333333', 'sofia@azuretrips.example',  'Demo1234!', '{"full_name":"Sofia Marino","agency_name":"Azure Trips","currency":"EUR"}',      now() - interval '120 days');
select pg_temp.demo_user('44444444-4444-4444-8444-444444444444', 'omar@desertpearl.example',  'Demo1234!', '{"full_name":"Omar Haddad","agency_name":"Desert Pearl Tours","currency":"AED"}', now() - interval '95 days');
select pg_temp.demo_user('55555555-5555-4555-8555-555555555555', 'nok@siamescapes.example',   'Demo1234!', '{"full_name":"Nok Srisai","agency_name":"Siam Escapes","currency":"THB"}',       now() - interval '60 days');
select pg_temp.demo_user('66666666-6666-4666-8666-666666666666', 'noa@galilwander.example',   'Demo1234!', '{"full_name":"Noa Peretz","agency_name":"Galil Wander","currency":"ILS"}',       now() - interval '35 days');
select pg_temp.demo_user('77777777-7777-4777-8777-777777777777', 'liam@northstar.example',    'Demo1234!', '{"full_name":"Liam Walsh","agency_name":"Northstar Holidays"}',                  now() - interval '8 days');

do $$
declare
  r record;
begin
  -- Align agency creation dates with their owners & set plans
  for r in select m.agency_id, u.created_at, u.email from agency_members m join auth.users u on u.id = m.user_id loop
    update agencies set created_at = r.created_at,
      plan = case
        when r.email in ('demo@tripquote.app','omar@desertpearl.example') then 'business'::plan_tier
        when r.email in ('sofia@azuretrips.example','nok@siamescapes.example','noa@galilwander.example') then 'professional'::plan_tier
        else 'free'::plan_tier end,
      subscription_status = case when r.email in ('free@tripquote.app','liam@northstar.example') then 'none' else 'active' end,
      billing_interval = case when r.email = 'omar@desertpearl.example' then 'year'
                              when r.email in ('free@tripquote.app','liam@northstar.example') then null else 'month' end,
      current_period_end = case when r.email in ('free@tripquote.app','liam@northstar.example') then null else now() + interval '21 days' end
    where id = r.agency_id;
  end loop;
end $$;

insert into support_tickets (agency_id, user_id, email, subject, message, status, created_at)
select m.agency_id, m.user_id, 'sofia@azuretrips.example', 'How do I add my own logo to quotes?',
       'Hi! I upgraded to Professional but I am not sure where to upload my agency logo. Thanks!', 'open', now() - interval '2 days'
from agency_members m where m.user_id = '33333333-3333-4333-8333-333333333333';
insert into support_tickets (agency_id, user_id, email, subject, message, status, admin_reply, created_at)
select m.agency_id, m.user_id, 'omar@desertpearl.example', 'Arabic quotations',
       'Can customers see the quotation in Arabic?', 'resolved',
       'Yes — go to Settings → Branding and set the quotation language to Arabic. The page switches to right-to-left automatically.', now() - interval '9 days'
from agency_members m where m.user_id = '44444444-4444-4444-8444-444444444444';

insert into coupons (code, percent_off, duration, max_redemptions, active)
values ('LAUNCH30', 30, 'repeating', 100, true), ('AGENTS2026', 20, 'once', null, true);

-- ════════════════════════════════════════════════════════════════════
-- Horizon Journeys (demo agency) — branding, customers, quotes
-- ════════════════════════════════════════════════════════════════════
do $$
declare
  ag uuid;
  uid uuid := '11111111-1111-4111-8111-111111111111';
  c_sarah uuid; c_james uuid; c_lena uuid; c_ahmed uuid; c_yuki uuid; c_carlos uuid;
  q uuid;
  img_beach    text := 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=1600&q=80';
  img_bali     text := 'https://images.unsplash.com/photo-1537996194471-e657df975ab4?w=1600&q=80';
  img_dubai    text := 'https://images.unsplash.com/photo-1512453979798-5ea266f8880c?w=1600&q=80';
  img_paris    text := 'https://images.unsplash.com/photo-1499856871958-5b9627545d1a?w=1600&q=80';
  img_thai     text := 'https://images.unsplash.com/photo-1528181304800-259b08848526?w=1600&q=80';
  img_alps     text := 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=1600&q=80';
  img_pool     text := 'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=1200&q=80';
  img_resort   text := 'https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?w=1200&q=80';
  img_plane    text := 'https://images.unsplash.com/photo-1436491865332-7a61a109cc05?w=1200&q=80';
  terms text := 'Prices are based on current availability and exchange rates and are only guaranteed once the booking is confirmed and the deposit is received. Passport must be valid for at least 6 months beyond the return date. Travel insurance is strongly recommended.';
  pay text := '30% deposit to confirm the booking. Balance due 45 days before departure. We accept bank transfer and all major credit cards.';
  cancel text := 'More than 60 days before departure: deposit retained. 59–30 days: 50% of total. Less than 30 days: 100% of total. Airline tickets are non-refundable once issued.';
begin
  select agency_id into ag from agency_members where user_id = uid;

  update agencies set
    brand_color = '#0e7490', accent_color = '#0b1b33',
    email = 'hello@horizonjourneys.example', phone = '+44 20 7946 0958', whatsapp = '+447700900123',
    website = 'https://horizonjourneys.example', address = '24 Marylebone High St, London W1U 4PH',
    social = '{"instagram":"https://instagram.com/horizonjourneys","facebook":"https://facebook.com/horizonjourneys"}',
    default_currency = 'USD', quote_template = 'editorial', default_markup = 18, default_tax_rate = 0,
    default_terms = terms, default_payment_terms = pay, default_cancellation_policy = cancel
  where id = ag;

  insert into customers (agency_id, full_name, email, phone, country, notes, created_at) values
    (ag, 'Sarah Mitchell', 'sarah.mitchell@example.com', '+1 415 555 0142', 'United States', 'Honeymoon. Prefers adults-only resorts.', now() - interval '40 days') returning id into c_sarah;
  insert into customers (agency_id, full_name, email, phone, country, notes, created_at) values
    (ag, 'James & Olivia Carter', 'james.carter@example.co.uk', '+44 7700 900456', 'United Kingdom', 'Family of 4, kids aged 7 and 10.', now() - interval '33 days') returning id into c_james;
  insert into customers (agency_id, full_name, email, phone, country, created_at) values
    (ag, 'Lena Schäfer', 'lena.schaefer@example.de', '+49 151 23456789', 'Germany', now() - interval '25 days') returning id into c_lena;
  insert into customers (agency_id, full_name, email, phone, country, created_at) values
    (ag, 'Ahmed Al Mansouri', 'ahmed.m@example.ae', '+971 50 123 4567', 'United Arab Emirates', now() - interval '18 days') returning id into c_ahmed;
  insert into customers (agency_id, full_name, email, phone, country, created_at) values
    (ag, 'Yuki Tanaka', 'yuki.tanaka@example.jp', '+81 90 1234 5678', 'Japan', now() - interval '9 days') returning id into c_yuki;
  insert into customers (agency_id, full_name, email, phone, country, created_at) values
    (ag, 'Carlos Rivera', 'carlos.rivera@example.mx', '+52 55 1234 5678', 'Mexico', now() - interval '3 days') returning id into c_carlos;

  -- ── Quote 1: Bali honeymoon (sent & viewed) ───────────────────────
  insert into quotes (agency_id, customer_id, created_by, title, destination, start_date, end_date, adults, children, currency,
    status, cover_image_url, intro, included, excluded, cancellation_policy, payment_terms, terms, notes_internal,
    valid_until, discount_type, discount_value, tax_rate, sent_at, first_viewed_at, last_viewed_at, view_count, created_at)
  values (ag, c_sarah, uid, 'Bali Honeymoon Escape', 'Ubud & Seminyak, Bali', current_date + 48, current_date + 58, 2, 0, 'USD',
    'viewed', img_bali,
    'Dear Sarah, thank you for choosing Horizon Journeys for your honeymoon. We have designed ten unforgettable days combining the jungle calm of Ubud with sunsets in Seminyak.',
    array['Return flights in economy with 23kg checked baggage','9 nights in boutique villas','Daily breakfast','Private airport transfers','Couples spa ritual','24/7 local support'],
    array['Visa on arrival (approx. USD 35 pp)','Lunches and dinners unless stated','Personal expenses and tips'],
    cancel, pay, terms, 'Supplier: Bali Bliss DMC. Ask about villa upgrade availability.',
    current_date + 6, 'amount', 150, 0, now() - interval '3 days', now() - interval '2 days', now() - interval '5 hours', 4, now() - interval '4 days')
  returning id into q;
  insert into quote_items (quote_id, agency_id, category, title, description, details, image_url, quantity, unit_cost, unit_price, sort_order) values
    (q, ag, 'flight', 'Singapore Airlines — London to Denpasar', 'Return economy via Singapore', '{"airline":"Singapore Airlines","flight_number":"SQ317 / SQ938","route":"LHR → SIN → DPS","departure":"Day 1, 11:25","arrival":"Day 2, 17:40","cabin":"Economy","baggage":"23kg checked + 7kg cabin"}', img_plane, 2, 890, 1040, 0),
    (q, ag, 'hotel', 'Komaneka at Bisma, Ubud', 'Pool villa overlooking the Campuhan river valley', '{"room_type":"One-Bedroom Pool Villa","meal_plan":"BB","nights":"5","check_in":"Day 2","check_out":"Day 7","stars":"5"}', img_resort, 5, 310, 380, 1),
    (q, ag, 'hotel', 'The Legian Seminyak', 'Beachfront suite with ocean views', '{"room_type":"Deluxe Ocean Suite","meal_plan":"BB","nights":"4","check_in":"Day 7","check_out":"Day 11","stars":"5"}', img_pool, 4, 420, 505, 2),
    (q, ag, 'transfer', 'Private airport & inter-hotel transfers', null, '{"pickup":"Ngurah Rai Airport","dropoff":"Ubud → Seminyak → Airport","vehicle":"Private air-conditioned car"}', null, 1, 95, 140, 3),
    (q, ag, 'activity', 'Sunrise trek at Mount Batur', 'Guided hike with breakfast at the summit', '{"date":"Day 4","duration":"8 hours"}', null, 2, 55, 85, 4),
    (q, ag, 'activity', 'Couples Balinese spa ritual', '2.5 hours at Bisma Spa', '{"date":"Day 5","duration":"2.5 hours"}', null, 1, 160, 220, 5),
    (q, ag, 'insurance', 'Comprehensive travel insurance', 'Medical, cancellation and baggage cover', '{"provider":"Allianz Travel","coverage":"Up to USD 1,000,000 medical"}', null, 2, 48, 69, 6);
  insert into itinerary_days (quote_id, agency_id, sort_order, title, location, description, image_url, accommodation, transport, activities) values
    (q, ag, 0, 'Departure from London', 'London Heathrow', 'Evening departure with Singapore Airlines.', null, null, 'Flight SQ317', '{}'),
    (q, ag, 1, 'Welcome to Bali', 'Ubud', 'Arrive in Denpasar where your private driver will be waiting. Transfer to Ubud and settle into your pool villa.', img_bali, 'Komaneka at Bisma', 'Private transfer (1h15)', array['Welcome drink','Evening at leisure']),
    (q, ag, 2, 'Rice terraces & temples', 'Tegallalang, Ubud', 'A gentle day exploring the famous Tegallalang rice terraces and the Tirta Empul water temple.', null, 'Komaneka at Bisma', 'Private driver', array['Tegallalang rice terraces','Tirta Empul temple','Lunch with valley views']),
    (q, ag, 3, 'Sunrise over Mount Batur', 'Kintamani', 'An early start for a guided trek to watch the sunrise from the summit of an active volcano.', null, 'Komaneka at Bisma', 'Private driver', array['Sunrise trek','Breakfast on the summit','Natural hot springs']),
    (q, ag, 4, 'Spa & leisure', 'Ubud', 'Unwind with a couples spa ritual. Afternoon free to explore Ubud market.', null, 'Komaneka at Bisma', null, array['Couples spa ritual','Ubud art market']),
    (q, ag, 5, 'To the coast', 'Seminyak', 'Transfer to Seminyak. Sunset cocktails on the beach.', img_beach, 'The Legian Seminyak', 'Private transfer (1h30)', array['Sunset cocktails']);

  insert into quote_events (quote_id, agency_id, type, created_at) values
    (q, ag, 'created', now() - interval '4 days'), (q, ag, 'sent', now() - interval '3 days'), (q, ag, 'viewed', now() - interval '2 days');

  -- ── Quote 2: Dubai family (accepted) ──────────────────────────────
  insert into quotes (agency_id, customer_id, created_by, title, destination, start_date, end_date, adults, children, currency,
    status, cover_image_url, intro, included, excluded, cancellation_policy, payment_terms, terms, valid_until,
    discount_type, discount_value, tax_rate, sent_at, first_viewed_at, last_viewed_at, view_count, responded_at, response_note, created_at)
  values (ag, c_james, uid, 'Dubai Family Adventure', 'Dubai, UAE', current_date + 30, current_date + 37, 2, 2, 'GBP',
    'accepted', img_dubai, 'A week of sunshine, desert adventures and theme parks for the whole Carter family.',
    array['Return flights with Emirates','7 nights half board','Desert safari with BBQ dinner','Aquaventure waterpark tickets','Private transfers'],
    array['Tourism Dirham fee (paid at hotel)','Travel insurance'],
    cancel, pay, terms, current_date + 2, 'percent', 5, 0,
    now() - interval '12 days', now() - interval '11 days', now() - interval '9 days', 6, now() - interval '9 days',
    'Looks perfect, the kids are so excited! Please go ahead.', now() - interval '13 days')
  returning id into q;
  insert into quote_items (quote_id, agency_id, category, title, details, quantity, unit_cost, unit_price, sort_order) values
    (q, ag, 'flight', 'Emirates — Manchester to Dubai', '{"airline":"Emirates","flight_number":"EK18 / EK17","route":"MAN ⇄ DXB","cabin":"Economy","baggage":"30kg checked per person"}', 4, 420, 495, 0),
    (q, ag, 'hotel', 'Atlantis The Palm', '{"room_type":"Ocean Queen Family Room","meal_plan":"HB","nights":"7","stars":"5"}', 7, 380, 455, 1),
    (q, ag, 'activity', 'Premium desert safari', '{"duration":"6 hours","date":"Day 3"}', 4, 45, 65, 2),
    (q, ag, 'transfer', 'Private airport transfers', '{"vehicle":"Family minivan","pickup":"DXB Airport","dropoff":"Atlantis The Palm"}', 1, 80, 120, 3);
  insert into itinerary_days (quote_id, agency_id, sort_order, title, location, description, accommodation, activities) values
    (q, ag, 0, 'Arrival in Dubai', 'Palm Jumeirah', 'Private transfer to Atlantis The Palm.', 'Atlantis The Palm', array['Check-in','Dinner at the resort']),
    (q, ag, 1, 'Aquaventure day', 'Palm Jumeirah', 'Unlimited access to the world''s largest waterpark.', 'Atlantis The Palm', array['Aquaventure waterpark','Lost Chambers aquarium']),
    (q, ag, 2, 'Desert safari', 'Dubai desert', 'Dune bashing, camel rides and BBQ dinner under the stars.', 'Atlantis The Palm', array['Dune bashing','Camel ride','BBQ dinner']);
  insert into quote_events (quote_id, agency_id, type, meta, created_at) values
    (q, ag, 'sent', '{}', now() - interval '12 days'), (q, ag, 'viewed', '{}', now() - interval '11 days'),
    (q, ag, 'accepted', '{"note":"Looks perfect, the kids are so excited!"}', now() - interval '9 days');

  -- ── Quote 3: Paris (rejected) ─────────────────────────────────────
  insert into quotes (agency_id, customer_id, created_by, title, destination, start_date, end_date, adults, children, currency,
    status, cover_image_url, included, valid_until, tax_rate, sent_at, first_viewed_at, view_count, responded_at, response_note, created_at)
  values (ag, c_lena, uid, 'Romantic Weekend in Paris', 'Paris, France', current_date + 20, current_date + 23, 2, 0, 'EUR',
    'rejected', img_paris, array['Eurostar standard premier','3 nights boutique hotel','Seine dinner cruise'],
    current_date - 2, 0, now() - interval '20 days', now() - interval '19 days', 2, now() - interval '17 days',
    'We decided to postpone until spring.', now() - interval '21 days')
  returning id into q;
  insert into quote_items (quote_id, agency_id, category, title, details, quantity, unit_cost, unit_price, sort_order) values
    (q, ag, 'hotel', 'Hôtel des Grands Boulevards', '{"room_type":"Superior Double","meal_plan":"BB","nights":"3"}', 3, 260, 310, 0),
    (q, ag, 'activity', 'Seine dinner cruise', '{"duration":"2.5 hours"}', 2, 95, 130, 1);
  insert into quote_events (quote_id, agency_id, type, created_at) values (q, ag, 'rejected', now() - interval '17 days');

  -- ── Quote 4: Thailand (sent, expiring soon) ───────────────────────
  insert into quotes (agency_id, customer_id, created_by, title, destination, start_date, end_date, adults, children, currency,
    status, cover_image_url, intro, included, excluded, cancellation_policy, payment_terms, terms, valid_until, tax_rate, sent_at, created_at)
  values (ag, c_ahmed, uid, 'Thailand Island Hopping', 'Bangkok, Phuket & Krabi', current_date + 60, current_date + 72, 2, 1, 'THB',
    'sent', img_thai, 'Twelve nights from the temples of Bangkok to the limestone cliffs of Krabi.',
    array['Domestic flights','12 nights 4–5 star hotels','Speedboat island tour','All transfers'], array['International flights'],
    cancel, pay, terms, current_date + 2, 7, now() - interval '1 day', now() - interval '2 days')
  returning id into q;
  insert into quote_items (quote_id, agency_id, category, title, details, quantity, unit_cost, unit_price, sort_order) values
    (q, ag, 'flight', 'Thai Airways — Bangkok to Phuket', '{"airline":"Thai Airways","route":"BKK → HKT","baggage":"20kg"}', 3, 2400, 2900, 0),
    (q, ag, 'hotel', 'Mandarin Oriental Bangkok', '{"room_type":"Deluxe River View","meal_plan":"BB","nights":"3"}', 3, 14500, 17200, 1),
    (q, ag, 'hotel', 'Rayavadee Krabi', '{"room_type":"Deluxe Pavilion","meal_plan":"HB","nights":"5"}', 5, 21000, 24800, 2),
    (q, ag, 'activity', 'Phi Phi & Bamboo Island speedboat tour', '{"duration":"Full day"}', 3, 2200, 2900, 3);
  insert into quote_events (quote_id, agency_id, type, created_at) values (q, ag, 'sent', now() - interval '1 day');

  -- ── Quote 5: Swiss Alps (draft) ───────────────────────────────────
  insert into quotes (agency_id, customer_id, created_by, title, destination, start_date, end_date, adults, children, currency,
    status, cover_image_url, included, valid_until, tax_rate, created_at)
  values (ag, c_yuki, uid, 'Swiss Alps Rail Journey', 'Zermatt & Interlaken, Switzerland', current_date + 90, current_date + 97, 2, 0, 'EUR',
    'draft', img_alps, array['Swiss Travel Pass (1st class)','Glacier Express panoramic seats','7 nights in mountain hotels'],
    current_date + 14, 0, now() - interval '6 hours')
  returning id into q;
  insert into quote_items (quote_id, agency_id, category, title, details, quantity, unit_cost, unit_price, sort_order) values
    (q, ag, 'service', 'Swiss Travel Pass — 8 days, 1st class', '{}', 2, 720, 810, 0),
    (q, ag, 'hotel', 'Riffelalp Resort 2222m, Zermatt', '{"room_type":"Matterhorn View Double","meal_plan":"HB","nights":"4"}', 4, 540, 640, 1);

  -- ── Quote 6: Maldives (accepted, last month) ──────────────────────
  insert into quotes (agency_id, customer_id, created_by, title, destination, start_date, end_date, adults, children, currency,
    status, cover_image_url, included, valid_until, tax_rate, sent_at, first_viewed_at, view_count, responded_at, created_at)
  values (ag, c_carlos, uid, 'Maldives Overwater Retreat', 'South Malé Atoll, Maldives', current_date + 15, current_date + 22, 2, 0, 'USD',
    'accepted', img_beach, array['Seaplane transfers','7 nights overwater villa','All inclusive'],
    current_date + 1, 0, now() - interval '35 days', now() - interval '34 days', 3, now() - interval '32 days', now() - interval '36 days')
  returning id into q;
  insert into quote_items (quote_id, agency_id, category, title, details, quantity, unit_cost, unit_price, sort_order) values
    (q, ag, 'hotel', 'Anantara Kihavah', '{"room_type":"Over Water Pool Villa","meal_plan":"AI","nights":"7"}', 7, 1350, 1590, 0),
    (q, ag, 'transfer', 'Return seaplane transfer', '{"pickup":"Velana Airport","dropoff":"Resort"}', 2, 650, 760, 1);
  insert into quote_events (quote_id, agency_id, type, created_at) values (q, ag, 'accepted', now() - interval '32 days');
end $$;

-- Recompute cached totals for all seeded quotes (same formula as lib/pricing.ts)
with sums as (
  select q.id,
         coalesce(sum(i.quantity * i.unit_cost), 0)  as cost,
         coalesce(sum(i.quantity * i.unit_price), 0) as sell
  from quotes q left join quote_items i on i.quote_id = q.id group by q.id
), calc as (
  select s.id, s.cost, s.sell,
         least(s.sell, case when q.discount_type = 'percent' then s.sell * least(q.discount_value, 100) / 100 else q.discount_value end) as disc,
         q.tax_rate
  from sums s join quotes q on q.id = s.id
)
update quotes q set
  total_cost      = round(c.cost, 2),
  subtotal        = round(c.sell, 2),
  discount_amount = round(c.disc, 2),
  tax_amount      = round((c.sell - c.disc) * c.tax_rate / 100, 2),
  total           = round((c.sell - c.disc) * (1 + c.tax_rate / 100), 2),
  profit          = round(c.sell - c.disc - c.cost, 2)
from calc c where c.id = q.id;

-- ── Demo library (generated by supabase/demo-library.mjs) ─────────────
insert into public.library_items (agency_id, kind, title, summary, data, favorite, use_count, last_used_at)
select m.agency_id, v.kind, v.title, v.summary, v.data, v.favorite, v.use_count, v.last_used_at
from (values
  ('hotel', 'Anantara Riverside Bangkok Resort', 'Deluxe River View · Breakfast', '{"category":"hotel","description":"Riverside resort with a free shuttle boat to the city centre.","details":{"room_type":"Deluxe River View King","meal_plan":"BB","stars":"5"},"image_url":"https://images.unsplash.com/photo-1566073771259-6a8506099945?w=1200&q=80","unit_cost":145,"unit_price":185,"per_person":false}'::jsonb, true, 9, now() - interval '1 days'),
  ('hotel', 'Four Seasons Resort Bali at Jimbaran Bay', 'Private pool villa · Breakfast', '{"category":"hotel","description":"Hillside villas with private plunge pools overlooking Jimbaran Bay.","details":{"room_type":"Jimbaran Bay Villa","meal_plan":"BB","stars":"5"},"image_url":"https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=1600&q=80","unit_cost":620,"unit_price":760,"per_person":false}'::jsonb, true, 6, now() - interval '2 days'),
  ('hotel', 'Atlantis The Palm, Dubai', 'Ocean King · Half board', '{"category":"hotel","description":"Iconic resort with unlimited Aquaventure Waterpark access.","details":{"room_type":"Ocean King Room","meal_plan":"HB","stars":"5"},"image_url":"https://images.unsplash.com/photo-1512453979798-5ea266f8880c?w=1600&q=80","unit_cost":380,"unit_price":455,"per_person":false}'::jsonb, false, 4, now() - interval '3 days'),
  ('hotel', 'Hôtel Le Marais Boutique, Paris', 'Superior Double · Room only', '{"category":"hotel","description":"Charming boutique hotel a short walk from Place des Vosges.","details":{"room_type":"Superior Double","meal_plan":"RO","stars":"4"},"image_url":"https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?w=1200&q=80","unit_cost":210,"unit_price":255,"per_person":false}'::jsonb, false, 2, now() - interval '4 days'),
  ('hotel', 'Ubud Hanging Gardens', 'Pool villa · Breakfast', '{"category":"hotel","description":"Jungle villas with the famous infinity pool above the Ayung river.","details":{"room_type":"Riverfront Pool Villa","meal_plan":"BB","stars":"5"},"image_url":"https://images.unsplash.com/photo-1537996194471-e657df975ab4?w=1600&q=80","unit_cost":410,"unit_price":495,"per_person":false}'::jsonb, false, 3, now() - interval '5 days'),
  ('hotel', 'Victoria-Jungfrau Grand Hotel, Interlaken', 'Deluxe Jungfrau view · Breakfast', '{"category":"hotel","description":"Belle Époque grand hotel facing the Jungfrau.","details":{"room_type":"Deluxe Room Jungfrau View","meal_plan":"BB","stars":"5"},"image_url":"https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=1600&q=80","unit_cost":340,"unit_price":410,"per_person":false}'::jsonb, false, 1, now() - interval '6 days'),
  ('destination', 'Bangkok, Thailand', 'Temples, rooftop bars, street food', '{"destination":"Bangkok, Thailand","cover_image_url":"https://images.unsplash.com/photo-1528181304800-259b08848526?w=1600&q=80","intro":"Bangkok is a city of glittering temples, floating markets and some of the best street food in the world. We have planned your stay so you can enjoy the highlights at a relaxed pace."}'::jsonb, true, 7, now() - interval '7 days'),
  ('destination', 'Bali, Indonesia', 'Rice terraces, beaches, wellness', '{"destination":"Ubud & Seminyak, Bali","cover_image_url":"https://images.unsplash.com/photo-1537996194471-e657df975ab4?w=1600&q=80","intro":"From the green rice terraces of Ubud to the sunsets of Seminyak, Bali combines culture, nature and wellbeing like nowhere else."}'::jsonb, false, 5, now() - interval '8 days'),
  ('destination', 'Dubai, UAE', 'Desert, skyline, beaches', '{"destination":"Dubai, United Arab Emirates","cover_image_url":"https://images.unsplash.com/photo-1512453979798-5ea266f8880c?w=1600&q=80","intro":"Dubai pairs futuristic skylines with golden desert dunes and warm beaches — perfect for a sunny escape any time of year."}'::jsonb, false, 3, now() - interval '9 days'),
  ('destination', 'Paris, France', 'Art, cafés, romance', '{"destination":"Paris, France","cover_image_url":"https://images.unsplash.com/photo-1499856871958-5b9627545d1a?w=1600&q=80","intro":"Stroll along the Seine, linger in cafés and discover world-class museums — Paris is always a good idea."}'::jsonb, false, 2, now() - interval '10 days'),
  ('destination', 'Swiss Alps', 'Scenic trains, lakes, peaks', '{"destination":"Interlaken & Zermatt, Switzerland","cover_image_url":"https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=1600&q=80","intro":"Panoramic train rides, crystal-clear lakes and snow-capped peaks make the Swiss Alps unforgettable in every season."}'::jsonb, false, 0, null),
  ('destination', 'Maldives', 'Overwater villas, reefs', '{"destination":"Maldives","cover_image_url":"https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=1600&q=80","intro":"Turquoise lagoons, white sand and overwater villas — the Maldives is the ultimate place to slow down."}'::jsonb, true, 0, null),
  ('transfer', 'Private airport transfer — Bangkok (BKK)', 'Sedan · up to 3 guests', '{"category":"transfer","description":"Meet & greet at arrivals with a name sign.","details":{"pickup":"Suvarnabhumi Airport (BKK)","dropoff":"Hotel","vehicle":"Private sedan"},"image_url":null,"unit_cost":28,"unit_price":40,"per_person":false}'::jsonb, true, 8, now() - interval '13 days'),
  ('transfer', 'Private airport transfer — Bali (DPS)', 'Minivan · up to 6 guests', '{"category":"transfer","description":"","details":{"pickup":"Ngurah Rai Airport (DPS)","dropoff":"Hotel in Ubud or Seminyak","vehicle":"Private minivan"},"image_url":null,"unit_cost":25,"unit_price":38,"per_person":false}'::jsonb, false, 5, now() - interval '14 days'),
  ('transfer', 'Shared shuttle — Dubai Airport (DXB)', 'Per person', '{"category":"transfer","description":"","details":{"pickup":"Dubai International (DXB)","dropoff":"Hotel","vehicle":"Shared shuttle"},"image_url":null,"unit_cost":12,"unit_price":18,"per_person":true}'::jsonb, false, 2, now() - interval '15 days'),
  ('transfer', 'Seaplane transfer — Malé to resort', 'Return, per person', '{"category":"transfer","description":"Scenic 45-minute seaplane flight over the atolls (daylight only).","details":{"pickup":"Velana Airport (MLE)","dropoff":"Resort","vehicle":"Seaplane"},"image_url":null,"unit_cost":620,"unit_price":720,"per_person":true}'::jsonb, false, 0, null),
  ('activity', 'Grand Palace & Wat Pho guided tour', 'Half day · per person', '{"category":"activity","description":"Visit Bangkok''s most famous temples with a licensed English-speaking guide.","details":{"duration":"4 hours"},"image_url":null,"unit_cost":35,"unit_price":55,"per_person":true}'::jsonb, true, 6, now() - interval '17 days'),
  ('activity', 'Floating market & Maeklong railway market', 'Half day · per person', '{"category":"activity","description":"","details":{"duration":"5 hours"},"image_url":null,"unit_cost":40,"unit_price":60,"per_person":true}'::jsonb, false, 3, now() - interval '18 days'),
  ('activity', 'Thai cooking class with market visit', 'Per person', '{"category":"activity","description":"","details":{"duration":"3.5 hours"},"image_url":null,"unit_cost":32,"unit_price":48,"per_person":true}'::jsonb, false, 2, now() - interval '19 days'),
  ('activity', 'Mount Batur sunrise trek', 'Per person · breakfast included', '{"category":"activity","description":"Early start with a local guide and breakfast on the summit.","details":{"duration":"8 hours"},"image_url":null,"unit_cost":45,"unit_price":70,"per_person":true}'::jsonb, false, 4, now() - interval '20 days'),
  ('activity', 'Premium desert safari with BBQ dinner', 'Per person', '{"category":"activity","description":"","details":{"duration":"6 hours"},"image_url":null,"unit_cost":65,"unit_price":95,"per_person":true}'::jsonb, false, 3, now() - interval '21 days'),
  ('activity', 'Seine dinner cruise', 'Per person', '{"category":"activity","description":"","details":{"duration":"2.5 hours"},"image_url":null,"unit_cost":95,"unit_price":130,"per_person":true}'::jsonb, false, 0, null),
  ('flight', 'London → Bangkok return (Thai Airways)', 'LHR ⇄ BKK · Economy', '{"category":"flight","description":"","details":{"airline":"Thai Airways","route":"LHR → BKK → LHR","cabin":"Economy","baggage":"30kg checked"},"image_url":null,"unit_cost":690,"unit_price":760,"per_person":true}'::jsonb, false, 3, now() - interval '23 days'),
  ('flight', 'New York → Dubai return (Emirates)', 'JFK ⇄ DXB · Economy', '{"category":"flight","description":"","details":{"airline":"Emirates","route":"JFK → DXB → JFK","cabin":"Economy","baggage":"2 × 23kg"},"image_url":null,"unit_cost":980,"unit_price":1080,"per_person":true}'::jsonb, false, 2, now() - interval '24 days'),
  ('flight', 'Bangkok → Phuket (domestic)', 'BKK → HKT · one way', '{"category":"flight","description":"","details":{"airline":"Thai Smile","route":"BKK → HKT","cabin":"Economy","baggage":"20kg checked"},"image_url":null,"unit_cost":55,"unit_price":75,"per_person":true}'::jsonb, false, 0, null),
  ('supplier', 'Asia Gateway DMC', 'Thailand & Vietnam ground handler', '{"contact":"Somchai P.","email":"reservations@asiagateway.example","phone":"+66 2 555 0142","notes":"Net rates valid until 31 Oct. 14-day free cancellation on most hotels."}'::jsonb, false, 0, null),
  ('supplier', 'Bali Island Experiences', 'Transfers, guides & villas', '{"contact":"Made W.","email":"ops@baliexperiences.example","phone":"+62 361 555 018","notes":"WhatsApp is fastest. Pays commission monthly."}'::jsonb, false, 0, null),
  ('supplier', 'Arabian Desert Tours', 'Dubai & Abu Dhabi', '{"contact":"Omar K.","email":"b2b@arabiandesert.example","phone":"+971 4 555 0190","notes":""}'::jsonb, false, 0, null),
  ('description', 'Honeymoon welcome', 'Warm, romantic opening', '{"text":"Congratulations on your wedding! We have designed this trip so you can relax, celebrate and create memories together — every detail has been chosen with the two of you in mind."}'::jsonb, false, 4, now() - interval '29 days'),
  ('description', 'Family holiday welcome', 'Reassuring, practical', '{"text":"We know travelling with children takes planning, so we have kept transfers short, chosen family-friendly hotels and left time for rest between adventures."}'::jsonb, false, 2, now() - interval '30 days'),
  ('description', 'Corporate travel note', 'Short, professional', '{"text":"Please find your travel arrangements below. All bookings are flexible where possible; contact us any time if your schedule changes."}'::jsonb, false, 0, null),
  ('policy', 'Standard cancellation policy', 'Tiered by days before departure', '{"text":"Cancellations more than 45 days before departure: deposit retained.\n44–15 days before departure: 50% of the total price.\n14 days or less: 100% of the total price.\nWe strongly recommend comprehensive travel insurance."}'::jsonb, true, 10, now() - interval '32 days'),
  ('policy', 'Flexible (refundable rates)', 'Free cancellation up to 14 days', '{"text":"Free cancellation up to 14 days before arrival. Within 14 days, the first night is non-refundable. Flights are subject to airline fare rules."}'::jsonb, false, 0, null),
  ('terms', 'Standard booking terms', 'Deposit, balance, pricing', '{"text":"Prices are subject to availability at the time of booking and are not guaranteed until a deposit is received. A 30% deposit secures the booking; the balance is due 45 days before departure. Passports must be valid for at least 6 months after return."}'::jsonb, true, 10, now() - interval '34 days'),
  ('terms', 'Group booking terms', '10+ travelers', '{"text":"Group rates apply to 10 or more paying travelers. Final names are required 30 days before departure. Reductions in group size may change the per-person price."}'::jsonb, false, 0, null),
  ('package', 'Bangkok Honeymoon — 7 nights', 'Bangkok · 7 nights · Honeymoon', '{"destination":"Bangkok, Thailand","intro":"Congratulations! Here is a romantic week in Bangkok with riverside luxury, temples and dinner cruises.","included":["7 nights accommodation (5★ hotel)","Breakfast included","Private airport transfers (round trip)","Grand Palace guided tour"],"excluded":["International flights","Travel insurance","Personal expenses"],"trip_profile":{"nights":7,"traveler_type":"couple","package_type":"honeymoon","hotel_class":"5","meal_plan":"BB","transfer":"round_trip","transfer_type":"private"},"items":[{"category":"hotel","description":"","details":{"room_type":"Deluxe River View King","meal_plan":"BB","nights":"7","stars":"5"},"image_url":null,"unit_cost":145,"unit_price":185,"per_person":false,"title":"Anantara Riverside Bangkok Resort","quantity":7},{"category":"transfer","description":"","details":{"pickup":"Airport","dropoff":"Hotel","vehicle":"Private sedan"},"image_url":null,"unit_cost":56,"unit_price":80,"per_person":false,"title":"Private airport transfers (round trip)","quantity":1},{"category":"activity","description":"","details":{"duration":"4 hours"},"image_url":null,"unit_cost":35,"unit_price":55,"per_person":true,"title":"Grand Palace & Wat Pho guided tour","quantity":2}],"days":[{"title":"Arrival in Bangkok","location":"Bangkok","description":"Private transfer to your riverside resort. Evening at leisure.","accommodation":"Anantara Riverside Bangkok Resort","transport":"Private airport transfer","activities":[]},{"title":"Temples of Bangkok","location":"Bangkok","description":"Guided morning visit to the Grand Palace and Wat Pho.","accommodation":"Anantara Riverside Bangkok Resort","transport":"","activities":["Grand Palace","Wat Pho"]},{"title":"Day at leisure","location":"Bangkok","description":"Spa, shopping or a long lunch by the river.","accommodation":"Anantara Riverside Bangkok Resort","transport":"","activities":[]}]}'::jsonb, true, 3, now() - interval '36 days'),
  ('package', 'Bali Family Escape — 10 nights', 'Bali · 10 nights · Family', '{"destination":"Ubud & Seminyak, Bali","intro":"A relaxed family holiday split between the jungle of Ubud and the beaches of Seminyak.","included":["10 nights accommodation","Breakfast included","Private airport transfers (round trip)"],"excluded":["International flights","Travel insurance"],"trip_profile":{"nights":10,"traveler_type":"family","package_type":"family","hotel_class":"resort","meal_plan":"BB","transfer":"round_trip","transfer_type":"private"},"items":[{"category":"hotel","description":"","details":{"room_type":"Family Pool Villa","meal_plan":"BB","nights":"5"},"image_url":null,"unit_cost":410,"unit_price":495,"per_person":false,"title":"Ubud Hanging Gardens","quantity":5},{"category":"transfer","description":"","details":{"pickup":"Airport","dropoff":"Hotel","vehicle":"Private minivan"},"image_url":null,"unit_cost":50,"unit_price":76,"per_person":false,"title":"Private airport transfers (round trip)","quantity":1}],"days":[]}'::jsonb, false, 1, now() - interval '37 days')
) as v(kind, title, summary, data, favorite, use_count, last_used_at)
cross join (select agency_id from public.agency_members where user_id = '11111111-1111-4111-8111-111111111111') m;
