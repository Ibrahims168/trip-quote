import "server-only";
import { Resend } from "resend";
import { appUrl, escapeHtml as e } from "@/lib/utils";
import { formatDate, formatMoney } from "@/lib/currency";

/**
 * Transactional email via Resend. When RESEND_API_KEY is not set, emails
 * are logged to the server console so every flow can be tested locally.
 *
 * Auth emails (verification, password reset, magic links) are sent by
 * Supabase Auth — point Supabase's SMTP settings at Resend in production
 * (see docs/DEPLOYMENT.md) so all mail comes from your domain.
 */
interface SendArgs {
  to: string | string[];
  subject: string;
  html: string;
  replyTo?: string | null;
  fromName?: string;
}

export async function sendEmail({ to, subject, html, replyTo, fromName }: SendArgs) {
  const from = process.env.EMAIL_FROM || "TripQuote <onboarding@resend.dev>";
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.info(`[email:dev] → ${Array.isArray(to) ? to.join(", ") : to} | ${subject}`);
    return { ok: true, dev: true };
  }
  try {
    const resend = new Resend(key);
    // Keep the verified address but show the agency's name for white-label sends
    const fromHeader = fromName ? from.replace(/^[^<]*</, `${fromName.replace(/[<>"]/g, "")} <`) : from;
    const { error } = await resend.emails.send({ from: fromHeader, to, subject, html, replyTo: replyTo || undefined });
    if (error) {
      console.error("[email] send failed", error);
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    console.error("[email] send threw", err);
    return { ok: false, error: "Email provider error" };
  }
}

// ── Layout ──────────────────────────────────────────────────────────
function layout(body: string, opts: { brand?: string; color?: string; footer?: string } = {}) {
  const color = opts.color ?? "#1d4ed8";
  return `<!doctype html><html><body style="margin:0;background:#f4f6fa;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0b1b33">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #e6e9f0">
    <tr><td style="padding:22px 28px;border-bottom:3px solid ${color};font-weight:700;font-size:17px">${e(opts.brand ?? "TripQuote")}</td></tr>
    <tr><td style="padding:28px;font-size:15px;line-height:1.6">${body}</td></tr>
  </table>
  <p style="font-size:12px;color:#7a8499;margin-top:18px">${opts.footer ?? "Sent by TripQuote"}</p>
  </td></tr></table></body></html>`;
}

const button = (href: string, label: string, color = "#1d4ed8") =>
  `<p style="margin:26px 0"><a href="${href}" style="background:${color};color:#fff;text-decoration:none;padding:12px 22px;border-radius:9px;font-weight:600;display:inline-block">${e(label)}</a></p>`;

// ── Templates ───────────────────────────────────────────────────────
export const emails = {
  welcome(name: string) {
    return {
      subject: "Welcome to TripQuote — your first quotation in 5 minutes",
      html: layout(`<h2 style="margin:0 0 12px">Welcome${name ? `, ${e(name)}` : ""} 👋</h2>
        <p>Your agency workspace is ready. Here is the fastest way to get value from TripQuote:</p>
        <ol style="padding-left:18px"><li>Add your logo and brand colors in <b>Settings</b>.</li>
        <li>Create your first quotation — flights, hotels, transfers and a day-by-day itinerary.</li>
        <li>Send the link to your client and get notified when they view or accept it.</li></ol>
        ${button(appUrl("/dashboard/quotes/new"), "Create my first quotation")}
        <p style="color:#5b6478">Questions? Just reply to this email.</p>`),
    };
  },

  quoteToCustomer(a: {
    agencyName: string; color: string; customerName: string; title: string; total: number; currency: string;
    link: string; validUntil: string | null; message?: string | null; whiteLabel: boolean; lang?: string;
  }) {
    return {
      subject: `Your travel proposal: ${a.title}`,
      html: layout(
        `<p>Dear ${e(a.customerName || "traveler")},</p>
        ${a.message ? `<p>${e(a.message).replace(/\n/g, "<br>")}</p>` : `<p>Thank you for your enquiry. Your personalised travel proposal <b>${e(a.title)}</b> is ready to view.</p>`}
        <p style="font-size:22px;font-weight:700;margin:18px 0 4px">${formatMoney(a.total, a.currency, a.lang)}</p>
        ${a.validUntil ? `<p style="color:#5b6478;margin:0">Valid until ${formatDate(a.validUntil, a.lang)}</p>` : ""}
        ${button(a.link, "View your proposal", a.color)}
        <p>Kind regards,<br>${e(a.agencyName)}</p>`,
        { brand: a.agencyName, color: a.color, footer: a.whiteLabel ? e(a.agencyName) : `${e(a.agencyName)} · Powered by TripQuote` },
      ),
    };
  },

  quoteViewed(a: { customerName: string; reference: string; title: string; quoteId: string }) {
    return {
      subject: `👀 ${a.customerName || "Your client"} just opened ${a.reference}`,
      html: layout(`<p><b>${e(a.customerName || "Your client")}</b> opened the quotation <b>${e(a.title)}</b> (${e(a.reference)}) for the first time.</p>
        <p>This is a great moment to follow up.</p>${button(appUrl(`/dashboard/quotes/${a.quoteId}`), "Open quotation")}`),
    };
  },

  quoteResponded(a: { accepted: boolean; customerName: string; reference: string; title: string; total: number; currency: string; note?: string | null; quoteId: string }) {
    return {
      subject: a.accepted ? `🎉 ${a.reference} accepted by ${a.customerName || "your client"}` : `${a.reference} was declined`,
      html: layout(`<h2 style="margin:0 0 12px">${a.accepted ? "Quotation accepted" : "Quotation declined"}</h2>
        <p><b>${e(a.customerName || "Your client")}</b> ${a.accepted ? "accepted" : "declined"} <b>${e(a.title)}</b> (${e(a.reference)}) — ${formatMoney(a.total, a.currency)}.</p>
        ${a.note ? `<blockquote style="border-left:3px solid #cbd2e0;margin:12px 0;padding:4px 14px;color:#3d4659">${e(a.note)}</blockquote>` : ""}
        ${a.accepted ? "<p>Next step: send your booking confirmation and deposit request.</p>" : "<p>Consider reaching out with an alternative proposal.</p>"}
        ${button(appUrl(`/dashboard/quotes/${a.quoteId}`), "Open quotation")}`),
    };
  },

  changesRequested(a: { customerName: string; reference: string; title: string; note: string; quoteId: string }) {
    return {
      subject: `✏️ ${a.customerName || "Your client"} requested changes to ${a.reference}`,
      html: layout(`<h2 style="margin:0 0 12px">Change request</h2>
        <p><b>${e(a.customerName || "Your client")}</b> asked for changes to <b>${e(a.title)}</b> (${e(a.reference)}):</p>
        <blockquote style="border-left:3px solid #cbd2e0;margin:12px 0;padding:4px 14px;color:#3d4659;white-space:pre-line">${e(a.note)}</blockquote>
        <p>Update the quotation and send it again — the customer's link stays the same.</p>
        ${button(appUrl(`/dashboard/quotes/${a.quoteId}`), "Open quotation")}`),
    };
  },

  quoteExpiring(a: { customerName: string; reference: string; title: string; validUntil: string; quoteId: string }) {
    return {
      subject: `⏳ ${a.reference} expires ${formatDate(a.validUntil)}`,
      html: layout(`<p>The quotation <b>${e(a.title)}</b> (${e(a.reference)}) for <b>${e(a.customerName || "your client")}</b> expires on <b>${formatDate(a.validUntil)}</b> and has not been answered yet.</p>
        <p>A quick follow-up message often closes the sale — or extend the validity date if needed.</p>
        ${button(appUrl(`/dashboard/quotes/${a.quoteId}`), "Review quotation")}`),
    };
  },

  subscriptionActivated(a: { planName: string; interval: string }) {
    return {
      subject: `Your TripQuote ${a.planName} plan is active`,
      html: layout(`<h2 style="margin:0 0 12px">You're on ${e(a.planName)} 🚀</h2>
        <p>Thank you for subscribing (${a.interval === "year" ? "annual" : "monthly"} billing). All ${e(a.planName)} features are unlocked right now.</p>
        ${button(appUrl("/dashboard/settings"), "Customise your branding")}`),
    };
  },

  paymentSucceeded(a: { amount: number; currency: string; periodEnd: string | null; invoiceUrl?: string | null }) {
    return {
      subject: "Payment received — thank you",
      html: layout(`<p>We received your payment of <b>${formatMoney(a.amount, a.currency.toUpperCase())}</b>.</p>
        ${a.periodEnd ? `<p>Your subscription renews on ${formatDate(a.periodEnd)}.</p>` : ""}
        ${a.invoiceUrl ? button(a.invoiceUrl, "View invoice") : ""}`),
    };
  },

  paymentFailed(a: { amount: number; currency: string }) {
    return {
      subject: "Action needed: your TripQuote payment failed",
      html: layout(`<p>We couldn't process your payment of <b>${formatMoney(a.amount, a.currency.toUpperCase())}</b>.</p>
        <p>Please update your payment method to keep your plan features active. We'll retry automatically over the next few days.</p>
        ${button(appUrl("/dashboard/billing"), "Update payment method", "#b91c1c")}`),
    };
  },

  subscriptionCanceled() {
    return {
      subject: "Your TripQuote subscription has ended",
      html: layout(`<p>Your paid subscription has ended and your agency is now on the Free plan. All your quotations and customers are safe.</p>
        ${button(appUrl("/dashboard/billing"), "Reactivate")}`),
    };
  },

  planChanged(a: { planName: string; interval: string }) {
    return {
      subject: `Your TripQuote plan is now ${a.planName}`,
      html: layout(`<p>Your subscription has been changed to <b>${e(a.planName)}</b> (${a.interval === "year" ? "annual" : "monthly"} billing).</p>
        <p>Any prorated amount appears on your next invoice or has been charged now, as shown when you confirmed the change.</p>
        ${button(appUrl("/dashboard/billing"), "View billing")}`),
    };
  },

  cancelScheduled(a: { endsAt: string | null }) {
    return {
      subject: "Your TripQuote subscription will end",
      html: layout(`<p>Your subscription has been set to cancel${a.endsAt ? ` on <b>${formatDate(a.endsAt)}</b>` : " at the end of the billing period"}. You keep every feature until then.</p>
        <p>Changed your mind? You can reactivate any time before that date — nothing is lost.</p>
        ${button(appUrl("/dashboard/billing"), "Reactivate subscription")}`),
    };
  },

  trialEnding(a: { endsAt: string }) {
    return {
      subject: "Your TripQuote trial ends soon",
      html: layout(`<p>Your free trial ends on <b>${formatDate(a.endsAt)}</b>. To keep your plan, make sure a payment method is on file.</p>
        ${button(appUrl("/dashboard/billing"), "Review billing")}`),
    };
  },

  renewalUpcoming(a: { amount: number; currency: string; date: string | null }) {
    return {
      subject: "Upcoming TripQuote renewal",
      html: layout(`<p>Your subscription renews${a.date ? ` on <b>${formatDate(a.date)}</b>` : " soon"} for <b>${formatMoney(a.amount, a.currency.toUpperCase())}</b>.</p>
        <p>No action is needed. To change or cancel your plan, visit billing.</p>
        ${button(appUrl("/dashboard/billing"), "Manage subscription")}`),
    };
  },

  cardExpiring(a: { brand: string; last4: string; exp: string }) {
    return {
      subject: "Your card on file is expiring",
      html: layout(`<p>Your ${e(a.brand)} card ending in <b>${e(a.last4)}</b> expires ${e(a.exp)}. Please update it to avoid an interruption.</p>
        ${button(appUrl("/dashboard/billing"), "Update payment method")}`),
    };
  },

  ticketReceived(a: { reference: string; subject: string; ticketId: string }) {
    return {
      subject: `[${a.reference}] We received your request: ${a.subject}`,
      html: layout(`<p>Thanks for contacting TripQuote Support. Your request <b>${e(a.reference)}</b> has been received and our team will reply in the conversation.</p>
        <p>You can add details or attachments at any time.</p>
        ${button(appUrl(`/dashboard/support/tickets/${a.ticketId}`), "View your request")}`),
    };
  },

  ticketReply(a: { reference: string; subject: string; reply: string; ticketId: string }) {
    return {
      subject: `[${a.reference}] Re: ${a.subject}`,
      html: layout(`<p>${e(a.reply).replace(/\n/g, "<br>")}</p><p style="color:#5b6478">— TripQuote Support</p>
        ${button(appUrl(`/dashboard/support/tickets/${a.ticketId}`), "Reply")}`),
    };
  },

  ticketResolved(a: { reference: string; subject: string; ticketId: string }) {
    return {
      subject: `[${a.reference}] Marked as resolved: ${a.subject}`,
      html: layout(`<p>We've marked your request <b>${e(a.reference)}</b> as resolved. If anything still isn't right, just reply and it reopens automatically.</p>
        <p>How did we do? It takes one click to rate this conversation.</p>
        ${button(appUrl(`/dashboard/support/tickets/${a.ticketId}#rate`), "Rate our support")}`),
    };
  },

  supportReply(a: { subject: string; reply: string }) {
    return {
      subject: `Re: ${a.subject}`,
      html: layout(`<p>${e(a.reply).replace(/\n/g, "<br>")}</p><p style="color:#5b6478">— TripQuote Support</p>`),
    };
  },
};
