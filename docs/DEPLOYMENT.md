# Deployment guide

Target stack: **Vercel** (app + cron) · **Supabase Cloud** (database, auth, storage) · **Stripe** (billing) · **Resend** (email).

## 1. Supabase

1. Create a project at https://supabase.com (choose the region closest to your agencies).
2. Apply the schema:
   ```bash
   npx supabase login
   npx supabase link --project-ref <your-ref>
   npx supabase db push            # runs supabase/migrations/*
   ```
   Do **not** run `seed.sql` in production (it contains demo logins).
3. **Auth → URL configuration**
   - Site URL: `https://your-domain.com`
   - Redirect URLs: `https://your-domain.com/auth/callback`
4. **Auth → Providers → Email**: enable "Confirm email".
5. **Auth → SMTP**: use Resend (`smtp.resend.com`, port 465, user `resend`, password = your Resend API key) so verification and reset emails come from your domain.
6. **Auth → Email templates**: optionally restyle them to match the brand.
7. Create your platform admin. After signing up normally, run this in the SQL editor:
   ```sql
   insert into platform_admins (user_id) select id from auth.users where email = 'you@yourdomain.com';
   ```
8. **Backups**: Pro plan includes daily backups; enable Point-in-Time Recovery for production. For an extra off-site copy, schedule `supabase db dump` (e.g. GitHub Action) to private storage.

## 2. Stripe (or Paddle)

1. In **test mode** create two products, each with two recurring prices:
   - Professional: $19 / month and $190 / year
   - Business: $49 / month and $490 / year
2. Copy the four price IDs into `STRIPE_PRICE_PRO_MONTHLY`, `STRIPE_PRICE_PRO_YEARLY`, `STRIPE_PRICE_BUSINESS_MONTHLY` and `STRIPE_PRICE_BUSINESS_YEARLY`.
3. **Settings → Billing → Customer portal**: enable "Switch plans" (add all four prices), "Cancel subscriptions" (at period end), payment-method updates and invoice history.
4. **Developers → Webhooks → Add endpoint** `https://your-domain.com/api/stripe/webhook` with these events:
   `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`.
   Copy the signing secret into `STRIPE_WEBHOOK_SECRET`.
5. Optional: enable Stripe Tax and Smart Retries (Billing → Revenue recovery) for automatic dunning.
6. Test end to end with card `4242 4242 4242 4242`. Then repeat steps 1–4 in **live mode** and swap the keys.

**Paddle instead?** If your country or business isn't eligible for Stripe, Paddle acts as merchant of record and handles VAT globally. Billing is isolated in `lib/stripe.ts`, `app/api/stripe/*` and `app/dashboard/billing/*`. Replace those with Paddle Checkout plus its webhook, and map events onto the same `agencies` columns (`plan`, `subscription_status`, `billing_interval`, `current_period_end`).

## 3. Resend

1. Add and verify your sending domain (SPF + DKIM records).
2. Set `RESEND_API_KEY` and `EMAIL_FROM="TripQuote <notifications@your-domain.com>"`.
   Quotation emails keep this address but show the agency's name as the sender, with Reply-To set to the agency.

## 4. Vercel

1. Import the Git repository and keep the framework preset at Next.js.
2. Add every variable from `.env.example` under Production, Preview and Development, and set `NEXT_PUBLIC_APP_URL=https://your-domain.com`.
3. Generate `CRON_SECRET` (`openssl rand -hex 32`). `vercel.json` schedules `/api/cron/daily` at 07:00 UTC, and Vercel sends the secret automatically.
4. Deploy, then add your domain under Project → Domains.

## 5. Custom domains for Business agencies (Phase 2 wiring)

Agencies can already save `custom_domain`. To serve them:
1. Add each domain to the Vercel project (manually or via the Vercel Domains API on save).
2. The agency creates a `CNAME` record pointing to `cname.vercel-dns.com`.
3. Extend `middleware.ts`: when `host` is not your main domain, rewrite `/<token>` to `/q/<token>` (look up the agency by domain via a cached Supabase query).

## 6. Production checklist

- [ ] Supabase email confirmation is ON and SMTP points to Resend
- [ ] `seed.sql` was **not** run; demo users don't exist
- [ ] Stripe is in live mode, the webhook endpoint is live, and the Customer Portal is configured
- [ ] `SUPABASE_SERVICE_ROLE_KEY` is set only as a server variable (never `NEXT_PUBLIC_`)
- [ ] Platform admin row inserted
- [ ] Privacy policy and terms reviewed by a lawyer (`app/(legal)`)
- [ ] For strict global rate limits, swap `lib/rate-limit.ts` to Upstash Redis
- [ ] Error monitoring (e.g. Sentry) and uptime checks configured
