-- ════════════════════════════════════════════════════════════════════
-- Help center, ticket conversations, notifications, subscription history,
-- service incidents. Additive: existing tickets are preserved and their
-- message + single reply are copied into the new conversation table.
-- ════════════════════════════════════════════════════════════════════

-- ── Tickets: reference, category, priority, conversation state ──────
create sequence if not exists public.support_ticket_seq start 1001;

alter table public.support_tickets
  add column if not exists reference            text unique,
  add column if not exists category             text not null default 'other',
  add column if not exists priority             text not null default 'normal',
  add column if not exists related_quote_id     uuid references public.quotes(id) on delete set null,
  add column if not exists assigned_to          uuid references auth.users(id) on delete set null,
  add column if not exists context              jsonb not null default '{}'::jsonb,
  add column if not exists last_message_at      timestamptz,
  add column if not exists first_response_at    timestamptz,
  add column if not exists customer_unread      boolean not null default false,
  add column if not exists staff_unread         boolean not null default true,
  add column if not exists closed_at            timestamptz,
  add column if not exists satisfaction         smallint check (satisfaction between 1 and 5),
  add column if not exists satisfaction_comment text check (satisfaction_comment is null or char_length(satisfaction_comment) <= 1000);

-- Statuses: open (needs staff), awaiting_reply (staff waiting on customer), in_progress, resolved, closed
alter table public.support_tickets drop constraint if exists support_tickets_status_check;
update public.support_tickets set status = 'in_progress' where status = 'pending';
alter table public.support_tickets add constraint support_tickets_status_check
  check (status in ('open','awaiting_reply','in_progress','resolved','closed'));
alter table public.support_tickets drop constraint if exists support_tickets_category_check;
alter table public.support_tickets add constraint support_tickets_category_check
  check (category in ('getting_started','quotations','customers','pricing','branding','sharing','account','billing','troubleshooting','other'));
alter table public.support_tickets drop constraint if exists support_tickets_priority_check;
alter table public.support_tickets add constraint support_tickets_priority_check
  check (priority in ('low','normal','high','urgent'));

update public.support_tickets set reference = 'TQ-' || nextval('public.support_ticket_seq') where reference is null;
alter table public.support_tickets alter column reference set default ('TQ-' || nextval('public.support_ticket_seq'));
update public.support_tickets set last_message_at = coalesce(last_message_at, updated_at, created_at);

-- ── Conversation ────────────────────────────────────────────────────
create table if not exists public.ticket_messages (
  id          uuid primary key default gen_random_uuid(),
  ticket_id   uuid not null references public.support_tickets(id) on delete cascade,
  author_type text not null check (author_type in ('customer','staff','system')),
  author_id   uuid references auth.users(id) on delete set null,
  body        text not null check (char_length(body) between 1 and 10000),
  -- Internal staff notes are never visible to customers (RLS below)
  internal    boolean not null default false,
  attachments jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists ticket_messages_ticket_idx on public.ticket_messages(ticket_id, created_at);

-- Preserve history: original message and the single admin reply become messages (once)
insert into public.ticket_messages (ticket_id, author_type, author_id, body, created_at)
select t.id, 'customer', t.user_id, t.message, t.created_at from public.support_tickets t
where not exists (select 1 from public.ticket_messages m where m.ticket_id = t.id);
insert into public.ticket_messages (ticket_id, author_type, body, created_at)
select t.id, 'staff', t.admin_reply, t.updated_at from public.support_tickets t
where t.admin_reply is not null and char_length(t.admin_reply) > 0
  and not exists (select 1 from public.ticket_messages m where m.ticket_id = t.id and m.author_type = 'staff');

alter table public.ticket_messages enable row level security;
drop policy if exists ticket_messages_select on public.ticket_messages;
create policy ticket_messages_select on public.ticket_messages for select to authenticated
  using (internal = false and exists (
    select 1 from support_tickets t where t.id = ticket_id
      and (t.user_id = auth.uid() or (t.agency_id is not null and public.is_agency_member(t.agency_id)))
  ));
drop policy if exists ticket_messages_insert on public.ticket_messages;
create policy ticket_messages_insert on public.ticket_messages for insert to authenticated
  with check (author_type = 'customer' and internal = false and author_id = auth.uid() and exists (
    select 1 from support_tickets t where t.id = ticket_id
      and (t.user_id = auth.uid() or (t.agency_id is not null and public.is_agency_member(t.agency_id)))
  ));

-- Every new ticket starts its conversation with the customer message (attachments come from context)
create or replace function public.support_ticket_after_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into ticket_messages (ticket_id, author_type, author_id, body, attachments, created_at)
  values (new.id, 'customer', new.user_id, new.message, coalesce(new.context->'attachments', '[]'::jsonb), new.created_at);
  update support_tickets set last_message_at = coalesce(last_message_at, new.created_at) where id = new.id;
  return new;
end $$;
drop trigger if exists support_ticket_after_insert on public.support_tickets;
create trigger support_ticket_after_insert after insert on public.support_tickets
  for each row execute function public.support_ticket_after_insert();

-- A customer reply re-opens the ticket for staff
create or replace function public.ticket_message_after_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.author_type = 'customer' then
    update support_tickets set last_message_at = new.created_at, staff_unread = true,
      status = case when status in ('awaiting_reply','resolved','closed') then 'open' else status end,
      closed_at = null
    where id = new.ticket_id;
  elsif new.author_type = 'staff' and not new.internal then
    update support_tickets set last_message_at = new.created_at, customer_unread = true,
      first_response_at = coalesce(first_response_at, new.created_at)
    where id = new.ticket_id;
  end if;
  return new;
end $$;
drop trigger if exists ticket_message_after_insert on public.ticket_messages;
create trigger ticket_message_after_insert after insert on public.ticket_messages
  for each row execute function public.ticket_message_after_insert();

-- Customer-side ticket actions go through narrow functions (no direct UPDATE grant)
create or replace function public.customer_ticket_action(p_ticket uuid, p_action text, p_score smallint default null, p_comment text default null)
returns void language plpgsql security definer set search_path = public as $$
declare t support_tickets;
begin
  select * into t from support_tickets where id = p_ticket;
  if not found or not (t.user_id = auth.uid() or (t.agency_id is not null and public.is_agency_member(t.agency_id))) then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if p_action = 'read' then
    update support_tickets set customer_unread = false where id = p_ticket;
  elsif p_action = 'close' then
    update support_tickets set status = 'closed', closed_at = now() where id = p_ticket;
    insert into ticket_messages (ticket_id, author_type, body) values (p_ticket, 'system', 'Closed by the customer.');
  elsif p_action = 'reopen' then
    update support_tickets set status = 'open', closed_at = null, staff_unread = true where id = p_ticket;
    insert into ticket_messages (ticket_id, author_type, body) values (p_ticket, 'system', 'Reopened by the customer.');
  elsif p_action = 'rate' then
    if p_score is null or p_score < 1 or p_score > 5 then raise exception 'INVALID' using errcode = 'P0001'; end if;
    if t.status not in ('resolved','closed') then raise exception 'NOT_RESOLVED' using errcode = 'P0001'; end if;
    update support_tickets set satisfaction = p_score, satisfaction_comment = left(p_comment, 1000) where id = p_ticket;
  else
    raise exception 'INVALID' using errcode = 'P0001';
  end if;
end $$;
grant execute on function public.customer_ticket_action(uuid, text, smallint, text) to authenticated;

-- ── Attachments (private bucket, <agency_id>/<ticket_id>/file) ──────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('support-attachments', 'support-attachments', false, 5242880,
        array['image/png','image/jpeg','image/webp','image/gif','application/pdf','text/plain','text/csv'])
on conflict (id) do nothing;
drop policy if exists "support attachments: members upload" on storage.objects;
create policy "support attachments: members upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'support-attachments' and public.is_agency_member(public.try_uuid((storage.foldername(name))[1])));
drop policy if exists "support attachments: members read" on storage.objects;
create policy "support attachments: members read" on storage.objects for select to authenticated
  using (bucket_id = 'support-attachments' and public.is_agency_member(public.try_uuid((storage.foldername(name))[1])));

-- ── Notifications (in-app; deduplicated by key) ─────────────────────
create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  agency_id  uuid not null references public.agencies(id) on delete cascade,
  kind       text not null check (kind in ('billing','support','quotation','system')),
  title      text not null check (char_length(title) between 1 and 200),
  body       text check (body is null or char_length(body) <= 1000),
  link       text check (link is null or link ~ '^/'),
  dedupe_key text not null,
  read_at    timestamptz,
  created_at timestamptz not null default now(),
  unique (agency_id, dedupe_key)
);
create index if not exists notifications_agency_idx on public.notifications(agency_id, created_at desc);
alter table public.notifications enable row level security;
drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications for select to authenticated using (public.is_agency_member(agency_id));
drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications for update to authenticated
  using (public.is_agency_member(agency_id)) with check (public.is_agency_member(agency_id));
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

-- ── Subscription history (for churn & growth from verified events) ──
create table if not exists public.subscription_events (
  id          bigint generated always as identity primary key,
  agency_id   uuid references public.agencies(id) on delete set null,
  type        text not null check (type in ('started','changed','canceled','reactivated','payment_succeeded','payment_failed','manual_assigned','trial_started')),
  plan        text,
  interval    text,
  amount      numeric(12,2),
  currency    text,
  source      text not null default 'stripe' check (source in ('stripe','admin')),
  stripe_event_id text unique,
  occurred_at timestamptz not null default now()
);
create index if not exists subscription_events_time_idx on public.subscription_events(occurred_at desc);
alter table public.subscription_events enable row level security;
-- No policies: service role (webhook, platform admin) only.

-- ── Help center ─────────────────────────────────────────────────────
create table if not exists public.help_articles (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique check (slug ~ '^[a-z0-9-]{3,80}$'),
  title      text not null check (char_length(title) between 3 and 200),
  category   text not null check (category in ('getting_started','quotations','customers','pricing','branding','sharing','account','billing','troubleshooting')),
  summary    text not null default '' check (char_length(summary) <= 300),
  body       text not null default '' check (char_length(body) <= 50000),
  video_url  text check (video_url is null or video_url ~ '^https://'),
  published  boolean not null default false,
  sort       integer not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
drop trigger if exists help_articles_touch on public.help_articles;
create trigger help_articles_touch before update on public.help_articles for each row execute function public.touch_updated_at();
alter table public.help_articles enable row level security;
drop policy if exists help_articles_read on public.help_articles;
create policy help_articles_read on public.help_articles for select to anon, authenticated using (published);

create table if not exists public.help_feedback (
  id         uuid primary key default gen_random_uuid(),
  article_id uuid not null references public.help_articles(id) on delete cascade,
  agency_id  uuid references public.agencies(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  helpful    boolean not null,
  comment    text check (comment is null or char_length(comment) <= 1000),
  created_at timestamptz not null default now(),
  unique (article_id, user_id)
);
alter table public.help_feedback enable row level security;
drop policy if exists help_feedback_write on public.help_feedback;
create policy help_feedback_write on public.help_feedback for insert to authenticated
  with check (user_id = auth.uid() and (agency_id is null or public.is_agency_member(agency_id)));
drop policy if exists help_feedback_update on public.help_feedback;
create policy help_feedback_update on public.help_feedback for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists help_feedback_own on public.help_feedback;
create policy help_feedback_own on public.help_feedback for select to authenticated using (user_id = auth.uid());

-- ── Service incidents & maintenance ─────────────────────────────────
create table if not exists public.status_incidents (
  id            uuid primary key default gen_random_uuid(),
  title         text not null check (char_length(title) between 3 and 200),
  body          text not null default '' check (char_length(body) <= 5000),
  kind          text not null default 'incident' check (kind in ('incident','maintenance')),
  status        text not null default 'investigating' check (status in ('investigating','identified','monitoring','resolved','scheduled','in_progress','completed')),
  impact        text not null default 'minor' check (impact in ('none','minor','major')),
  components    text[] not null default '{}',
  starts_at     timestamptz not null default now(),
  resolved_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
drop trigger if exists status_incidents_touch on public.status_incidents;
create trigger status_incidents_touch before update on public.status_incidents for each row execute function public.touch_updated_at();
alter table public.status_incidents enable row level security;
drop policy if exists status_incidents_read on public.status_incidents;
create policy status_incidents_read on public.status_incidents for select to anon, authenticated using (true);

-- Support automation defaults (editable by platform admins)
insert into public.platform_settings(key, value) values
  ('support_rules', '[{"keywords":["invoice","card","payment","refund","subscription","charge"],"category":"billing","priority":"high"},{"keywords":["login","password","sign in","locked","2fa"],"category":"account","priority":"high"},{"keywords":["pdf","print","download"],"category":"sharing","priority":"normal"},{"keywords":["logo","color","colour","template","brand"],"category":"branding","priority":"low"},{"keywords":["error","broken","crash","not working","blank page","bug"],"category":"troubleshooting","priority":"high"}]'::jsonb),
  ('support_templates', '[{"name":"Thanks — looking into it","body":"Thanks for reaching out! We are looking into this now and will update you here as soon as we know more."},{"name":"Need more details","body":"Thanks for the details so far. Could you share the quotation reference and a screenshot of what you see? That helps us reproduce it quickly."},{"name":"Resolved — please confirm","body":"We believe this is fixed now. Could you try again and let us know? If anything still looks wrong, just reply to this message."}]'::jsonb)
on conflict (key) do nothing;

-- ── Seed help articles (written for the real product) ───────────────
insert into public.help_articles (slug, title, category, summary, body, published, sort) values
('create-your-first-quotation', 'Create your first quotation', 'getting_started', 'From a blank page to a client-ready proposal in a few minutes.', $md$
You can create a complete quotation in a few minutes with **Quick Create**.

## Steps
1. Click **New quotation** in the sidebar (or press **N** anywhere in the dashboard).
2. Type the **destination** and pick an **arrival date**.
3. Choose a **duration** — check-out is calculated for you.
4. Pick who is travelling (**Solo, Couple, Family, Group** or custom numbers). TripQuote suggests the rooms.
5. Choose a **package type**, **hotel type**, **meal plan** and **transfers**.
6. Enter the **selling price** (and optionally your supplier cost).
7. Click **Create quotation**.

TripQuote builds the services, inclusions and a day-by-day itinerary, then opens the editor with a live customer preview so you can fine-tune everything.

![Quick Create](/help/quick-create.png)

## Next
- [Share it with your customer](/dashboard/support/articles/share-a-quotation)
- [Calculate your profit](/dashboard/support/articles/profit-and-markup)
$md$, true, 10),
('quick-create', 'Using Quick Create', 'quotations', 'Presets for duration, travelers, hotels, meals and transfers — and what gets generated.', $md$
Quick Create turns a handful of selections into a full quotation.

## What each choice does
- **Duration** — sets the number of nights. With an arrival date, check-out is calculated automatically.
- **Travelers** — Solo (1), Couple (2), Family (2 + 2), Group (6) or custom. A room suggestion appears.
- **Package type** — sets the title (e.g. *Honeymoon in Bali*) and the tone of the introduction.
- **Hotel type & meal plan** — added to the hotel service and shown to the customer as highlights.
- **Transfers** — adds an airport transfer service (private or shared).
- **Also included** — flights, excursions, insurance, visa assistance or car rental.

## About the price
The selling price is placed on one *package* line so your total is exact. You can split it per service later in the editor. Use **Per person** if your price is per traveler.

Nothing is invented: hotel names, flight times and availability are only shown if you enter them.
$md$, true, 20),
('smart-paste', 'Using Smart Paste', 'quotations', 'Paste a supplier email or WhatsApp message and turn it into quotation fields.', $md$
Smart Paste reads text you received from a supplier or customer and fills in the quotation for you.

## How to use it
1. Open **New quotation**. The Smart Paste panel is at the top (or click **Smart Paste**).
2. Paste the text — a hotel confirmation, WhatsApp message or supplier email.
3. Click **Extract details**.
4. Review the list. Each value shows the line it came from. **Untick anything that is wrong.**
5. Choose whether the amount is your **supplier cost** or the **selling price**, then click **Apply**.

![Smart Paste review](/help/smart-paste.png)

## What it recognises
Destination, dates, number of nights, adults and children, hotel name and room, star rating, meal plan, transfers, flight numbers and routes, prices with currency, and booking references.

## Good to know
- It runs in your browser — the text is not sent anywhere.
- It never guesses: anything it cannot find stays empty.
- PDFs: copy the text out of the PDF and paste it in.
$md$, true, 30),
('live-editor', 'The editor and live preview', 'quotations', 'Edit on the left, see exactly what your customer sees on the right.', $md$
Every quotation opens in the editor.

- Click **Preview** (or press **Ctrl + .**) to show the customer page next to the form. Switch between **Desktop**, **Mobile** and **PDF** layouts.
- Changes **save automatically** about a second after you stop typing. The status next to the reference shows *Saving…* and *Saved*.
- **Undo / Redo**: the arrow buttons, or **Ctrl + Z** and **Ctrl + Shift + Z**.
- **Ctrl + S** saves immediately.

![Editor with live preview](/help/editor-preview.png)

Use **From library** to insert saved hotels, transfers, activities, policies or whole packages.
$md$, true, 40),
('profit-and-markup', 'Calculating profit margins', 'pricing', 'How cost, markup, margin and the low-margin warning work.', $md$
For every service you can enter a **supplier cost** (private) and a **selling price**.

## Definitions
- **Markup** = profit ÷ cost. Cost 100, price 120 → 20% markup.
- **Margin** = profit ÷ selling price (after discount, before tax). Cost 100, price 120 → 16.7% margin.

## Apply a markup to everything
In the **Price calculation** panel, enter a markup and click **Apply** — every selling price becomes cost + markup.

## Default markup and warnings
In **Branding & settings → Pricing & numbering** you can set:
- your **default markup** (used by “apply markup” buttons), and
- a **low-margin warning** — Quick Create and the editor warn you when a quotation's margin falls below it, and show a red warning if you are selling below cost.

## Privacy
Supplier costs, profit and margin are **never** shown on the customer page or in customer emails.
$md$, true, 50),
('customize-branding', 'Customising your branding', 'branding', 'Logo, colours, template and language for your customer pages.', $md$
Open **Branding & settings**.

1. **Brand** — agency name, logo upload, and colours. Pick one of the presets or enter your own. A readability check warns you if white button text would be hard to read.
2. **Quotation design** — choose the **Classic**, **Editorial** or **Minimal** template and the customer page language (English, Arabic or Hebrew with right-to-left layout).
3. **Contact & social** — shown on every quotation so customers can reach you in one tap.

The **live preview** on the right shows your real customer page as you change things. Click **Save changes** (or Ctrl + S).

![Branding settings](/help/branding.png)

Logo and colours require the Professional plan; premium templates require Professional; removing the TripQuote footer requires Business.
$md$, true, 60),
('share-a-quotation', 'Sharing a quotation with your customer', 'sharing', 'Send one secure link by email or WhatsApp — no account needed for your customer.', $md$
Each quotation has its own secure link.

## From the editor
In the **Send to customer** panel:
- **Email quotation** — sends a branded email with the link (the customer needs an email address).
- **Share via WhatsApp** — opens WhatsApp with a ready-made message.
- **Copy link** — paste it anywhere.

The first time you send or share, the quotation moves from **Draft** to **Sent**.

## What your customer can do
Open the page on any device, read the itinerary, **accept** or **decline**, or **request changes**. You are notified, and the quotation's activity shows every view and response.

Drafts can only be opened by your team — send the quotation first.
$md$, true, 70),
('download-pdf', 'Downloading a PDF', 'sharing', 'Save any quotation as a PDF from the customer page.', $md$
PDFs are produced by the browser's print function, so the layout matches the customer page.

- **For you:** in Quotations, open the actions menu (⋯) on a quotation and choose **Download PDF**, or click **PDF** in the quotation details panel. A print dialog opens — choose **Save as PDF**.
- **For your customer:** on paid plans, the customer page shows a **Download PDF** button.

Tip: in the print dialog, enable *Background graphics* to keep colours and images.
$md$, true, 80),
('manage-customers', 'Managing customers', 'customers', 'Add, import, tag and follow up with customers.', $md$
Open **Customers** (Professional plan and above).

- **Add customer** (or press **N**) — only the name is required. Duplicates are detected by email and phone.
- **Import** — upload a CSV, match the columns, check the preview (errors and duplicates are flagged), then import.
- **Customer types** are automatic from real history (New lead, Active lead, Customer, Returning, Inactive) — or set one yourself, e.g. **VIP**.
- **Tags** — add your own, like *Honeymoon* or *Europe*, and filter by them.
- Click a customer for a quick view, or open the **full profile** for quotations, preferences, activity, notes and tasks.
- **Follow-up reminders** appear in *Needs follow-up* when they are due.
$md$, true, 90),
('quotation-pipeline', 'Quotations workspace and pipeline', 'quotations', 'Table, pipeline and card views, filters, saved views and bulk actions.', $md$
The **Quotations** page is your sales pipeline.

- Switch between **Table**, **Pipeline** and **Cards** — your choice is remembered.
- **Needs attention** lists quotations to act on: change requests, offers about to expire, opened without a reply, never opened, unfinished drafts and due reminders.
- **Filters** — customer, destination, currency, tag and date ranges. Save combinations as **Views**.
- Click any quotation for the **details panel**: price and profit, follow-up messages, reminders, notes and the full activity timeline.
- In the **Pipeline**, drag cards to *Negotiation*, *Accepted* or *Declined*. *Viewed* and *Expired* update automatically — a drag never pretends the customer did something.
- Select several rows for **bulk actions**: export, tag, archive, or delete drafts.
$md$, true, 100),
('manage-subscription', 'Managing your subscription', 'billing', 'Change plan, switch billing period, update your card or cancel.', $md$
Open **Plan & billing**.

- **Change plan** — choose a plan. Before confirming you see the new price, when it takes effect, any prorated amount, and the features you gain or lose.
- **Monthly or annual** — annual billing costs the same as 10 months.
- **Payment method, billing email, address and tax ID** — click **Update payment details**. This opens our payment provider's secure page; card numbers are never stored by TripQuote.
- **Invoices** — download any invoice as a PDF.
- **Cancel** — your plan stays active until the end of the paid period, then moves to Free. Your quotations and customers are kept. You can reactivate any time before the period ends.

If you see *Online subscription management is temporarily unavailable*, contact support and we will help you directly.
$md$, true, 110),
('account-security', 'Account and security', 'account', 'Passwords, data export and deleting your account.', $md$
- **Change password** — Branding & settings → Account & team → *Change password*, or use *Forgot password* on the sign-in page.
- **Data isolation** — every agency's data is separated at the database level. Other agencies can never see your customers or quotations.
- **Supplier costs and profit** are never included on customer pages.
- **Export your data** — Branding & settings → Data & privacy → *Download export* (JSON).
- **Delete your account** — only the owner can do this, under Data & privacy. It cancels any subscription and permanently removes your data.
$md$, true, 120),
('troubleshooting', 'Troubleshooting common problems', 'troubleshooting', 'Quick fixes for the issues we see most often.', $md$
## “Something went wrong” page
Refresh the page. If it keeps happening, create a support ticket and include the **reference number** shown on the error page.

## My customer can't open the link
Make sure the quotation has been **sent** — drafts are only visible to your team. Check the quotation hasn't **expired**; extend *Valid until* in the editor and send it again.

## I can't create more quotations
The Free plan includes 3 quotations per month. The counter resets on the 1st, or upgrade in Plan & billing.

## Changes don't seem to save
Look at the status next to the quotation reference. *Not saved — …* explains what's missing (for example a service without a title).

## The PDF looks different
Enable *Background graphics* in the print dialog and use the Chrome or Edge browser.
$md$, true, 130)
on conflict (slug) do nothing;
