import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy policy" };

export default function PrivacyPage() {
  return (
    <>
      <h1>Privacy policy</h1>
      <p className="text-sm">Template — have this reviewed by a lawyer for your jurisdiction before launch.</p>
      <h2>Who we are</h2>
      <p>TripQuote provides quotation software to travel agencies (“agencies”). For data that agencies enter about their own customers, the agency is the data controller and TripQuote acts as a data processor.</p>
      <h2>What we collect</h2>
      <ul>
        <li>Account data: name, email, agency name and contact details.</li>
        <li>Content you create: customers, quotations, itineraries and uploaded images.</li>
        <li>Quotation activity: when a shared quotation is viewed, accepted or declined.</li>
        <li>Billing data is processed by Stripe; we never store card numbers.</li>
      </ul>
      <h2>How we use it</h2>
      <p>To provide the service, send transactional emails (verification, quotation notifications, billing), prevent abuse and improve the product. We do not sell personal data.</p>
      <h2>Sub-processors</h2>
      <ul><li>Supabase (database, authentication, file storage)</li><li>Vercel (hosting)</li><li>Stripe (payments)</li><li>Resend (email)</li><li>OpenAI (optional AI itinerary drafts, Business plan only)</li></ul>
      <h2>Your rights</h2>
      <p>Agency owners can export all data or permanently delete their account from Settings → Privacy &amp; data. Individual customer records can be deleted by the agency at any time. For other requests, contact support.</p>
      <h2>Retention &amp; security</h2>
      <p>Data is kept while your account is active and removed on deletion. Each agency&apos;s data is isolated with database row-level security, and all traffic is encrypted in transit.</p>
    </>
  );
}
