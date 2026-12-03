"use client";
import { useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Copy, Mail, MessageCircle, Send } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { sendQuote } from "@/app/dashboard/quotes/actions";
import type { QuoteStatus } from "@/lib/quote-config";
import { appUrl, whatsappNumber } from "@/lib/utils";
import { DEFAULT_WHATSAPP_TEMPLATE } from "@/lib/extensions/registry";
import { fillTemplate } from "@/lib/extensions/state";

const noopSubscribe = () => () => {};

export function SendQuotePanel(p: {
  quoteId: string; status: QuoteStatus; token: string; title: string; agencyName: string;
  customerEmail: string | null; customerPhone: string | null; customerName: string;
  beforeSend: () => Promise<boolean>;
  /** WhatsApp Connect message. null hides WhatsApp sharing; undefined uses the default. */
  whatsappTemplate?: string | null;
}) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  // Server and first client render agree on the configured app URL; the real origin takes over after hydration.
  const origin = useSyncExternalStore(noopSubscribe, () => window.location.origin, () => appUrl());
  const link = `${origin}/q/${p.token}`;
  const sent = p.status !== "draft";

  const run = (email: boolean, after?: () => void) =>
    start(async () => {
      if (!(await p.beforeSend())) return;
      const res = await sendQuote(p.quoteId, { email, message });
      if (!res.ok) return void toast.error(res.error);
      if (email) toast[res.emailed ? "success" : "warning"](res.emailed ? `Emailed to ${p.customerEmail}` : "Marked as sent, but the email could not be delivered.");
      else toast.success("Marked as sent");
      after?.();
      router.refresh();
    });

  const waText = encodeURIComponent(fillTemplate(p.whatsappTemplate ?? DEFAULT_WHATSAPP_TEMPLATE, { first_name: p.customerName.split(" ")[0] || "", title: p.title, agency: p.agencyName, link }));
  const wa = `https://wa.me/${whatsappNumber(p.customerPhone)}?text=${waText}`;

  return (
    <Card>
      <CardHeader><CardTitle>{sent ? "Share again" : "Send to customer"}</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center gap-2 rounded-md border bg-muted/50 px-3 py-2">
          <code className="min-w-0 flex-1 truncate text-xs">{link}</code>
          <Button variant="ghost" size="icon" aria-label="Copy link" onClick={() => { navigator.clipboard.writeText(link); toast.success("Link copied"); if (!sent) run(false); }}>
            <Copy className="size-3.5" />
          </Button>
        </div>
        <Textarea value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Optional personal message for the email…" className="min-h-[70px]" />
        <Button className="w-full" onClick={() => run(true)} loading={pending} disabled={!p.customerEmail}>
          {!pending && <Mail className="size-4" />} {p.customerEmail ? "Email quotation" : "Add customer email to send"}
        </Button>
        {p.whatsappTemplate !== null && (
          <Button variant="outline" className="w-full" onClick={() => run(false, () => window.open(wa, "_blank", "noopener"))} disabled={pending}>
            <MessageCircle className="size-4" /> Share via WhatsApp
          </Button>
        )}
        {!sent && (
          <Button variant="ghost" size="sm" className="w-full" onClick={() => run(false)} disabled={pending}>
            <Send className="size-3.5" /> Just mark as sent
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
