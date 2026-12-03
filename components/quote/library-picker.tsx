"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Clock, Loader2, Search, Star } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { LIBRARY_KINDS, LIBRARY_ORDER, searchLibrary, type LibraryItem, type LibraryKind } from "@/lib/library";
import { listLibrary, markLibraryUsed } from "@/app/dashboard/library/actions";
import { formatMoney } from "@/lib/currency";
import { cn } from "@/lib/utils";

type Tab = "all" | "favorites" | "recent" | LibraryKind;

export function LibraryPicker({ open, onClose, onInsert, currency, kinds }: {
  open: boolean;
  onClose: () => void;
  onInsert: (item: LibraryItem) => void;
  currency: string;
  /** Restrict to these kinds (e.g. only policies). */
  kinds?: LibraryKind[];
}) {
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [error, setError] = useState("");
  const [term, setTerm] = useState("");
  const [tab, setTab] = useState<Tab>("all");
  const [cursor, setCursor] = useState(0);

  useEffect(() => {
    if (!open) return;
    setTerm("");
    setCursor(0);
    setTab(kinds?.length === 1 ? kinds[0]! : "all");
    listLibrary().then((r) => {
      if (r.ok) setItems(r.items);
      else setError(r.error);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, kinds?.join(",")]);

  const available = useMemo(() => (items ?? []).filter((i) => !kinds || kinds.includes(i.kind)), [items, kinds]);
  const results = useMemo(() => {
    let list = available;
    if (tab === "favorites") list = list.filter((i) => i.favorite);
    else if (tab === "recent") list = list.filter((i) => i.last_used_at).sort((a, b) => (b.last_used_at ?? "").localeCompare(a.last_used_at ?? "")).slice(0, 12);
    else if (tab !== "all") list = list.filter((i) => i.kind === tab);
    return searchLibrary(list, term).slice(0, 60);
  }, [available, tab, term]);

  const kindTabs = LIBRARY_ORDER.filter((k) => available.some((i) => i.kind === k));

  function choose(item: LibraryItem) {
    onInsert(item);
    void markLibraryUsed(item.id);
    onClose();
  }

  return (
    <Dialog open={open} onClose={onClose} title="Insert from library" description="Click an item to add it to this quotation." wide>
      <div className="relative">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          autoFocus
          value={term}
          onChange={(e) => { setTerm(e.target.value); setCursor(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setCursor((c) => Math.min(results.length - 1, c + 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setCursor((c) => Math.max(0, c - 1)); }
            if (e.key === "Enter" && results[cursor]) { e.preventDefault(); choose(results[cursor]!); }
          }}
          placeholder="Search hotels, transfers, policies…"
          className="h-10 w-full rounded-lg border bg-muted/50 ps-9 pe-3 text-sm outline-none focus:border-primary focus:bg-card"
          aria-label="Search the library"
        />
      </div>

      {!kinds && (
        <div className="scroll-thin -mx-1 mt-3 flex gap-1 overflow-x-auto px-1 pb-1">
          {([["all", "All"], ["favorites", "Favorites"], ["recent", "Recent"]] as const).map(([k, label]) => (
            <TabButton key={k} active={tab === k} onClick={() => setTab(k)}>
              {k === "favorites" && <Star className="size-3" />}{k === "recent" && <Clock className="size-3" />}{label}
            </TabButton>
          ))}
          {kindTabs.map((k) => <TabButton key={k} active={tab === k} onClick={() => setTab(k)}>{LIBRARY_KINDS[k].plural}</TabButton>)}
        </div>
      )}

      <div className="mt-3 min-h-[200px]">
        {items === null && !error && <p className="flex items-center gap-2 py-10 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading your library…</p>}
        {error && <p className="rounded-md bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
        {items !== null && !results.length && (
          <div className="py-10 text-center text-sm text-muted-foreground">
            {available.length ? "Nothing matches your search." : "Your library is empty."}
            <p className="mt-1"><Link href="/dashboard/library" className="font-medium text-primary hover:underline">Add hotels, transfers and policies</Link> — or save any service from a quotation.</p>
          </div>
        )}
        <ul className="space-y-1" role="listbox" aria-label="Library items">
          {results.map((it, i) => {
            const k = LIBRARY_KINDS[it.kind];
            const price = k.shape === "service" ? Number((it.data as { unit_price?: number }).unit_price ?? 0) : 0;
            return (
              <li key={it.id} role="option" aria-selected={i === cursor}>
                <button
                  type="button"
                  onMouseEnter={() => setCursor(i)}
                  onClick={() => choose(it)}
                  className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-start transition-colors", i === cursor ? "bg-muted" : "hover:bg-muted/60")}
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-md border bg-card text-muted-foreground"><k.icon className="size-4" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 truncate text-sm font-medium">{it.title}{it.favorite && <Star className="size-3 fill-amber-400 text-amber-400" />}</span>
                    <span className="block truncate text-xs text-muted-foreground">{k.label}{it.summary ? ` · ${it.summary}` : ""}</span>
                  </span>
                  {price > 0 && <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{formatMoney(price, currency)}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </Dialog>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={cn("inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-medium transition-colors", active ? "bg-foreground text-background" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
      {children}
    </button>
  );
}
