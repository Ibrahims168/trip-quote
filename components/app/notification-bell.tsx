"use client";
import { RelativeTime } from "@/components/ui/relative-time";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bell, CreditCard, FileText, LifeBuoy, Megaphone } from "lucide-react";
import { listNotifications, markNotificationsRead } from "@/app/dashboard/billing/actions";
import { cn } from "@/lib/utils";

type N = Awaited<ReturnType<typeof listNotifications>>[number];
const ICON = { billing: CreditCard, support: LifeBuoy, quotation: FileText, system: Megaphone } as const;

/** In-app notification center (billing, support…). Refreshes every minute while the tab is visible. */
export function NotificationBell() {
  const [items, setItems] = useState<N[]>([]);
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, bottom: 0 });

  const load = useCallback(() => { listNotifications().then(setItems).catch(() => {}); }, []);
  useEffect(() => {
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 60_000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const r = btn.current?.getBoundingClientRect();
    if (r) setPos({ left: Math.min(r.left, window.innerWidth - 348), bottom: window.innerHeight - r.top + 8 });
    const close = (e: MouseEvent) => { if (!panel.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); btn.current?.focus(); } };
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("mousedown", close); window.removeEventListener("keydown", esc); };
  }, [open]);

  const unread = items.filter((n) => !n.read_at).length;
  const toggle = () => {
    setOpen((o) => !o);
    if (!open && unread) {
      void markNotificationsRead();
      setTimeout(() => setItems((l) => l.map((n) => ({ ...n, read_at: n.read_at ?? new Date().toISOString() }))), 1500);
    }
  };

  return (
    <>
      <button ref={btn} type="button" onClick={toggle} aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} aria-expanded={open} aria-haspopup="dialog" className="relative grid size-9 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
        <Bell className="size-4" />
        {unread > 0 && <span className="absolute end-1 top-1 grid min-w-4 place-items-center rounded-full bg-primary px-1 text-[9px] font-bold text-white" aria-hidden>{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && createPortal(
        <div ref={panel} role="dialog" aria-label="Notifications" className="fixed z-[70] w-[340px] max-w-[calc(100vw-16px)] animate-[dialog-in_120ms_ease-out] overflow-hidden rounded-xl border bg-card shadow-2xl" style={{ left: Math.max(8, pos.left), bottom: pos.bottom }}>
          <div className="flex items-center justify-between border-b px-4 py-2.5"><p className="text-sm font-semibold">Notifications</p><Link href="/dashboard/billing" onClick={() => setOpen(false)} className="text-xs text-muted-foreground hover:text-foreground">Billing</Link></div>
          {items.length === 0 ? <p className="px-4 py-8 text-center text-sm text-muted-foreground">You&apos;re all caught up.</p> : (
            <ul className="scroll-thin max-h-[360px] divide-y overflow-y-auto">
              {items.map((n) => {
                const Icon = ICON[n.kind as keyof typeof ICON] ?? Bell;
                const body = (
                  <div className="flex gap-3 px-4 py-3 text-sm hover:bg-muted/50">
                    <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"><Icon className="size-3.5" /></span>
                    <div className="min-w-0 flex-1"><p className={cn("truncate", !n.read_at && "font-semibold")}>{n.title}</p>{n.body && <p className="line-clamp-2 text-xs text-muted-foreground">{n.body}</p>}<p className="mt-0.5 text-[11px] text-muted-foreground"><RelativeTime iso={n.created_at} /></p></div>
                    {!n.read_at && <span className="mt-2 size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}
                  </div>
                );
                return <li key={n.id}>{n.link ? <Link href={n.link} onClick={() => setOpen(false)}>{body}</Link> : body}</li>;
              })}
            </ul>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}
