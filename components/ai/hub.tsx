"use client";
import { useState } from "react";
import Link from "next/link";
import { CalendarDays, FileText, MessageSquareText, ScanLine, Settings2, Sparkles } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Field, Select } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { AiStatus } from "@/lib/ai/status";
import { AiUnavailable } from "./parts";
import { QuoteDraftTool } from "./quote-draft-tool";
import { ItineraryTool } from "./itinerary-tool";
import { Writer } from "./writer";
import { useCopilot } from "./copilot-context";

const TABS = [
  { id: "builder", label: "Quotation builder", icon: FileText, hint: "Customer request → structured quotation draft" },
  { id: "itinerary", label: "Itinerary", icon: CalendarDays, hint: "Personalised day-by-day plans" },
  { id: "writing", label: "Writing", icon: MessageSquareText, hint: "Messages in English, Hebrew & Arabic" },
] as const;

export function AiHub({ status, currency, quotes }: { status: AiStatus; currency: string; quotes: { id: string; title: string }[] }) {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("builder");
  const [quoteId, setQuoteId] = useState("");
  const copilot = useCopilot();

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0 space-y-4">
        {!status.available && <div data-tour="ai-unavailable"><AiUnavailable reason={status.reason ?? ""} code={status.reasonCode} canManage={status.canManage} /></div>}
        <div data-tour="ai-tabs" role="tablist" aria-label="AI tools" className="grid gap-2 sm:grid-cols-3">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={cn("flex items-start gap-3 rounded-xl border bg-card p-3 text-start transition-[border-color,box-shadow]", tab === t.id ? "border-primary/50 shadow-[0_0_0_3px_color-mix(in_srgb,var(--primary)_10%,transparent)]" : "hover:border-primary/30")}>
              <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", tab === t.id ? "bg-primary text-primary-foreground" : "bg-primary-soft text-primary")}><t.icon className="size-4" /></span>
              <span><span className="block text-[13.5px] font-semibold">{t.label}</span><span className="block text-[11.5px] text-muted-foreground">{t.hint}</span></span>
            </button>
          ))}
        </div>
        <Card data-tour="ai-workspace" className={cn(!status.available && "pointer-events-none opacity-60")} aria-disabled={!status.available}>
          <CardContent className="p-5 sm:p-6">
            {tab === "builder" && <QuoteDraftTool currency={currency} />}
            {tab === "itinerary" && <ItineraryTool quotes={quotes} />}
            {tab === "writing" && (
              <div className="space-y-4">
                <Field label="About quotation (optional)" hint="Facts like dates, travelers and price are read from the quotation — never typed by the AI.">
                  <Select value={quoteId} onChange={(e) => setQuoteId(e.target.value)}>
                    <option value="">No specific quotation</option>
                    {quotes.map((q) => <option key={q.id} value={q.id}>{q.title}</option>)}
                  </Select>
                </Field>
                <Writer key={quoteId} quoteId={quoteId || null} />
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <aside className="space-y-4">
        <Card data-tour="ai-status">
          <CardContent className="space-y-3 p-4">
            <p className="flex items-center gap-2 text-sm font-semibold"><Sparkles className="size-4 text-[#7c6cf0]" /> Status</p>
            <dl className="space-y-1.5 text-[13px]">
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Provider</dt><dd className="truncate">{status.providerLabel ?? "Not connected"}</dd></div>
              {status.model && <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Model</dt><dd className="truncate font-mono text-[12px]">{status.model}</dd></div>}
              {status.source && <div className="flex justify-between gap-2"><dt className="text-muted-foreground">Key</dt><dd>{status.source === "workspace" ? `Your workspace key ${status.keyHint ?? ""}` : "TripQuote platform key"}</dd></div>}
              <div className="flex justify-between gap-2"><dt className="text-muted-foreground">This month</dt><dd className="tabular-nums">{status.used.toLocaleString()} / {status.limit.toLocaleString()} requests</dd></div>
            </dl>
            {status.limit > 0 && <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-gradient-to-r from-[#7c6cf0] to-primary" style={{ width: `${Math.min(100, (status.used / status.limit) * 100)}%` }} /></div>}
            {status.canManage && <Button asChild variant="outline" size="sm" className="w-full"><Link href="/dashboard/ai/settings"><Settings2 className="size-3.5" /> AI settings & usage</Link></Button>}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-2 p-4 text-[13px]">
            <p className="font-semibold">Also in TripQuote AI</p>
            <Link href="/dashboard/ai/import" className="flex items-center gap-2 rounded-lg p-2 hover:bg-muted"><ScanLine className="size-4 text-primary" /> Smart import — screenshots & PDFs</Link>
            <button type="button" onClick={() => copilot.setOpen(true)} className="flex w-full items-center gap-2 rounded-lg p-2 text-start hover:bg-muted"><Sparkles className="size-4 text-primary" /> Copilot panel <kbd className="ms-auto rounded border bg-muted px-1 font-mono text-[10px]">Ctrl J</kbd></button>
            <p className="px-2 pt-1 text-[11.5px] leading-relaxed text-muted-foreground">Inside a quotation, open the Copilot to review it, draft the itinerary, check pricing or import confirmations — results are inserted as normal edits you can undo.</p>
          </CardContent>
        </Card>
        <p className="px-1 text-[11.5px] leading-relaxed text-muted-foreground">AI drafts are suggestions. TripQuote never lets AI set prices, confirm bookings, or send anything to customers on its own.</p>
      </aside>
    </div>
  );
}
