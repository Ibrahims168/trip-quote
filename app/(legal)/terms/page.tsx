import type { Metadata } from "next";

export const metadata: Metadata = { title: "Terms of service" };

export default function TermsPage() {
  return (
    <>
      <h1>Terms of service</h1>
      <p className="text-sm">Template — have this reviewed by a lawyer for your jurisdiction before launch.</p>
      <h2>The service</h2>
      <p>TripQuote lets travel professionals create and share quotations and itineraries. You are responsible for the accuracy of prices, availability and terms you present to your customers.</p>
      <h2>Accounts</h2>
      <p>You must provide accurate information and keep your login secure. You are responsible for activity under your agency account.</p>
      <h2>Subscriptions</h2>
      <ul>
        <li>Paid plans renew automatically each month or year until cancelled.</li>
        <li>You can upgrade, downgrade or cancel at any time from Plan &amp; billing; cancellations take effect at the end of the current period.</li>
        <li>The Free plan is limited to 3 quotations per calendar month.</li>
      </ul>
      <h2>Acceptable use</h2>
      <p>Do not use TripQuote for unlawful content, spam, or to impersonate others. We may suspend accounts that violate these terms.</p>
      <h2>Liability</h2>
      <p>TripQuote is provided “as is”. We are not a party to agreements between you and your customers.</p>
    </>
  );
}
