# TripQuote

Quotation, itinerary and proposal software for travel agencies — multi-tenant SaaS built with Next.js 15, TypeScript, Tailwind CSS v4, Supabase (Postgres + Auth + Storage), Stripe and Resend.

> Temporary brand name. Rename in `components/logo.tsx`, `app/layout.tsx` metadata and `lib/email.ts`.

---

## What works today (Phase 1 — MVP)

| Area | Status |
|---|---|
| Landing page — hero demo, features, **interactive quote playground**, how it works, pricing (monthly/annual), FAQ, JSON-LD, sitemap, robots | ✅ |
| Auth — sign-up (creates agency automatically), login, email verification, password reset, rate-limited | ✅ |
| Dashboard — totals, pending, accepted/rejected, revenue (per currency), conversion & win rates, recent activity, onboarding checklist | ✅ |
| Quotation builder — customer, trip, flights/hotels/transfers/activities/insurance/extras with category-specific fields, images (upload or URL), costs, markup, discounts, tax, live profit/margin/markup/per-traveler, 6 currencies, terms, expiry, internal notes | ✅ |
| Itinerary builder — drag-and-drop days, images, accommodation, transport, activities, **AI suggestions** (Business, OpenAI) | ✅ |
| Customer page `/q/<token>` — branding, 3 templates, itinerary, services, inclusions, totals, terms, accept/decline, PDF (print), WhatsApp/email, **EN/AR/HE with RTL** | ✅ |
| Tracking — view count, first/last viewed, responses, email notifications to the agent | ✅ |
| Customers (CRM), search & filters, duplicate/delete quotes, manual status | ✅ |
| White-label — logo, colors, contact, socials, templates, language, default terms, custom-domain field | ✅ |
| Subscriptions — Stripe Checkout, Customer Portal (upgrade/downgrade/cancel/invoices), webhooks, promo codes, plan gating enforced server-side and in the database | ✅ |
| Platform admin — MRR/ARR, subscriptions, growth, plan distribution, agencies (suspend / change plan), coupons (synced to Stripe), support tickets with email replies, system settings, integration status | ✅ |
| Automation — welcome email, verification, activation, renewal & failed-payment emails, quote delivery, view/accept notifications, daily expiry reminders + auto-expire (cron) | ✅ |
| Security — RLS on every table, column-level grants, SECURITY DEFINER public API with no cost fields, Zod validation, rate limiting, security headers, webhook signature + idempotency | ✅ |
| GDPR — data export (JSON), account deletion (cancels billing, removes files), per-customer erasure | ✅ |

See [docs/ROADMAP.md](docs/ROADMAP.md) for Phase 2+ (team invites, custom-domain routing, server-generated PDFs, more languages).

---

## Quick start (local, ~10 minutes)

**Prerequisites:** Node 20+, and [Docker Desktop](https://www.docker.com/products/docker-desktop/) (for the local Supabase stack).

```bash
npm install
npx supabase start          # starts Postgres, Auth, Storage, Inbucket (email) in Docker
cp .env.example .env.local  # then paste the API URL, anon key and service_role key printed above
npx supabase db reset       # applies migrations + demo data
npm run dev                 # http://localhost:3000
```

### Demo accounts

| Login | Password | What you'll see |
|---|---|---|
| `demo@tripquote.app` | `Demo1234!` | **Business** agency "Horizon Journeys" — 6 customers, 6 quotations in every status, branding, editorial template |
| `free@tripquote.app` | `Demo1234!` | **Free** agency — plan limits, locked features, upgrade prompts |
| `admin@tripquote.app` | `Admin1234!` | **Platform admin** → redirected to `/admin` (MRR, 7 agencies, coupons, tickets) |

Local emails (verification, password reset) are captured by Inbucket at http://127.0.0.1:54324. App emails are printed to the terminal until `RESEND_API_KEY` is set.

**No Docker?** Create a free project at supabase.com, run the migration and then `supabase/seed.sql` in the SQL editor (or `npx supabase link && npx supabase db push`), and use the cloud keys in `.env.local`.

---

## Integrations requiring API keys

| Integration | Env vars | Without it |
|---|---|---|
| **Supabase** (required) | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | App won't start. Service role is needed for webhooks, cron, admin and account deletion |
| **Stripe** | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, 4 × `STRIPE_PRICE_*` | Billing page lists what's missing; admins can still assign plans manually |
| **Resend** | `RESEND_API_KEY`, `EMAIL_FROM` | Emails are logged to the console |
| **OpenAI** | `OPENAI_API_KEY`, `OPENAI_MODEL` | "Suggest with AI" returns a clear "not configured" message |
| **Cron** | `CRON_SECRET` | Daily reminders/expiry don't run |

Admin → Settings shows the live status of each integration.

---

## Testing

```bash
npm test          # unit tests: pricing engine, stats, validation, i18n completeness (Vitest)
npm run test:db   # database security tests: real migration + seed in in-memory Postgres (PGlite),
                  #   27 checks for RLS isolation, plan limits, cost privacy, public accept/view flow
npm run typecheck
npm run build
```

### Manual test script

1. Log in as `demo@tripquote.app`, then open **Quotations → Bali Honeymoon Escape**. Change a cost, click **Apply** markup, and watch profit and margin update. Save.
2. Click **Preview**: the customer page shows no costs and an agent-preview banner.
3. Open the same `/q/…` link in a private window and click **Accept quotation**. Back in the dashboard, the quote is *Accepted* with your note, and the terminal shows the agent notification email.
4. **New quotation** → add a hotel and a flight, drag itinerary days around, click **Suggest with AI** (needs an OpenAI key).
5. **Settings** → set the language to Arabic, then reopen the customer link: the page is fully RTL.
6. Log in as `free@tripquote.app` and create 3 quotations. The 4th is blocked, by the UI and by the database.
7. Log in as `admin@tripquote.app`, suspend an agency and log in as it to see the suspended screen.
8. Stripe test mode: run `npm run stripe:listen` (Stripe CLI), upgrade with card `4242 4242 4242 4242`, and the plan switches via webhook.

---

## Project structure

```
app/
  (auth)/            login, signup, password reset + server actions
  (legal)/           privacy, terms
  auth/callback/     email-link handler (PKCE + token hash)
  dashboard/         agency app: overview, quotes, customers, analytics, settings, billing, support
  admin/             platform owner dashboard (service role, admin-gated)
  q/[token]/         customer-facing quotation page
  api/               stripe (checkout, portal, webhook), public quote view/respond, ai, cron, export
components/
  ui/                shadcn-style primitives (button, input, card, badge)
  app/ marketing/ quote/ auth/
lib/
  pricing.ts         pure pricing engine (shared client/server)
  plans.ts           plan definitions & feature gates
  validation.ts      Zod schemas (server-side validation)
  supabase/          server / browser / admin / middleware clients
  i18n/              en, ar, he dictionaries + RTL helpers
  email.ts stripe.ts rate-limit.ts stats.ts currency.ts
supabase/
  migrations/        schema, RLS, functions, storage policies
  seed.sql           demo data
tests/               unit tests + tests/db (PGlite RLS suite)
```

### Security model in one paragraph

Every tenant row has `agency_id`. RLS policies use `is_agency_member()` (which also blocks suspended agencies). Billing columns on `agencies` (`plan`, `stripe_*`, `subscription_status`) are not in the column-level `UPDATE` grant, so only the service role (Stripe webhook / admin) can change them. Anonymous visitors have **no** table access. They see quotations only through `get_public_quote(token)`, which builds the JSON explicitly and never selects `unit_cost`, `total_cost`, `profit` or `notes_internal`. Accept, decline and view tracking go through equally narrow functions. The Free-plan quota is enforced by a `BEFORE INSERT` trigger, so it can't be bypassed by calling the API directly.

Deployment: see **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)**.
