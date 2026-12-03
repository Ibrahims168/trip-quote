"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Search, X } from "lucide-react";
import { StatusBadge } from "@/components/app/bits";
import type { QuoteStatus } from "@/lib/quote-config";
import { cn } from "@/lib/utils";

interface Option { id: string; label: string; reference: string; customer: string | null; destination: string; total: string; status: QuoteStatus }

export function ComparePicker({ options, selected }: { options: Option[]; selected: string[] }) {
  const router = useRouter();
  const [picked, setPicked] = useState<string[]>(selected);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(selected.length < 2);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return options.filter((o) => !t || [o.label, o.reference, o.customer ?? "", o.destination].some((s) => s.toLowerCase().includes(t))).slice(0, 40);
  }, [options, q]);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= 3 ? p : [...p, id]));
  const apply = () => { router.push(`/dashboard/quotes/compare?ids=${picked.join(",")}`); setOpen(false); };
  const byId = new Map(options.map((o) => [o.id, o]));

  return (
    <section className="rounded-xl border bg-card" aria-label="Choose quotations">
      <div className="flex flex-wrap items-center gap-2 p-3">
        {picked.map((id) => (
          <span key={id} className="inline-flex h-7 items-center gap-1 rounded-full border bg-muted/50 ps-2.5 pe-1 text-xs font-medium">
            {byId.get(id)?.reference ?? "Quotation"} · <span className="max-w-[160px] truncate">{byId.get(id)?.label}</span>
            <button type="button" onClick={() => setPicked((p) => p.filter((x) => x !== id))} aria-label="Remove" className="grid size-5 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"><X className="size-3" /></button>
          </span>
        ))}
        {picked.length === 0 && <span className="text-xs text-muted-foreground">No quotations selected.</span>}
        <div className="ms-auto flex gap-2">
          <button type="button" onClick={() => setOpen(!open)} className="inline-flex h-8 items-center rounded-md border px-3 text-xs font-medium hover:bg-muted">{open ? "Hide list" : "Change selection"}</button>
          <button type="button" disabled={picked.length < 2 || picked.join() === selected.join()} onClick={apply} className="inline-flex h-8 items-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50">Compare {picked.length > 1 ? picked.length : ""}</button>
        </div>
      </div>
      {open && (
        <div className="border-t">
          <label className="relative block border-b">
            <span className="sr-only">Search quotations</span>
            <Search className="pointer-events-none absolute start-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by customer, destination or reference…" className="h-9 w-full bg-transparent ps-8 pe-3 text-[13px] outline-none" />
          </label>
          <ul className="scroll-thin max-h-[300px] divide-y overflow-y-auto">
            {list.map((o) => {
              const on = picked.includes(o.id);
              const full = !on && picked.length >= 3;
              return (
                <li key={o.id}>
                  <button type="button" role="checkbox" aria-checked={on} disabled={full} onClick={() => toggle(o.id)} className={cn("flex w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-muted/50 disabled:opacity-40", on && "bg-primary-soft/40")}>
                    <span className={cn("grid size-4 shrink-0 place-items-center rounded border", on && "border-primary bg-primary text-primary-foreground")}>{on && <Check className="size-3" />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium">{o.label}</span>
                      <span className="block truncate text-xs text-muted-foreground">{o.reference} · {o.customer ?? "No customer"}{o.destination ? ` · ${o.destination}` : ""}</span>
                    </span>
                    <StatusBadge status={o.status} />
                    <span className="w-24 text-end text-[13px] tabular-nums">{o.total}</span>
                  </button>
                </li>
              );
            })}
            {list.length === 0 && <li className="px-3 py-6 text-center text-xs text-muted-foreground">No quotations match.</li>}
          </ul>
        </div>
      )}
    </section>
  );
}
