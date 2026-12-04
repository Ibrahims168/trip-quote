"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { AlarmClock, ArrowRight, Columns3, Copy, Eye, Filter, Mail, Rows3 } from "lucide-react";
import { Drawer } from "@/components/ui/drawer";
import { addFollowUp } from "@/app/dashboard/quotes/workspace-actions";
import { appUrl, timeAgo } from "@/lib/utils";
import { cn } from "@/lib/utils";
import { formatMoney } from "@/lib/currency";
import type { StageCard, StageData, StageId } from "@/lib/dashboard/metrics";
import { HeaderButton, Pills, WidgetCard } from "./frame";
import { Tooltip } from "./primitives";

const DOT: Record<StageId, string> = {
  draft: "bg-slate-400", not_opened: "bg-blue-500", opened: "bg-violet-500", accepted: "bg-emerald-500", rejected: "bg-rose-500", expired: "bg-amber-500",
};

type Data = { stages: StageData[]; total: number; sent: number };

function days(d: number | null) {
  if (d === null) return "—";
  if (d < 1) return `${Math.max(1, Math.round(d * 24))}h`;
  return `${d < 10 ? d.toFixed(1) : Math.round(d)}d`;
}

function Value({ s, currency, fxDate }: { s: StageData; currency: string; fxDate: string | null }) {
  const entries = Object.entries(s.byCurrency).filter(([, v]) => v);
  if (!entries.length) return <span className="text-muted-foreground">—</span>;
  const multi = entries.length > 1;
  const main = <span className="tabular-nums">{multi && s.unconverted.length < entries.length ? "≈ " : ""}{formatMoney(s.value, currency)}</span>;
  if (!multi && entries[0]![0] !== currency) return <span className="tabular-nums">{formatMoney(entries[0]![1], entries[0]![0])}</span>;
  if (!multi) return main;
  return (
    <Tooltip content={
      <div className="tabular-nums">
        <p className="mb-1 font-medium">{s.label} · by currency</p>
        {entries.map(([c, v]) => <p key={c} className="flex justify-between gap-4"><span className="text-muted-foreground">{c}{s.unconverted.includes(c) ? " · not converted" : ""}</span>{formatMoney(v, c)}</p>)}
        <p className="mt-1 text-muted-foreground">{s.unconverted.length ? `${s.unconverted.join(", ")} not included in the ${currency} total.` : `Converted to ${currency} at ECB rates${fxDate ? ` of ${fxDate}` : ""}.`}</p>
      </div>
    }>
      <span tabIndex={0} className="cursor-help underline decoration-dotted underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring">{main}{s.unconverted.length > 0 && <span className="text-muted-foreground"> +{s.unconverted.length}</span>}</span>
    </Tooltip>
  );
}

export function Pipeline({ data, currency, fxDate, rangeLabel }: { data: { range: Data; all: Data }; currency: string; fxDate: string | null; rangeLabel: string }) {
  const [scope, setScope] = useState<"range" | "all">("range");
  const [view, setView] = useState<"funnel" | "board">("funnel");
  const d = data[scope];
  const max = Math.max(1, ...d.stages.map((s) => s.count));
  const accepted = d.stages.find((s) => s.id === "accepted")!;
  const [openStage, setOpenStage] = useState<StageId | null>(null);
  const drawerStage = openStage ? d.stages.find((s) => s.id === openStage) ?? null : null;

  return (
    <WidgetCard
      title="Sales pipeline"
      icon={Filter}
      labelledBy="w-pipeline"
      actions={
        <>
          <Pills label="Period" value={scope} onChange={setScope} options={[{ value: "range", label: rangeLabel.replace(/^Last /, "") }, { value: "all", label: "All time" }]} />
          <span className="mx-0.5 h-4 w-px bg-border" aria-hidden />
          <HeaderButton onClick={() => setView("funnel")} active={view === "funnel"} aria-pressed={view === "funnel"} aria-label="Funnel view" title="Funnel view"><Rows3 className="size-3.5" /></HeaderButton>
          <HeaderButton onClick={() => setView("board")} active={view === "board"} aria-pressed={view === "board"} aria-label="Board view" title="Board view"><Columns3 className="size-3.5" /></HeaderButton>
        </>
      }
      footer={
        <p className="truncate text-xs text-muted-foreground">
          {d.total} quotation{d.total === 1 ? "" : "s"}{scope === "range" ? " created in this period" : ""} · <b className="font-medium text-foreground">{accepted.pct === null ? "—" : `${accepted.pct.toFixed(0)}%`}</b> of sent accepted
        </p>
      }
    >
      {d.total === 0 ? (
        <p className="px-[var(--pad)] py-8 text-center text-sm text-muted-foreground">{scope === "range" ? "No quotations created in this period." : "No quotations yet."}</p>
      ) : view === "funnel" ? (
        <ul className="animate-[tip-in_160ms_ease-out] p-1.5">
          {d.stages.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => setOpenStage(s.id)} aria-haspopup="dialog" className="group grid w-full grid-cols-[minmax(84px,auto)_1fr_auto] items-center gap-x-3 gap-y-0.5 rounded-lg px-2.5 py-1.5 text-start transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring @lg:grid-cols-[110px_1fr_auto_auto]">
                <span className="flex items-center gap-2 whitespace-nowrap text-[13px]"><span className={cn("size-2 rounded-full", DOT[s.id])} aria-hidden />{s.label}</span>
                <span className="relative h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <span className="absolute inset-y-0 start-0 rounded-full bg-foreground/60 transition-[width,background] duration-500 group-hover:bg-primary" style={{ width: `${(s.count / max) * 100}%` }} />
                </span>
                <span className="text-end text-[13px] font-semibold tabular-nums">{s.count}</span>
                <span className="col-span-3 flex flex-wrap items-center gap-x-2 ps-4 text-[11px] text-muted-foreground @lg:col-span-1 @lg:w-[150px] @lg:justify-end @lg:ps-0">
                  <Value s={s} currency={currency} fxDate={fxDate} />
                  {s.pct !== null && <span title={s.pctLabel} className="tabular-nums">· {s.pct.toFixed(0)}% <span className="hidden @lg:inline">{s.pctLabel}</span></span>}
                  {s.avgDays !== null && <span title={`Average ${s.avgLabel}`} className="tabular-nums @lg:hidden">· {days(s.avgDays)} {s.avgLabel}</span>}
                </span>
              </button>
            </li>
          ))}
          <li className="hidden px-2.5 pt-1.5 pb-1 @lg:block">
            <p className="flex flex-wrap gap-x-3 text-[11px] text-muted-foreground">
              {d.stages.filter((s) => s.avgDays !== null).map((s) => <span key={s.id} className="tabular-nums"><b className="font-medium text-foreground">{days(s.avgDays)}</b> {s.avgLabel}</span>)}
            </p>
          </li>
        </ul>
      ) : (
        <div className="scroll-thin flex animate-[tip-in_160ms_ease-out] gap-2 overflow-x-auto p-2">
          {d.stages.map((s) => (
            <div key={s.id} className="flex w-[168px] shrink-0 flex-col rounded-lg bg-muted/50 p-1.5">
              <button type="button" onClick={() => setOpenStage(s.id)} className="flex items-center justify-between gap-2 rounded-md px-1.5 py-1 text-start hover:bg-muted">
                <span className="flex items-center gap-1.5 text-xs font-medium"><span className={cn("size-2 rounded-full", DOT[s.id])} aria-hidden />{s.label}</span>
                <span className="text-xs tabular-nums text-muted-foreground">{s.count}</span>
              </button>
              <p className="px-1.5 pb-1 text-[11px] text-muted-foreground"><Value s={s} currency={currency} fxDate={fxDate} /></p>
              <div className="space-y-1">
                {s.cards.slice(0, 4).map((c) => (
                  <Link key={c.id} href={`/dashboard/quotes/${c.id}`} className="block rounded-md border bg-card px-2 py-1.5 transition-[border-color,transform] hover:-translate-y-px hover:border-foreground/20 motion-reduce:hover:translate-y-0">
                    <p className="truncate text-xs font-medium">{c.title}</p>
                    <p className="flex justify-between gap-2 text-[11px] text-muted-foreground"><span className="truncate">{c.customer ?? c.reference}</span><span className="shrink-0 tabular-nums">{formatMoney(c.total, c.currency)}</span></p>
                  </Link>
                ))}
                {s.count > 4 && <button type="button" onClick={() => setOpenStage(s.id)} className="block px-1.5 py-0.5 text-[11px] text-muted-foreground hover:text-foreground">+ {s.count - 4} more</button>}
                {s.count === 0 && <p className="px-1.5 py-2 text-center text-[11px] text-muted-foreground">Empty</p>}
              </div>
            </div>
          ))}
        </div>
      )}
      <StageDrawer stage={drawerStage} currency={currency} fxDate={fxDate} onClose={() => setOpenStage(null)} />
    </WidgetCard>
  );
}

const STAGE_HINT: Record<StageId, string> = {
  draft: "Not sent yet. Finish and send them to start the clock.",
  not_opened: "Sent, but the customer hasn't opened the link yet.",
  opened: "The customer opened it and hasn't decided yet — the best moment to follow up.",
  accepted: "Accepted by the customer. Confirm the booking with suppliers.",
  rejected: "Declined by the customer.",
  expired: "Validity passed without an answer. Extend and resend if still relevant.",
};

function StageDrawer({ stage, currency, fxDate, onClose }: { stage: StageData | null; currency: string; fxDate: string | null; onClose: () => void }) {
  const [sort, setSort] = useState<"recent" | "value" | "age">("recent");
  if (!stage) return <Drawer open={false} onClose={onClose} title="">{null}</Drawer>;
  const cards = [...stage.cards].sort((a, b) => (sort === "value" ? b.total - a.total : sort === "age" ? a.since.localeCompare(b.since) : 0));
  return (
    <Drawer
      open
      onClose={onClose}
      title={<span className="flex items-center gap-2"><span className={cn("size-2.5 rounded-full", DOT[stage.id])} aria-hidden />{stage.label} · {stage.count}</span>}
      description={STAGE_HINT[stage.id]}
      footer={<Link href={stage.href} className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">Open all in Quotations <ArrowRight className="size-3.5" /></Link>}
    >
      <div className="mb-3 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border p-2"><p className="text-[11px] text-muted-foreground">Value</p><p className="text-sm font-semibold"><Value s={stage} currency={currency} fxDate={fxDate} /></p></div>
        <div className="rounded-lg border p-2"><p className="text-[11px] text-muted-foreground">{stage.pctLabel || "Share"}</p><p className="text-sm font-semibold tabular-nums">{stage.pct === null ? "—" : `${stage.pct.toFixed(0)}%`}</p></div>
        <div className="rounded-lg border p-2"><p className="text-[11px] text-muted-foreground">Avg {stage.avgLabel || "time"}</p><p className="text-sm font-semibold tabular-nums">{days(stage.avgDays)}</p></div>
      </div>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs text-muted-foreground">{stage.count > cards.length ? `Showing the ${cards.length} most recent of ${stage.count}` : `${cards.length} quotation${cards.length === 1 ? "" : "s"}`}</p>
        <Pills label="Sort" value={sort} onChange={setSort} options={[{ value: "recent", label: "Recent" }, { value: "value", label: "Value" }, { value: "age", label: "Longest here" }]} />
      </div>
      {cards.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">No quotations in this stage.</p> : (
        <ul className="divide-y rounded-lg border">
          {cards.map((c) => <StageRow key={c.id} c={c} stage={stage.id} />)}
        </ul>
      )}
    </Drawer>
  );
}

function StageRow({ c, stage }: { c: StageCard; stage: StageId }) {
  const [pending, start] = useTransition();
  const live = stage === "not_opened" || stage === "opened" || stage === "accepted" || stage === "expired";
  const remind = () => start(async () => {
    const due = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    const r = await addFollowUp({ quote_id: c.id, due_date: due, note: `Follow up: ${c.title}` });
    if (r.ok) toast.success("Follow-up reminder set for in 2 days"); else toast.error(r.error);
  });
  return (
    <li className={cn("flex items-start gap-3 px-3 py-2.5", pending && "opacity-60")}>
      <div className="min-w-0 flex-1">
        <Link href={`/dashboard/quotes/${c.id}`} className="block truncate text-[13px] font-medium hover:underline">{c.title}</Link>
        <p className="truncate text-xs text-muted-foreground">{[c.reference, c.customer ?? "No customer", c.destination].filter(Boolean).join(" · ")}</p>
        <p className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] text-muted-foreground">
          <span>In this stage {timeAgo(c.since).replace(/ ago$/, "")}</span>
          {c.views > 0 && <span className="inline-flex items-center gap-0.5"><Eye className="size-3" /> {c.views}</span>}
          {c.validUntil && (stage === "opened" || stage === "not_opened") && <span>valid until {c.validUntil}</span>}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <span className="text-[13px] font-semibold tabular-nums">{formatMoney(c.total, c.currency)}</span>
        <div className="flex items-center gap-0.5">
          {live && stage !== "accepted" && <button type="button" onClick={remind} disabled={pending} title="Remind me in 2 days" aria-label="Set a follow-up reminder" className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"><AlarmClock className="size-3.5" /></button>}
          {stage !== "draft" && <button type="button" onClick={async () => { await navigator.clipboard.writeText(appUrl(`/q/${c.publicToken}`)); toast.success("Customer link copied"); }} title="Copy customer link" aria-label="Copy customer link" className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"><Copy className="size-3.5" /></button>}
          {c.email && stage !== "draft" && <a href={`mailto:${c.email}?subject=${encodeURIComponent(c.title)}`} title="Email the customer" aria-label="Email the customer" className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"><Mail className="size-3.5" /></a>}
          <Link href={`/dashboard/quotes/${c.id}`} className="inline-flex h-7 items-center rounded-md bg-foreground px-2 text-xs font-medium text-background hover:bg-foreground/85">Open</Link>
        </div>
      </div>
    </li>
  );
}
