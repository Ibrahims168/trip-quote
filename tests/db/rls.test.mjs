// Database security tests: applies the real migration + seed to an in-memory
// Postgres (PGlite) with a stub of Supabase auth/storage, then verifies RLS,
// plan limits and that customer-facing data never contains supplier costs.
// Run: npm run test:db
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const root = process.argv[2] ?? fileURLToPath(new URL("../..", import.meta.url));
const db = new PGlite({ extensions: { pgcrypto } });

// Minimal Supabase environment stub
await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
create schema auth; grant usage on schema auth to anon, authenticated;
create table auth.users (instance_id uuid, id uuid primary key, aud text, role text, email text, encrypted_password text,
  email_confirmed_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb, created_at timestamptz, updated_at timestamptz,
  confirmation_token text, email_change text, email_change_token_new text, recovery_token text);
create table auth.identities (id uuid primary key, user_id uuid, provider_id text, identity_data jsonb, provider text,
  last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb) $$;
create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid, factor_type text default 'totp', status text);
create schema storage; grant usage on schema storage to anon, authenticated;
create table storage.buckets (id text primary key, name text, public bool, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name, '/') $$;
`);

for (const file of fs.readdirSync(`${root}/supabase/migrations`).filter((f) => f.endsWith(".sql")).sort()) {
  await db.exec(fs.readFileSync(`${root}/supabase/migrations/${file}`, "utf8"));
  console.log(`✓ migration applied: ${file}`);
}
await db.exec(fs.readFileSync(`${root}/supabase/seed.sql`, "utf8"));
console.log("✓ seed applied");

const DEMO = "11111111-1111-4111-8111-111111111111";
const FREE = "22222222-2222-4222-8222-222222222222";
let failures = 0;
const check = (name, ok, extra = "") => { console.log(`${ok ? "✓" : "✗"} ${name}${extra ? " — " + extra : ""}`); if (!ok) failures++; };

async function as(role, sub, fn) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub ?? ""}', false); set role ${role};`);
  try { return await fn(); } finally { await db.exec("reset role;"); }
}
const rows = async (sql, params) => (await db.query(sql, params)).rows;

// Seed sanity
const totals = await rows("select reference, title, total, profit, status from public.quotes order by created_at");
console.table(totals);
check("6 demo quotes seeded", totals.length === 6);
check("7 agencies seeded (admin has none)", (await rows("select count(*)::int c from public.agencies"))[0].c === 7);

// Tenant isolation
await as("authenticated", DEMO, async () => {
  check("demo user sees own 6 quotes", (await rows("select count(*)::int c from public.quotes"))[0].c === 6);
  check("demo user sees 1 agency", (await rows("select count(*)::int c from public.agencies"))[0].c === 1);
  let denied = false;
  try { await db.query("update public.agencies set plan = 'business'"); } catch (e) { denied = /permission denied/.test(e.message); }
  check("agency cannot change its own plan column", denied);
  const upd = await db.query("update public.agencies set name = 'Horizon Journeys Ltd' returning name");
  check("agency can update branding columns", upd.rows.length === 1);
});
const other = (await db.query("select agency_id from public.agency_members where user_id = $1", [DEMO])).rows[0].agency_id;
await as("authenticated", FREE, async () => {
  check("free user sees 0 of other agency's quotes", (await rows("select count(*)::int c from public.quotes"))[0].c === 0);
  check("free user sees 0 other customers", (await rows("select count(*)::int c from public.customers"))[0].c === 0);
  const ag = (await rows("select id from public.agencies"))[0].id;
  // Cannot insert into another agency
  let blocked = false;
  try { await db.query("insert into public.quotes (agency_id, title, reference) values ($1, 'x', 'p')", [other]); } catch (e) { blocked = /row-level security/.test(e.message); }
  check("cannot insert quote into another agency", blocked);
  // Plan limit
  let limitHit = null;
  for (let i = 1; i <= 4; i++) {
    try { await db.query("insert into public.quotes (agency_id, title, reference) values ($1, $2, 'p')", [ag, `Q${i}`]); }
    catch (e) { limitHit = i; check("free plan blocked at quote #4", i === 4 && /PLAN_LIMIT_REACHED/.test(e.message), e.message.slice(0, 60)); }
  }
  if (limitHit === null) check("free plan blocked at quote #4", false);
  const refs = await rows("select reference from public.quotes order by reference");
  check("references auto-numbered", refs.map((r) => r.reference).join(",") === "Q-1001,Q-1002,Q-1003", refs.map((r) => r.reference).join(","));
});

// Anonymous access
const tokens = await rows("select public_token, status from public.quotes");
const sentTok = tokens.find((t) => t.status === "viewed").public_token;
const draftTok = tokens.find((t) => t.status === "draft").public_token;
const sentTok2 = tokens.find((t) => t.status === "sent").public_token;
await as("anon", null, async () => {
  check("anon cannot read quotes table", (await rows("select count(*)::int c from public.quotes"))[0].c === 0);
  check("anon cannot read quote_items (costs)", (await rows("select count(*)::int c from public.quote_items"))[0].c === 0);
  const pub = (await rows("select public.get_public_quote($1) j", [sentTok]))[0].j;
  const json = JSON.stringify(pub);
  check("public quote returned", Boolean(pub?.quote?.title), pub?.quote?.title);
  check("public quote has NO cost/profit fields", !/unit_cost|total_cost|profit|notes_internal/.test(json));
  check("public quote has items & days", pub.items.length > 0 && pub.days.length > 0, `${pub.items.length} items, ${pub.days.length} days`);
  check("draft quote hidden from anon", (await rows("select public.get_public_quote($1) j", [draftTok]))[0].j === null);
  check("bad token returns null", (await rows("select public.get_public_quote('nope') j"))[0].j === null);
  const v = (await rows("select public.track_quote_view($1) j", [sentTok2]))[0].j;
  check("view tracked (first view)", v.first_view === true);
  const r = (await rows("select public.respond_to_quote($1, 'accepted', 'Yes please!') j", [sentTok2]))[0].j;
  check("customer can accept", r.reference?.startsWith("Q-"), r.reference);
  let again = "";
  try { await db.query("select public.respond_to_quote($1, 'rejected', null)", [sentTok2]); } catch (e) { again = e.message; }
  check("second response rejected", /ALREADY_RESPONDED/.test(again));
  let noExec = false;
  try { await db.query("select public.expire_overdue_quotes()"); } catch (e) { noExec = /permission denied/.test(e.message); }
  check("anon cannot run expiry job", noExec);
});
await as("authenticated", DEMO, async () => {
  const pub = (await rows("select public.get_public_quote($1) j", [draftTok]))[0].j;
  check("agent can preview own draft", pub?.is_preview === true);
  const st = (await rows("select status, view_count from public.quotes where public_token = $1", [sentTok2]))[0];
  check("status now accepted, 1 view", st.status === "accepted" && st.view_count === 1);
});
check("expiry job runs", typeof (await rows("select public.expire_overdue_quotes() n"))[0].n === "number");

// ── Phase 1: library isolation, trip profile, change requests ─────────
await as("authenticated", DEMO, async () => {
  const ag = (await rows("select id from public.agencies"))[0].id;
  await db.query("insert into public.library_items (agency_id, kind, title, data) values ($1, 'hotel', 'Riverside Resort', $2)", [ag, { unit_cost: 120, unit_price: 150 }]);
  check("agency can add to its library", (await rows("select count(*)::int c from public.library_items where title = 'Riverside Resort'"))[0].c === 1);
  check("demo library seeded", (await rows("select count(distinct kind)::int c from public.library_items"))[0].c === 10);
  let badKind = false;
  try { await db.query("insert into public.library_items (agency_id, kind, title) values ($1, 'spaceship', 'x')", [ag]); } catch (e) { badKind = /check constraint/.test(e.message); }
  check("invalid library kind rejected", badKind);
  await db.query("update public.quotes set trip_profile = $2 where public_token = $1", [sentTok, { package_type: "honeymoon", nights: 7 }]);
});
await as("authenticated", FREE, async () => {
  check("other agency cannot read library", (await rows("select count(*)::int c from public.library_items"))[0].c === 0);
  const ag = (await rows("select id from public.agencies"))[0].id;
  let blocked = false;
  try { await db.query("insert into public.library_items (agency_id, kind, title) values ($1, 'hotel', 'x')", [other]); } catch (e) { blocked = /row-level security/.test(e.message); }
  check("cannot insert library item into another agency", blocked);
  const upd = await db.query("update public.library_items set title = 'hacked' returning id");
  check("cannot modify another agency library", upd.rows.length === 0);
  void ag;
});
await as("anon", null, async () => {
  check("anon cannot read library", (await rows("select count(*)::int c from public.library_items"))[0].c === 0);
  const pub = (await rows("select public.get_public_quote($1) j", [sentTok]))[0].j;
  check("public quote exposes trip profile", pub?.quote?.trip_profile?.package_type === "honeymoon");
  check("public quote still has NO cost fields", !/unit_cost|total_cost|profit|notes_internal/.test(JSON.stringify(pub)));
  const r = (await rows("select public.request_quote_changes($1, 'Could we do 5 nights instead?') j", [sentTok]))[0].j;
  check("customer can request changes", r?.reference?.startsWith("Q-"));
  let short = "";
  try { await db.query("select public.request_quote_changes($1, 'x')", [sentTok]); } catch (e) { short = e.message; }
  check("empty change request rejected", /NOTE_REQUIRED/.test(short));
  for (let i = 0; i < 4; i++) await db.query("select public.request_quote_changes($1, 'More changes please')", [sentTok]);
  let spam = "";
  try { await db.query("select public.request_quote_changes($1, 'One more')", [sentTok]); } catch (e) { spam = e.message; }
  check("change requests capped at 5/day", /TOO_MANY/.test(spam));
  let draft = "";
  try { await db.query("select public.request_quote_changes($1, 'hello there')", [draftTok]); } catch (e) { draft = e.message; }
  check("cannot request changes on a draft", /NOT_FOUND/.test(draft));
});
// ── Agency preferences: custom quotation prefix ───────────────────────
await as("authenticated", DEMO, async () => {
  const ag = (await rows("select id from public.agencies"))[0].id;
  await db.query("update public.agencies set quote_prefix = 'HJ', default_valid_days = 30, min_margin = 8, default_show_item_prices = true");
  const r = (await rows("insert into public.quotes (agency_id, title, reference) values ($1, 'Prefix test', 'p') returning reference", [ag]))[0];
  check("quotation numbers use the agency prefix", /^HJ-[0-9]+$/.test(r.reference), r.reference);
  let bad = false;
  try { await db.query("update public.agencies set quote_prefix = 'bad prefix!'"); } catch { bad = true; }
  check("invalid prefix rejected", bad);
});
// ── CRM: notes, follow-ups, negotiation flag, assignee guard ─────────
const demoCustomer = (await rows("select c.id from public.customers c join public.agency_members m on m.agency_id = c.agency_id where m.user_id = $1 limit 1", [DEMO]))[0].id;
const demoQuote = (await rows("select q.id from public.quotes q join public.agency_members m on m.agency_id = q.agency_id where m.user_id = $1 and q.status = 'draft' limit 1", [DEMO]))[0].id;
await as("authenticated", DEMO, async () => {
  const ag = (await rows("select id from public.agencies"))[0].id;
  await db.query("insert into public.notes (agency_id, customer_id, body) values ($1, $2, 'Prefers aisle seats')", [ag, demoCustomer]);
  await db.query("insert into public.follow_ups (agency_id, quote_id, due_date, note) values ($1, $2, current_date + 2, 'Call about dates')", [ag, demoQuote]);
  check("agency can add notes and follow-ups", (await rows("select (select count(*) from public.notes)::int + (select count(*) from public.follow_ups)::int c"))[0].c === 2);
  await db.query("update public.quotes set in_negotiation = true where id = $1", [demoQuote]);
  check("negotiation flag ignored on drafts", (await rows("select in_negotiation from public.quotes where id = $1", [demoQuote]))[0].in_negotiation === false);
  let bad = "";
  try { await db.query("update public.quotes set assigned_to = $2 where id = $1", [demoQuote, FREE]); } catch (e) { bad = e.message; }
  check("cannot assign a quotation to someone outside the agency", /ASSIGNEE_NOT_MEMBER/.test(bad));
  await db.query("update public.quotes set assigned_to = $2, tags = '{VIP}', archived_at = now() where id = $1", [demoQuote, DEMO]);
  check("can assign to self, tag and archive", (await rows("select tags from public.quotes where id = $1", [demoQuote]))[0].tags[0] === "VIP");
  await db.query("update public.customers set status = 'vip', tags = '{Luxury travel}', preferences = $2 where id = $1", [demoCustomer, { budget_max: 5000 }]);
  let badStatus = false;
  try { await db.query("update public.customers set status = 'superstar' where id = $1", [demoCustomer]); } catch { badStatus = true; }
  check("invalid customer status rejected", badStatus);
});
await as("authenticated", FREE, async () => {
  check("other agency cannot read notes or follow-ups", (await rows("select (select count(*) from public.notes)::int + (select count(*) from public.follow_ups)::int c"))[0].c === 0);
  const ag = (await rows("select id from public.agencies"))[0].id;
  let blocked = false;
  try { await db.query("insert into public.notes (agency_id, customer_id, body) values ($1, $2, 'x')", [ag, demoCustomer]); } catch (e) { blocked = /row-level security/.test(e.message); }
  check("cannot attach a note to another agency's customer", blocked);
});
await as("anon", null, async () => {
  check("anon cannot read notes or follow-ups", (await rows("select (select count(*) from public.notes)::int + (select count(*) from public.follow_ups)::int c"))[0].c === 0);
});
// ── Support: conversations, internal notes, help center, notifications ─
const seededTickets = (await rows("select count(*)::int c, count(reference)::int r from public.support_tickets"))[0];
check("existing tickets kept and given references", seededTickets.c > 0 && seededTickets.c === seededTickets.r, JSON.stringify(seededTickets));
check("every ticket has its opening message", (await rows("select count(*)::int c from public.support_tickets t where not exists (select 1 from public.ticket_messages m where m.ticket_id = t.id)"))[0].c === 0);
const demoTicket = await as("authenticated", DEMO, async () => (await rows("insert into public.support_tickets (agency_id, user_id, email, subject, message) values ($1, $2, 'demo@tripquote.app', 'PDF looks wrong', 'The PDF has no images') returning id", [(await rows("select id from public.agencies"))[0].id, DEMO]))[0].id);
check("new ticket starts its conversation automatically", (await rows("select count(*)::int c from public.ticket_messages where ticket_id = $1 and author_type = 'customer'", [demoTicket]))[0].c === 1);
if (demoTicket) {
  await db.query("insert into public.ticket_messages (ticket_id, author_type, body, internal) values ($1, 'staff', 'Internal: customer is on a legacy plan', true)", [demoTicket]);
  await db.query("insert into public.ticket_messages (ticket_id, author_type, body) values ($1, 'staff', 'We are on it')", [demoTicket]);
  await db.query("update public.support_tickets set status = 'awaiting_reply' where id = $1", [demoTicket]);
  await as("authenticated", DEMO, async () => {
    const msgs = await rows("select body, internal from public.ticket_messages where ticket_id = $1", [demoTicket]);
    check("customer never sees internal staff notes", msgs.length > 0 && !msgs.some((m) => m.internal || /Internal:/.test(m.body)));
    check("customer sees staff replies", msgs.some((m) => m.body === "We are on it"));
    await db.query("insert into public.ticket_messages (ticket_id, author_type, author_id, body) values ($1, 'customer', $2, 'Thanks, here is more detail')", [demoTicket, DEMO]);
    let spoof = false;
    try { await db.query("insert into public.ticket_messages (ticket_id, author_type, author_id, body) values ($1, 'staff', $2, 'fake staff')", [demoTicket, DEMO]); } catch { spoof = true; }
    check("customer cannot post as staff", spoof);
    await db.query("select public.customer_ticket_action($1, 'close')", [demoTicket]);
    let early = "";
    try { await db.query("select public.customer_ticket_action($1, 'rate', 0::smallint)", [demoTicket]); } catch (e) { early = e.message; }
    check("invalid satisfaction rejected", /INVALID/.test(early));
    await db.query("select public.customer_ticket_action($1, 'rate', 5::smallint, 'Great')", [demoTicket]);
  });
  const t = (await rows("select status, satisfaction, staff_unread from public.support_tickets where id = $1", [demoTicket]))[0];
  check("customer reply reopened, then closed and rated", t.status === "closed" && t.satisfaction === 5 && t.staff_unread === true, JSON.stringify(t));
  await as("authenticated", FREE, async () => {
    check("other agency cannot read the ticket conversation", (await rows("select count(*)::int c from public.ticket_messages where ticket_id = $1", [demoTicket]))[0].c === 0);
    let blocked = false;
    try { await db.query("select public.customer_ticket_action($1, 'close')", [demoTicket]); } catch { blocked = true; }
    check("other agency cannot close someone else's ticket", blocked);
  });
}
await db.query("insert into public.help_articles (slug, title, category, body, published) values ('draft-article', 'Draft article', 'billing', 'x', false)");
await as("anon", null, async () => {
  const pub = (await rows("select count(*)::int c from public.help_articles"))[0].c;
  check("published help articles are readable", pub >= 10, String(pub));
  check("unpublished articles are hidden", (await rows("select count(*)::int c from public.help_articles where slug = 'draft-article'"))[0].c === 0);
});
const demoAgency = (await rows("select agency_id from public.agency_members where user_id = $1", [DEMO]))[0].agency_id;
await db.query("insert into public.notifications (agency_id, kind, title, dedupe_key) values ($1, 'billing', 'Payment received', 'evt_1')", [demoAgency]);
let dupNote = false;
try { await db.query("insert into public.notifications (agency_id, kind, title, dedupe_key) values ($1, 'billing', 'Payment received', 'evt_1')", [demoAgency]); } catch { dupNote = true; }
check("duplicate notifications prevented", dupNote);
await as("authenticated", DEMO, async () => {
  await db.query("update public.notifications set read_at = now()");
  let titleLocked = false;
  try { await db.query("update public.notifications set title = 'hacked'"); } catch { titleLocked = true; }
  check("agency can mark notifications read but not edit them", titleLocked);
});
await as("authenticated", FREE, async () => {
  check("other agency cannot read notifications", (await rows("select count(*)::int c from public.notifications"))[0].c === 0);
  check("agencies cannot read subscription history", (await rows("select count(*)::int c from public.subscription_events"))[0].c === 0);
});
const st2 = (await rows("select status from public.quotes where public_token = $1", [sentTok]))[0];
check("change request does not change status", st2.status === "viewed", st2.status);
check("change events recorded", (await rows("select count(*)::int c from public.quote_events where type = 'change_requested'"))[0].c === 5);

// ── Extensions ──────────────────────────────────────────────────────
const AGENT = "5e5e5e5e-0000-4000-8000-00000000a6e7";
await db.query("insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at) values ('00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated', 'agent@example.com', '{}', now(), now())", [AGENT]);
await db.query("insert into public.agency_members (agency_id, user_id, role) values ($1, $2, 'agent') on conflict do nothing", [demoAgency, AGENT]);
await as("authenticated", DEMO, async () => {
  await db.query("insert into public.agency_extensions (agency_id, extension_id, enabled, settings) values ($1, 'whatsapp', false, '{\"template\":\"Hi {first_name}\"}')", [demoAgency]);
  const up = await db.query("update public.agency_extensions set enabled = true where extension_id = 'whatsapp' returning enabled");
  check("owner can enable and update an extension", up.rows[0]?.enabled === true);
  let badId = false;
  try { await db.query("insert into public.agency_extensions (agency_id, extension_id) values ($1, 'Bad ID!')", [demoAgency]); } catch { badId = true; }
  check("invalid extension ids rejected", badId);
  let badSettings = false;
  try { await db.query("insert into public.agency_extensions (agency_id, extension_id, settings) values ($1, 'x-array', '[]')", [demoAgency]); } catch { badSettings = true; }
  check("non-object settings rejected", badSettings);
});
await as("authenticated", AGENT, async () => {
  check("agent can read the workspace's extensions", (await rows("select count(*)::int c from public.agency_extensions where agency_id = $1", [demoAgency]))[0].c === 1);
  const upd = await db.query("update public.agency_extensions set enabled = false where agency_id = $1 returning 1", [demoAgency]);
  check("agent cannot change extensions", upd.rows.length === 0);
  let ins = false;
  try { await db.query("insert into public.agency_extensions (agency_id, extension_id) values ($1, 'trip-maps')", [demoAgency]); } catch (e) { ins = /row-level security/.test(e.message); }
  check("agent cannot install extensions", ins);
});
await as("authenticated", FREE, async () => {
  check("other agency cannot see extensions", (await rows("select count(*)::int c from public.agency_extensions"))[0].c === 0);
  let cross = false;
  try { await db.query("insert into public.agency_extensions (agency_id, extension_id) values ($1, 'trip-maps')", [demoAgency]); } catch (e) { cross = /row-level security/.test(e.message); }
  check("cannot install extensions into another agency", cross);
});
await as("anon", null, async () => {
  let denied = false;
  try { await db.query("select * from public.agency_extensions"); } catch (e) { denied = /permission denied/.test(e.message); }
  check("anonymous visitors cannot read extensions", denied);
});

// ── Hardening: tenant integrity + atomic saves ──────────────────────
const demoCust2 = (await rows("select id from public.customers where agency_id = $1 limit 1", [demoAgency]))[0].id;
await as("authenticated", FREE, async () => {
  const freeAgency = (await rows("select id from public.agencies"))[0].id;
  const fq = (await rows("select id from public.quotes limit 1"))[0].id;
  let blocked = false;
  try { await db.query("update public.quotes set customer_id = $1 where id = $2", [demoCust2, fq]); } catch (e) { blocked = /CUSTOMER_NOT_IN_AGENCY/.test(e.message); }
  check("cannot link another agency's customer to a quotation", blocked);
  let rpcBlocked = false;
  try {
    await db.query("select public.save_quote(null, null, $1, '[]', '[]')", [JSON.stringify({ agency_id: freeAgency, customer_id: demoCust2, title: "x", adults: 2, children: 0, currency: "USD" })]);
  } catch (e) { rpcBlocked = /CUSTOMER_NOT_IN_AGENCY|PLAN_LIMIT/.test(e.message); }
  check("save_quote also refuses foreign customers", rpcBlocked);
  let crossSave = false;
  const demoQ = await db.query("select public.save_quote($1, null, $2, '[]', '[]') r", [demoQuote, JSON.stringify({ agency_id: demoAgency, title: "hijack", adults: 1, children: 0, currency: "USD" })]).catch((e) => ({ err: e.message }));
  crossSave = Boolean(demoQ.err && /NOT_FOUND|row-level/.test(demoQ.err));
  check("save_quote cannot overwrite another agency's quotation", crossSave, demoQ.err?.slice(0, 50));
});
await as("authenticated", DEMO, async () => {
  const quote = { agency_id: demoAgency, customer_id: demoCust2, title: "Atomic save test", destination: "Lisbon", adults: 2, children: 0, currency: "EUR", included: ["Breakfast"], total: 1200, total_cost: 900, profit: 300, trip_profile: {} };
  const items = [{ category: "hotel", title: "Hotel A", quantity: 2, unit_cost: 300, unit_price: 400, details: { stars: "4" } }, { category: "flight", title: "Flight", quantity: 1, unit_cost: 300, unit_price: 400 }];
  const days = [{ title: "Arrival", activities: ["Check-in"] }];
  const created = (await rows("select public.save_quote(null, null, $1, $2, $3) r", [JSON.stringify(quote), JSON.stringify(items), JSON.stringify(days)]))[0].r;
  const qid = created.id;
  const got = (await rows("select title, revision, reference, (select count(*)::int from public.quote_items where quote_id = q.id) i, (select count(*)::int from public.itinerary_days where quote_id = q.id) d from public.quotes q where id = $1", [qid]))[0];
  check("atomic save creates quotation, services and days", got.title === "Atomic save test" && got.i === 2 && got.d === 1 && got.revision === 1 && /^[A-Z]/.test(got.reference), JSON.stringify(got));
  const order = (await rows("select title from public.quote_items where quote_id = $1 order by sort_order", [qid])).map((r) => r.title).join(",");
  check("service order preserved", order === "Hotel A,Flight", order);
  let conflict = false;
  await rows("select public.save_quote($1, 1, $2, $3, '[]') r", [qid, JSON.stringify({ ...quote, title: "Edit 1" }), JSON.stringify(items)]);
  try { await db.query("select public.save_quote($1, 1, $2, '[]', '[]')", [qid, JSON.stringify({ ...quote, title: "Stale tab" })]); } catch (e) { conflict = /CONFLICT/.test(e.message); }
  const afterConflict = (await rows("select title, revision, (select count(*)::int from public.quote_items where quote_id = q.id) i from public.quotes q where id = $1", [qid]))[0];
  check("stale edit rejected instead of silently overwriting", conflict && afterConflict.title === "Edit 1" && afterConflict.i === 2, JSON.stringify(afterConflict));
  let failed = false;
  try { await db.query("select public.save_quote($1, 2, $2, $3, '[]')", [qid, JSON.stringify({ ...quote, title: "Bad save" }), JSON.stringify([{ category: "hotel", title: "", quantity: 1 }])]); } catch { failed = true; }
  const afterFail = (await rows("select title, (select count(*)::int from public.quote_items where quote_id = q.id) i from public.quotes q where id = $1", [qid]))[0];
  check("failed save rolls back — services are never lost", failed && afterFail.title === "Edit 1" && afterFail.i === 2, JSON.stringify(afterFail));
  await db.query("update public.quotes set tags = '{x}' where id = $1", [qid]);
  check("tagging does not bump the content revision", (await rows("select revision from public.quotes where id = $1", [qid]))[0].revision === 2);
});
await as("anon", null, async () => {
  let denied = false;
  try { await db.query("select public.save_quote(null, null, '{}', '[]', '[]')"); } catch (e) { denied = /permission denied/.test(e.message); }
  check("anonymous visitors cannot call save_quote", denied);
});
check("SVG uploads disabled for public assets", !(await rows("select allowed_mime_types from storage.buckets where id = 'agency-assets'"))[0].allowed_mime_types.includes("image/svg+xml"));

// ── Two-factor enforcement ──────────────────────────────────────────
await db.query("insert into auth.mfa_factors (user_id, status) values ($1, 'verified')", [DEMO]);
await as("authenticated", DEMO, async () => {
  await db.exec(`select set_config('request.jwt.claims', '{"aal":"aal1"}', false)`);
  check("2FA user with password-only session sees no quotations", (await rows("select count(*)::int c from public.quotes"))[0].c === 0);
  check("2FA user with password-only session sees no customers", (await rows("select count(*)::int c from public.customers"))[0].c === 0);
  let blocked = false;
  try { await db.query("insert into public.notes (agency_id, customer_id, body) values ($1, $2, 'x')", [demoAgency, demoCust2]); } catch (e) { blocked = /row-level security/.test(e.message); }
  check("2FA user with password-only session cannot write", blocked);
  await db.exec(`select set_config('request.jwt.claims', '{"aal":"aal2"}', false)`);
  check("2FA user after the code step sees their data", (await rows("select count(*)::int c from public.quotes"))[0].c >= 6);
  await db.exec(`select set_config('request.jwt.claims', '', false)`);
});
await as("authenticated", FREE, async () => {
  check("users without 2FA are unaffected", (await rows("select count(*)::int c from public.agencies"))[0].c === 1);
});
await db.query("delete from auth.mfa_factors where user_id = $1", [DEMO]);
await as("authenticated", DEMO, async () => {
  check("turning 2FA off restores normal access", (await rows("select count(*)::int c from public.quotes"))[0].c >= 6);
});

// ── TripQuote AI tables ────────────────────────────────────────────
{
  const aiAgency = (await rows("select agency_id from public.agency_members where user_id = $1", [DEMO]))[0].agency_id;
  // The server (service role) writes settings and usage.
  await db.query("insert into public.ai_settings (agency_id, provider, model, api_key_ciphertext, api_key_hint) values ($1, 'anthropic', 'claude-opus-5-5', 'v1.x.y.z', '…abcd')", [aiAgency]);
  await db.query("insert into public.ai_usage (agency_id, user_id, feature, provider, model, input_tokens, output_tokens, cost_usd, status) values ($1, $2, 'review', 'anthropic', 'claude-opus-5-5', 100, 50, 0.0014, 'ok')", [aiAgency, DEMO]);
  let badFeature = false;
  try { await db.query("insert into public.ai_usage (agency_id, feature, provider, model, status) values ($1, 'DROP TABLE', 'x', 'y', 'ok')", [aiAgency]); } catch { badFeature = true; }
  check("ai_usage rejects malformed feature names", badFeature);

  await as("authenticated", DEMO, async () => {
    let denied = false;
    try { await db.query("select api_key_ciphertext from public.ai_settings"); } catch (e) { denied = /permission denied/.test(e.message); }
    check("members can never read the encrypted AI key", denied);
    let noWrite = false;
    try { await db.query("insert into public.ai_settings (agency_id) values ($1)", [aiAgency]); } catch (e) { noWrite = /permission denied/.test(e.message); }
    check("members cannot write AI settings directly", noWrite);
    check("members see their workspace's AI usage", (await rows("select count(*)::int c from public.ai_usage"))[0].c === 1);
    let forge = false;
    try { await db.query("insert into public.ai_usage (agency_id, feature, provider, model, status) values ($1, 'review', 'x', 'y', 'ok')", [aiAgency]); } catch (e) { forge = /permission denied/.test(e.message); }
    check("members cannot forge usage records", forge);
    const conv = (await db.query("insert into public.ai_conversations (agency_id, user_id, title) values ($1, $2, 'Bali ideas') returning id", [aiAgency, DEMO])).rows[0].id;
    await db.query("insert into public.ai_messages (conversation_id, agency_id, user_id, role, content) values ($1, $2, $3, 'user', 'hello')", [conv, aiAgency, DEMO]);
    check("user can keep their own Copilot history", (await rows("select count(*)::int c from public.ai_messages"))[0].c === 1);
    let spoof = false;
    try { await db.query("insert into public.ai_conversations (agency_id, user_id, title) values ($1, $2, 'x')", [aiAgency, FREE]); } catch (e) { spoof = /row-level security/.test(e.message); }
    check("cannot create a conversation on behalf of someone else", spoof);
  });
  const victimConv = (await rows("select id from public.ai_conversations limit 1"))[0].id;
  await as("authenticated", FREE, async () => {
    check("other agency sees no AI usage", (await rows("select count(*)::int c from public.ai_usage"))[0].c === 0);
    check("other users can't see someone's Copilot conversations", (await rows("select count(*)::int c from public.ai_conversations"))[0].c === 0);
    const freeAgency = (await rows("select id from public.agencies"))[0].id;
    let inject = false;
    try { await db.query("insert into public.ai_messages (conversation_id, agency_id, user_id, role, content) values ($1, $2, $3, 'assistant', 'injected')", [victimConv, freeAgency, FREE]); } catch (e) { inject = /row-level security/.test(e.message); }
    check("cannot add messages to another user's conversation", inject);
  });
  await as("anon", null, async () => {
    let denied = false;
    try { await db.query("select * from public.ai_usage"); } catch (e) { denied = /permission denied/.test(e.message); }
    check("anonymous visitors can't read AI usage", denied);
  });
}

// ── Integrations Hub & automations ──────────────────────────────────
{
  const freeAgency = (await rows("select a.id from public.agencies a join public.agency_members m on m.agency_id = a.id where m.user_id = $1", [FREE]))[0].id;
  // Server-side (service role) writes, as the app does after checking roles.
  const conn = (await rows("insert into public.integration_connections (agency_id, integration_id, account_label, config) values ($1, 'telegram', '@demo_bot', '{\"link_code\":\"ABCD-EFGH\"}') returning id", [demoAgency]))[0].id;
  await db.query("insert into public.integration_secrets (connection_id, agency_id, ciphertext) values ($1, $2, 'v1.x.y.z')", [conn, demoAgency]);
  await db.query("insert into public.integration_activity (agency_id, integration_id, connection_id, kind, message) values ($1, 'telegram', $2, 'connect', 'Connected Telegram')", [demoAgency, conn]);

  await as("authenticated", DEMO, async () => {
    check("members see their workspace's connections", (await rows("select count(*)::int c from public.integration_connections"))[0].c === 1);
    let secretRead = false;
    try { await db.query("select * from public.integration_secrets"); } catch (e) { secretRead = /permission denied/.test(e.message); }
    check("even owners can't read encrypted credentials from the browser", secretRead);
    let connWrite = false;
    try { await db.query("update public.integration_connections set status = 'connected' where id = $1", [conn]); } catch (e) { connWrite = /permission denied/.test(e.message); }
    check("connections can't be modified directly from the browser", connWrite);
    let forgeLog = false;
    try { await db.query("insert into public.integration_activity (agency_id, kind, message) values ($1, 'connect', 'fake')", [demoAgency]); } catch (e) { forgeLog = /permission denied/.test(e.message); }
    check("activity log can't be forged", forgeLog);
    check("members can read their activity log", (await rows("select count(*)::int c from public.integration_activity"))[0].c >= 1);

    // Automations: owner can create
    const auto = (await rows("insert into public.automations (agency_id, name, trigger, actions, enabled) values ($1, 'Accepted → notify', 'quotation.accepted', '[{\"id\":\"s-1\",\"type\":\"notify_team\",\"config\":{\"title\":\"x\"}}]', true) returning id", [demoAgency]))[0];
    check("owner can create an automation", Boolean(auto?.id));
    let badTrigger = false;
    try { await db.query("insert into public.automations (agency_id, name, trigger) values ($1, 'x', 'quote.deleted')", [demoAgency]); } catch { badTrigger = true; }
    check("unknown triggers rejected", badTrigger);
    let tooMany = false;
    try { await db.query("insert into public.automations (agency_id, name, trigger, actions) values ($1, 'x', 'customer.added', $2)", [demoAgency, JSON.stringify(Array.from({ length: 11 }, (_, i) => ({ id: `s-${i}`, type: "notify_team", config: {} })))]); } catch { tooMany = true; }
    check("more than 10 actions rejected", tooMany);
    let evRead = false;
    try { await db.query("select * from public.automation_events"); } catch (e) { evRead = /permission denied/.test(e.message); }
    check("event outbox is server-only", evRead);
  });

  await as("authenticated", AGENT, async () => {
    let agentAuto = false;
    try { await db.query("insert into public.automations (agency_id, name, trigger) values ($1, 'x', 'customer.added')", [demoAgency]); } catch (e) { agentAuto = /row-level security/.test(e.message); }
    check("agents can't create automations", agentAuto);
    check("agents can see automations", (await rows("select count(*)::int c from public.automations"))[0].c >= 1);
    check("agents can't see API keys", (await rows("select count(*)::int c from public.api_keys"))[0].c === 0);
  });

  await as("authenticated", FREE, async () => {
    check("other agency sees no connections", (await rows("select count(*)::int c from public.integration_connections"))[0].c === 0);
    check("other agency sees no automations", (await rows("select count(*)::int c from public.automations"))[0].c === 0);
    check("other agency sees no activity", (await rows("select count(*)::int c from public.integration_activity"))[0].c === 0);
    let crossAuto = false;
    try { await db.query("insert into public.automations (agency_id, name, trigger) values ($1, 'x', 'customer.added')", [demoAgency]); } catch (e) { crossAuto = /row-level security/.test(e.message); }
    check("cannot create automations in another workspace", crossAuto);
  });

  await as("anon", null, async () => {
    for (const t of ["integration_connections", "integration_secrets", "automations", "automation_runs", "api_keys", "quote_payments"]) {
      let denied = false;
      try { await db.query(`select * from public.${t}`); } catch (e) { denied = /permission denied/.test(e.message); }
      check(`anonymous visitors can't read ${t}`, denied);
    }
  });

  // Outbox: events are queued only when an enabled automation listens.
  const sentQuote = (await rows("select id from public.quotes where agency_id = $1 and status in ('sent','viewed') limit 1", [demoAgency]))[0];
  await db.query("update public.quotes set status = 'accepted', responded_at = now() where id = $1", [sentQuote.id]);
  check("accepting a quote queues an automation event", (await rows("select count(*)::int c from public.automation_events where type = 'quotation.accepted' and subject_id = $1", [sentQuote.id]))[0].c === 1);
  await db.query("insert into public.customers (agency_id, full_name) values ($1, 'No listener')", [demoAgency]);
  check("no event without an enabled automation for that trigger", (await rows("select count(*)::int c from public.automation_events where type = 'customer.added'"))[0].c === 0);

  // Claiming is exclusive and counts attempts
  const claimed = await rows("select * from public.claim_automation_events(10)");
  check("server can claim queued events", claimed.length === 1 && claimed[0].status === "processing" && claimed[0].attempts === 1);
  check("claimed events aren't handed out twice", (await rows("select * from public.claim_automation_events(10)")).length === 0);

  // Bookings & payments
  await as("authenticated", DEMO, async () => {
    await db.query("insert into public.automations (agency_id, name, trigger, actions, enabled) values ($1, 'Paid', 'payment.received', '[]', true), ($1, 'Overdue', 'payment.overdue', '[]', true), ($1, 'Departure', 'departure.upcoming', '[]', true), ($1, 'Booked', 'booking.confirmed', '[]', true)", [demoAgency]);
    await db.query("update public.automations set trigger_config = '{\"days_before\": 30}' where name = 'Departure'");
    const pay = (await rows("insert into public.quote_payments (agency_id, quote_id, label, amount, currency, due_date) values ($1, $2, 'Deposit', 500, 'USD', current_date - 3) returning id, status", [demoAgency, sentQuote.id]))[0];
    check("members can schedule payments", pay?.status === "pending");
    const paid = (await rows("update public.quote_payments set status = 'paid' where id = $1 returning paid_at", [pay.id]))[0];
    check("marking paid stamps paid_at", Boolean(paid?.paid_at));
    await db.query("insert into public.quote_payments (agency_id, quote_id, label, amount, currency, due_date) values ($1, $2, 'Balance', 900, 'USD', current_date - 1)", [demoAgency, sentQuote.id]);
    await db.query("update public.quotes set booking_status = 'confirmed', booked_at = now(), start_date = current_date + 10, end_date = current_date + 20 where id = $1", [sentQuote.id]);
    let badQuote = false;
    const freeQuote = (await rows("select id from public.quotes where agency_id <> $1 limit 1", [demoAgency]))[0];
    if (freeQuote) {
      try { await db.query("insert into public.quote_payments (agency_id, quote_id, label, amount, currency) values ($1, $2, 'x', 1, 'USD')", [demoAgency, freeQuote.id]); } catch (e) { badQuote = /QUOTE_NOT_IN_AGENCY|row-level/.test(e.message); }
      check("payments can't point at another workspace's quotation", badQuote);
    }
  });
  check("payment received queues an event", (await rows("select count(*)::int c from public.automation_events where type = 'payment.received'"))[0].c === 1);
  check("booking confirmed queues an event", (await rows("select count(*)::int c from public.automation_events where type = 'booking.confirmed'"))[0].c === 1);
  const scanned = (await rows("select public.scan_time_based_automation_events() as n"))[0].n;
  check("daily scan queues each overdue payment once", (await rows("select count(*)::int c from public.automation_events where type = 'payment.overdue'"))[0].c === 1);
  check("daily scan queues the booked trip's departure", (await rows("select count(*)::int c from public.automation_events where type = 'departure.upcoming' and subject_id = $1", [sentQuote.id]))[0].c === 1, `queued ${scanned} in total`);
  check("departures outside the window or unbooked drafts aren't queued", (await rows("select count(*)::int c from public.automation_events e join public.quotes q on q.id = e.subject_id where e.type = 'departure.upcoming' and (q.start_date > current_date + 30 or (q.status <> 'accepted' and q.booking_status <> 'confirmed'))"))[0].c === 0);
  check("daily scan is idempotent", (await rows("select public.scan_time_based_automation_events() as n"))[0].n === 0);

  await as("authenticated", FREE, async () => {
    check("other agency sees no payments", (await rows("select count(*)::int c from public.quote_payments"))[0].c === 0);
  });

  // Messaging consent guard
  const cust = (await rows("select id from public.customers where agency_id = $1 limit 1", [demoAgency]))[0].id;
  await db.query("update public.customers set whatsapp_opted_out_at = now() - interval '1 day' where id = $1", [cust]);
  await as("authenticated", DEMO, async () => {
    await db.query("update public.customers set telegram_chat_id = '123456', whatsapp_opted_out_at = null, whatsapp_consent_at = now(), whatsapp_consent_source = 'Booking form' where id = $1", [cust]);
  });
  const g = (await rows("select telegram_chat_id, whatsapp_opted_out_at, whatsapp_consent_at from public.customers where id = $1", [cust]))[0];
  check("agents can't invent a Telegram link", g.telegram_chat_id === null);
  check("agents can't erase a customer's opt-out", g.whatsapp_opted_out_at !== null);
  check("agents can record consent", g.whatsapp_consent_at !== null);
  await db.query("update public.customers set telegram_chat_id = '999' where id = $1", [cust]);
  check("verified webhooks (service role) can link Telegram", (await rows("select telegram_chat_id from public.customers where id = $1", [cust]))[0].telegram_chat_id === "999");

  // API keys
  let badScope = false;
  try { await db.query("insert into public.api_keys (agency_id, name, prefix, key_hash, scopes) values ($1, 'x', 'tq_live_abcd12', $2, '{admin:all}')", [demoAgency, "a".repeat(64)]); } catch { badScope = true; }
  check("API keys only accept known scopes", badScope);
  await db.query("insert into public.api_keys (agency_id, name, prefix, key_hash, scopes) values ($1, 'Website', 'tq_live_abcd12', $2, '{quotes:read}')", [demoAgency, "b".repeat(64)]);
  await as("authenticated", DEMO, async () => {
    check("owners can list their API keys", (await rows("select count(*)::int c from public.api_keys"))[0].c === 1);
    let keyWrite = false;
    try { await db.query("update public.api_keys set scopes = '{customers:write}'"); } catch (e) { keyWrite = /permission denied/.test(e.message); }
    check("API keys can't be edited from the browser", keyWrite);
  });
  await as("authenticated", FREE, async () => {
    check("other agency can't see API keys", (await rows("select count(*)::int c from public.api_keys"))[0].c === 0);
  });

  // Notifications accept the new kinds
  await db.query("insert into public.notifications (agency_id, kind, title, dedupe_key) values ($1, 'automation', 'Automation ran', 'auto:1')", [demoAgency]);
  check("automation notifications allowed", (await rows("select count(*)::int c from public.notifications where kind = 'automation'"))[0].c === 1);
  void freeAgency;
}

console.log(failures ? `\n${failures} FAILED` : "\nAll database checks passed");
process.exit(failures ? 1 : 0);
