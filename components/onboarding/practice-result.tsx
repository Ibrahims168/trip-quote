"use client";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Copy, Eye, FlaskConical, Mail, MessageCircle, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LivePreview } from "@/components/quote/live-preview";
import type { PublicQuote } from "@/lib/types";

/**
 * Result of a practice quotation: the real customer page rendered from the
 * sample, and the sharing controls shown switched off. Nothing here talks to
 * the server.
 */
export function PracticeResult({ data, onBack }: { data: PublicQuote; onBack: () => void }) {
  return (
    <section aria-labelledby="practice-result-title" className="mb-6 grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div data-tour="practice-preview" className="h-[min(72dvh,760px)] min-h-[420px] overflow-hidden rounded-xl border bg-card">
        <LivePreview data={data} onClose={onBack} />
      </div>
      <div className="space-y-4">
        <div className="rounded-xl border bg-card p-4">
          <p className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.06em] text-amber-700 uppercase dark:text-amber-300"><FlaskConical className="size-3.5" /> Practice result</p>
          <h2 id="practice-result-title" className="mt-1 text-[15px] font-semibold tracking-tight">This is what your customer would see</h2>
          <p className="mt-1 text-[13px] text-muted-foreground">Built from the sample with the real customer page. Your costs and profit are never included.</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={onBack}><ArrowLeft className="size-3.5" /> Back to the practice form</Button>
        </div>

        <div data-tour="practice-share" className="rounded-xl border bg-card p-4">
          <p className="text-[14px] font-semibold tracking-tight">Send to customer</p>
          <p className="mt-0.5 text-[12.5px] text-muted-foreground">Switched off in practice mode — nothing can be sent.</p>
          <div className="mt-3 space-y-2" aria-disabled="true">
            <div className="flex items-center gap-2 rounded-md border bg-muted/50 px-3 py-2 opacity-70"><code className="min-w-0 flex-1 truncate text-xs">Private link appears here</code><Copy className="size-3.5 text-muted-foreground" /></div>
            <Button className="w-full" disabled><Mail className="size-4" /> Email quotation</Button>
            <Button variant="outline" className="w-full" disabled><MessageCircle className="size-4" /> Share via WhatsApp</Button>
          </div>
          <ul className="mt-3 space-y-1.5 text-[12.5px] text-muted-foreground">
            <li className="flex items-start gap-2"><Eye className="mt-0.5 size-3.5 shrink-0" /> For real quotations you'll see when the customer opens it.</li>
            <li className="flex items-start gap-2"><ShieldCheck className="mt-0.5 size-3.5 shrink-0" /> Customers can accept, decline or ask for changes online.</li>
          </ul>
        </div>

        <Button asChild className="w-full"><Link href="/dashboard/quotes/new">Create a real quotation <ArrowRight className="size-4" /></Link></Button>
      </div>
    </section>
  );
}
