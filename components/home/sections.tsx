"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { LucideIcon } from "lucide-react";
import {
  ArrowRight, CalendarCheck2, CalendarDays, CheckCircle2, Clock3, Copy, CopyPlus, ExternalLink, FilePen, FilePlus2, FileText,
  Library, MessageSquareText, MoreHorizontal, Package, PartyPopper, Plane, PlaneLanding, User,
} from "lucide-react";
import { Menu, type MenuEntry } from "@/components/ui/menu";
import { Tooltip } from "@/components/dashboard/primitives";
import { cn } from "@/lib/utils";
import type { AgendaEvent } from "@/lib/dashboard/metrics";
import { hueFor, initialsOf, orderContinue, type ContinueItem, type ContinueType, type GlanceItem, type HomeStage } from "@/lib/home/model";
import type { ShortcutId } from "@/lib/home/prefs";
import { duplicateQuote } from "@/app/dashboard/quotes/actions";
import { SHORTCUTS, toneTile } from "./shortcuts";

/** Card with a quiet header (title, optional action) — the one surface style used on Home. */
export function Card({ title, icon: Icon, action, children, className, delay = 0, id, bodyClassName }: {
  title: string; icon?: LucideIcon; action?: React.ReactNode; children: React.ReactNode; className?: string; delay?: number; id: string; bodyClassName?: string;
}) {
  return (
    <section data-tour={id} aria-labelledby={id} className={cn("home-card min-w-0 animate-fade-up overflow-hidden motion-reduce:animate-none", className)} style={{ animationDelay: `${delay}ms` }}>
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-[var(--home-line)] px-4 py-2">
        <h2 id={id} className="flex items-center gap-2 text-[13.5px] font-semibold tracking-tight">{Icon && <Icon className="size-4 text-muted-foreground" />}{title}</h2>
        {action}
      </div>
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

const footLink = "inline-flex items-center gap-1 rounded text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

// ── Thumbnail: destination image or a calm tinted monogram ──────────
export function Thumb({ src, label, type, size = 40 }: { src: string | null; label: string; type: ContinueType; size?: number }) {
  const [broken, setBroken] = useState(false);
  const hue = hueFor(label);
  const round = type === "customer" ? "rounded-full" : "rounded-[10px]";
  if (src && !broken) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} className={cn("shrink-0 object-cover ring-1 ring-black/5 dark:ring-white/10", round)} style={{ width: size, height: size }} />;
  }
  return (
    <span aria-hidden className={cn("grid shrink-0 place-items-center text-[11.5px] font-semibold tracking-wide", round)}
      style={{ width: size, height: size, background: `linear-gradient(135deg, hsl(${hue} 70% 55% / 0.17), hsl(${(hue + 40) % 360} 70% 55% / 0.07))`, color: `hsl(${hue} 50% 45%)`, boxShadow: `inset 0 0 0 1px hsl(${hue} 60% 50% / 0.14)` }}>
      <span className="dark:brightness-[1.7]">{type === "package" ? <Package className="size-4" /> : initialsOf(label)}</span>
    </span>
  );
}

/** "46m ago", "4h ago", "3d ago", "12 Jan" — fits one short column. */
function shortAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 7 * 86_400) return `${Math.floor(s / 86_400)}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

const DOT: Record<ContinueItem["tone"], string> = {
  neutral: "bg-muted-foreground/50", info: "bg-primary", success: "bg-success", warn: "bg-amber-500", danger: "bg-danger",
};
const STATUS_TEXT: Record<ContinueItem["tone"], string> = {
  neutral: "text-muted-foreground", info: "text-primary", success: "text-success", warn: "text-amber-700 dark:text-amber-400", danger: "text-danger",
};
const TYPE_ICON: Record<ContinueType, LucideIcon> = { draft: FilePen, quote: FileText, package: Library, customer: User };

type Tab = "all" | "draft" | "quote" | "package" | "customer";
const TABS: { id: Tab; label: string }[] = [
  { id: "all", label: "All" }, { id: "draft", label: "Drafts" }, { id: "quote", label: "Quotations" }, { id: "package", label: "Packages" }, { id: "customer", label: "Customers" },
];

export function RecentWork({ items, stage, compact, delay }: { items: ContinueItem[]; stage: HomeStage; compact: boolean; delay?: number }) {
  const [tab, setTab] = useState<Tab>("all");
  const [expanded, setExpanded] = useState(false);
  const limit = compact ? 6 : 5;
  const counts = useMemo(() => Object.fromEntries(TABS.map((t) => [t.id, t.id === "all" ? items.length : items.filter((i) => i.type === t.id).length])) as Record<Tab, number>, [items]);
  const list = useMemo(() => {
    const ordered = orderContinue(items, stage);
    return tab === "all" ? ordered : ordered.filter((i) => i.type === tab);
  }, [items, stage, tab]);
  const shown = expanded ? list.slice(0, 12) : list.slice(0, limit);

  return (
    <Card id="home-recent" title="Recent work" icon={Clock3} delay={delay}
      action={items.length > 0 && (
        <div role="tablist" aria-label="Filter recent work" className="scroll-thin -me-1 flex max-w-full gap-0.5 overflow-x-auto rounded-lg bg-muted/70 p-0.5">
          {TABS.filter((t) => t.id === "all" || counts[t.id] > 0).map((t) => {
            const on = tab === t.id;
            return (
              <button key={t.id} type="button" role="tab" aria-selected={on} onClick={() => { setTab(t.id); setExpanded(false); }}
                className={cn("inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-2 text-[11.5px] transition-[background,color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  on ? "bg-card font-semibold text-foreground shadow-[0_1px_2px_rgba(16,24,40,0.08),0_0_0_1px_var(--home-line)]" : "text-muted-foreground hover:text-foreground")}>
                {t.label}
                <span className={cn("tabular-nums", on ? "text-primary" : "text-muted-foreground/70")}>{counts[t.id]}</span>
              </button>
            );
          })}
        </div>
      )}>
      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-6 py-9 text-center">
          <span className={cn("grid size-10 place-items-center rounded-xl [--tone:#3355d6] dark:[--tone:#8aa4ff]", toneTile)}><Clock3 className="size-5" /></span>
          <p className="text-sm font-semibold">Your recent work will appear here</p>
          <p className="max-w-xs text-[13px] text-muted-foreground">Drafts, quotations, saved packages and customers you open show up so you can pick up in one click.</p>
          <Link href="/dashboard/quotes/new" className="mt-1 inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-[13px] font-medium text-primary-foreground hover:bg-primary/90"><FilePlus2 className="size-3.5" /> Create your first quotation</Link>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-[var(--home-line)]">
            {shown.map((it, i) => <RecentRow key={it.key} it={it} compact={compact} index={i} />)}
            {shown.length === 0 && <li className="px-4 py-7 text-center text-[13px] text-muted-foreground">Nothing here yet.</li>}
          </ul>
          {list.length > limit && (
            <button type="button" onClick={() => setExpanded((e) => !e)} className="flex w-full items-center justify-center gap-1 border-t border-[var(--home-line)] py-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
              {expanded ? "Show less" : `Show ${Math.min(list.length, 12) - limit} more`}
            </button>
          )}
        </>
      )}
    </Card>
  );
}

function RecentRow({ it, compact, index }: { it: ContinueItem; compact: boolean; index: number }) {
  const router = useRouter();
  const TypeIcon = TYPE_ICON[it.type];
  const isQuote = it.type === "draft" || it.type === "quote";

  const menu: MenuEntry[] = isQuote
    ? [
        { label: it.type === "draft" ? "Resume editing" : "Open quotation", icon: FilePen, onSelect: () => router.push(it.href) },
        ...(it.publicPath ? [
          { label: "View customer page", icon: ExternalLink, onSelect: () => window.open(it.publicPath!, "_blank", "noopener") },
          { label: "Copy customer link", icon: Copy, onSelect: () => { void navigator.clipboard.writeText(`${window.location.origin}${it.publicPath}`).then(() => toast.success("Link copied"), () => toast.error("Couldn't copy the link")); } },
        ] : []),
        { label: "Duplicate", icon: CopyPlus, onSelect: async () => { const r = await duplicateQuote(it.id); if (r.ok) { toast.success("Duplicated — opening the copy"); router.push(`/dashboard/quotes/${r.id}`); } else toast.error(r.error); } },
        ...(it.customerId ? [{ type: "separator" as const }, { label: "Open customer", icon: User, onSelect: () => router.push(`/dashboard/customers/${it.customerId}`) }] : []),
      ]
    : it.type === "package"
      ? [
          { label: "Start a quotation from it", icon: FilePlus2, onSelect: () => router.push(it.href) },
          { label: "Open travel packages", icon: Library, onSelect: () => router.push(`/dashboard/packages?item=${it.id}`) },
        ]
      : [
          { label: "Open profile", icon: User, onSelect: () => router.push(it.href) },
          { label: `New quotation for ${it.title.split(" ")[0]}`, icon: FilePlus2, onSelect: () => router.push(`/dashboard/quotes/new?customer=${it.id}`) },
        ];

  return (
    <li className={cn("group relative flex animate-fade-up items-center gap-3 px-4 transition-colors duration-150 hover:bg-[color-mix(in_srgb,var(--primary)_3.5%,transparent)] has-[a:focus-visible]:bg-muted/50 motion-reduce:animate-none", compact ? "py-2" : "py-2.5")}
      style={{ animationDelay: `${240 + index * 30}ms` }}>
      {/* The whole row opens the item; the buttons on the right sit above this link. */}
      <Link href={it.href} prefetch={false} aria-label={`${it.action} ${it.title}`} className="absolute inset-0 focus-visible:outline-none" />
      <Thumb src={it.image} label={it.label} type={it.type} size={compact ? 34 : 40} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13.5px] font-medium tracking-tight">{it.title}</span>
        <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[12px] text-muted-foreground">
          <TypeIcon className="size-3 shrink-0" aria-hidden /><span className="truncate">{it.subtitle}</span>
        </span>
      </span>
      <span className={cn("hidden w-[124px] shrink-0 items-center gap-1.5 text-[11.5px] font-medium sm:flex", STATUS_TEXT[it.tone])}>
        <span className={cn("size-1.5 shrink-0 rounded-full", DOT[it.tone])} aria-hidden /><span className="truncate">{it.status}</span>
      </span>
      {/* Time, swapped for the resume action on hover — one column, no reserved gap. */}
      <span className="relative z-10 hidden h-7 w-[76px] shrink-0 items-center justify-end sm:flex">
        <span className="text-[11.5px] whitespace-nowrap text-muted-foreground tabular-nums transition-opacity duration-150 group-hover:opacity-0" title={new Date(it.at).toLocaleString()}>{shortAgo(it.at)}</span>
        <Link href={it.href} prefetch={false} tabIndex={-1} aria-hidden
          className="absolute inset-y-0 end-0 inline-flex items-center gap-1 rounded-md px-2 text-[12px] font-medium whitespace-nowrap text-primary opacity-0 transition-opacity duration-150 group-hover:opacity-100 hover:bg-primary-soft">
          {it.action}<ArrowRight className="size-3" />
        </Link>
      </span>
      <span className="relative z-10 flex shrink-0 items-center">
        <Menu label={`More actions for ${it.title}`} items={menu}
          trigger={({ ref, props, open }) => (
            <button ref={ref} type="button" {...props}
              className={cn("grid size-7 place-items-center rounded-md text-muted-foreground transition-[opacity,background,color] hover:bg-muted hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", open ? "bg-muted opacity-100" : "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100")}>
              <MoreHorizontal className="size-4" />
            </button>
          )} />
      </span>
    </li>
  );
}

// ── This week: compact agenda with a 7-day strip ─────────────────────
const KIND: Record<AgendaEvent["kind"], { icon: LucideIcon; dot: string; tile: string }> = {
  departure: { icon: Plane, dot: "bg-primary", tile: "[--tone:#3355d6] dark:[--tone:#8aa4ff]" },
  return: { icon: PlaneLanding, dot: "bg-sky-500", tile: "[--tone:#0284c7] dark:[--tone:#5cc4f5]" },
  expiry: { icon: Clock3, dot: "bg-amber-500", tile: "[--tone:#b45309] dark:[--tone:#fbbf24]" },
  follow_up: { icon: CalendarCheck2, dot: "bg-[#7c6cf0]", tile: "[--tone:#6d5ce6] dark:[--tone:#a99cff]" },
  payment: { icon: CalendarDays, dot: "bg-muted-foreground", tile: "[--tone:#62666f]" },
};

const localIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function AgendaCard({ events, today: serverToday, delay }: { events: AgendaEvent[]; today: string | null; delay?: number }) {
  const [today, setToday] = useState(serverToday);
  const [day, setDay] = useState<string | null>(null);
  useEffect(() => { setToday(localIso(new Date())); }, []);
  const days = useMemo(() => {
    if (!today) return [];
    const [y, m, d] = today.split("-").map(Number) as [number, number, number];
    return Array.from({ length: 7 }, (_, i) => { const x = new Date(y, m - 1, d + i); return { iso: localIso(x), dow: x.toLocaleDateString(undefined, { weekday: "short" }), num: x.getDate() }; });
  }, [today]);
  const byDay = useMemo(() => { const m = new Map<string, AgendaEvent[]>(); for (const e of events) m.set(e.date, [...(m.get(e.date) ?? []), e]); return m; }, [events]);
  const all = day ? events.filter((e) => e.date === day) : events;
  const list = all.slice(0, 4);
  const more = all.length - list.length;
  const when = (iso: string) => (iso === today ? "Today" : iso === days[1]?.iso ? "Tomorrow" : days.find((d) => d.iso === iso)?.dow ?? iso);

  return (
    <Card id="home-agenda" title="This week" icon={CalendarDays} delay={delay}
      action={<Link href="/dashboard/calendar" className={footLink}>Calendar <ArrowRight className="size-3" /></Link>}>
      {days.length > 0 ? (
        <div role="group" aria-label="Pick a day" className="grid grid-cols-7 gap-1 px-3 pt-3">
          {days.map((d, i) => {
            const evs = byDay.get(d.iso) ?? [];
            const on = day === d.iso;
            return (
              <Tooltip key={d.iso} content={evs.length ? `${evs.length} event${evs.length === 1 ? "" : "s"}` : "Nothing scheduled"} className="min-w-0">
                <button type="button" onClick={() => setDay(on ? null : d.iso)} aria-pressed={on} aria-label={`${d.dow} ${d.num}: ${evs.length} event${evs.length === 1 ? "" : "s"}`}
                  className={cn("flex w-full flex-col items-center gap-0.5 rounded-lg py-1.5 transition-[background,color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    on ? "bg-primary text-primary-foreground shadow-[0_4px_12px_-4px_color-mix(in_srgb,var(--primary)_60%,transparent)]" : i === 0 ? "bg-primary-soft text-primary" : "hover:bg-muted")}>
                  <span className={cn("text-[10px] font-medium uppercase", on ? "text-primary-foreground/80" : i === 0 ? "text-primary/80" : "text-muted-foreground")}>{d.dow.slice(0, 2)}</span>
                  <span className="text-[13px] font-semibold tabular-nums">{d.num}</span>
                  <span className="flex h-1.5 items-center gap-0.5" aria-hidden>
                    {[...new Set(evs.map((e) => e.kind))].slice(0, 3).map((k) => <span key={k} className={cn("size-1 rounded-full", on ? "bg-primary-foreground" : KIND[k].dot)} />)}
                  </span>
                </button>
              </Tooltip>
            );
          })}
        </div>
      ) : <div className="mx-3 mt-3 h-[52px] animate-pulse rounded-lg bg-muted" aria-hidden />}
      {list.length === 0 ? (
        <p className="flex items-center gap-2 px-4 py-3.5 text-[12.5px] text-muted-foreground">
          <CheckCircle2 className="size-4 shrink-0 text-success" />
          {day ? "Nothing scheduled that day." : "No departures, expiries or follow-ups in the next 7 days."}
        </p>
      ) : (
        <ul className="px-1.5 py-1.5">
          {list.map((e) => {
            const k = KIND[e.kind];
            return (
              <li key={e.id}>
                <Link href={e.href} prefetch={false} className="group flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none">
                  <span className={cn("grid size-7 shrink-0 place-items-center rounded-lg", toneTile, k.tile)}><k.icon className="size-3.5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] font-medium">{e.title}</span>
                    <span className="block truncate text-[11.5px] text-muted-foreground">{e.sub}</span>
                  </span>
                  <span className="shrink-0 text-[11px] font-medium text-muted-foreground">{when(e.date)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {more > 0 && <p className="border-t border-[var(--home-line)] px-4 py-1.5 text-[11.5px] text-muted-foreground">+{more} more in the <Link href="/dashboard/calendar" className="font-medium text-foreground hover:underline">calendar</Link></p>}
    </Card>
  );
}

// ── Reminders: only shown when something needs a decision ─────────────
const REMINDER_ICON: Record<GlanceItem["kind"], LucideIcon> = { changes: MessageSquareText, expiring: Clock3, follow_up: CalendarCheck2, departure: Plane, accepted: PartyPopper };
const REMINDER_TONE: Record<GlanceItem["tone"], string> = {
  danger: "[--tone:#c42840] dark:[--tone:#f87185]", warn: "[--tone:#b45309] dark:[--tone:#fbbf24]", info: "[--tone:#3355d6] dark:[--tone:#8aa4ff]", success: "[--tone:#0b7a4b] dark:[--tone:#3ecf8e]",
};

export function RemindersCard({ items, more, delay }: { items: GlanceItem[]; more: number; delay?: number }) {
  if (!items.length) return null;
  return (
    <Card id="home-reminders" title="Reminders" icon={MessageSquareText} delay={delay}
      action={<Link href="/dashboard#actions" className={footLink}>Action Center{more > 0 ? ` · ${more} more` : ""} <ArrowRight className="size-3" /></Link>}>
      <ul className="px-1.5 py-1.5">
        {items.map((g) => {
          const Icon = REMINDER_ICON[g.kind];
          return (
            <li key={g.key}>
              <Link href={g.href} prefetch={false} className="group flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none">
                <span className={cn("grid size-7 shrink-0 place-items-center rounded-lg", toneTile, REMINDER_TONE[g.tone])}><Icon className="size-3.5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-medium">{g.title}</span>
                  <span className="block truncate text-[11.5px] text-muted-foreground">{g.detail}</span>
                </span>
                <ArrowRight className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

// ── Pinned tools: shortcuts beyond the four cards ─────────────────────
export function PinnedTools({ ids, onAction, delay }: { ids: ShortcutId[]; onAction: (a: "attach" | "package" | "import") => void; delay?: number }) {
  if (!ids.length) return null;
  return (
    <Card id="home-tools" title="Pinned tools" delay={delay} bodyClassName="grid grid-cols-2 gap-1 p-1.5">
      {ids.map((id) => {
        const d = SHORTCUTS[id];
        const cls = cn("group flex items-center gap-2 rounded-lg px-2 py-1.5 text-start text-[12.5px] font-medium transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none", d.tone);
        const inner = <><span className={cn("grid size-6 shrink-0 place-items-center rounded-md", toneTile)}><d.icon className="size-3.5" /></span><span className="truncate">{d.label}</span></>;
        return d.href ? <Link key={id} href={d.href} title={d.hint} className={cls}>{inner}</Link> : <button key={id} type="button" title={d.hint} onClick={() => onAction(d.action!)} className={cls}>{inner}</button>;
      })}
    </Card>
  );
}
