# Roadmap

## Phase 1 — Core MVP ✅ (this repository)
Everything listed in the README table: auth, multi-tenant database with RLS, quotation and itinerary builders, customer pages with accept/decline, tracking, branding, Stripe subscriptions, admin dashboard, email automation, GDPR controls, EN/AR/HE.

## Phase 2 — Teams & white-label depth
- **Team invitations** (Business): `invitations` table + `auth.admin.inviteUserByEmail` with `skip_agency=true` metadata, then insert into `agency_members` on accept. The signup trigger already supports `skip_agency`. Add per-seat limits.
- **Custom-domain routing**: host-based rewrite in middleware (see DEPLOYMENT §5) and automatic domain provisioning through the Vercel API.
- **Server-generated PDFs** (`@react-pdf/renderer` or headless Chromium) to email as attachments. Today "Download PDF" uses the browser's print-to-PDF with a dedicated print stylesheet.
- Role-based UI for `agent` vs `admin` (agents: no billing/settings). The server side already enforces this for billing and branding.
- Atomic quote save via a Postgres RPC (single transaction for quote, items and days).

## Phase 3 — Growth
- Quote versions & revision history; "send updated version".
- Saved service library (hotels/excursions with default costs) and quote templates.
- Deposit collection on acceptance (Stripe Connect payment links per agency).
- More languages (FR, ES, DE, PT, RU): add a dictionary in `lib/i18n` and extend the `quote_language` check constraint. Translate the dashboard UI.
- Live FX conversion for revenue reporting across currencies.
- Zapier / webhook events (`quote.accepted`, …).

## Phase 4 — Scale & operations
- Upstash Redis rate limiting; queue-based email sending with retries.
- Audit log for admin actions; impersonation for support.
- SOC2-style hardening, Sentry, OpenTelemetry.
