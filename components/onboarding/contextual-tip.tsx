"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, Compass, Keyboard, Lightbulb, Megaphone, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { introFor, pendingAnnouncements } from "@/lib/onboarding/tips";
import { TOUR_BY_ID } from "@/lib/onboarding/tours";
import { useOnboarding } from "./provider";

/**
 * One small, dismissible card in the corner the first time someone opens a
 * feature — never on top of a tour or the setup assistant, never twice.
 */
export function ContextualTip() {
  const ob = useOnboarding();
  const path = usePathname();
  const [search, setSearch] = useState("");
  const [visible, setVisible] = useState(false);
  useEffect(() => setSearch(window.location.search), [path]);

  const intro = useMemo(() => introFor(path, search, ob.caps), [path, search, ob.caps]);

  // Opening a feature is real activity (feeds "Explore AI Assistant" on the checklist).
  useEffect(() => { if (intro) ob.markSeen(intro.feature); }, [intro, ob]);

  const announcement = useMemo(() => {
    if (path !== "/dashboard/home" && path !== "/dashboard") return null;
    return pendingAnnouncements({ startedAt: ob.state.startedAt, existingUser: ob.existingUser, dismissed: ob.state.tips })[0] ?? null;
  }, [path, ob.state.startedAt, ob.existingUser, ob.state.tips]);

  const tourDone = intro?.tour ? ob.state.tours[intro.tour]?.status === "completed" : false;
  const showIntro = intro && !ob.state.tips.includes(intro.id) && !tourDone;
  const item = ob.state.tipsOff ? null : showIntro ? intro : null;
  const busy = Boolean(ob.active) || ob.wizardOpen;
  const id = item?.id ?? announcement?.id ?? null;

  // A short delay so the page settles first; hidden immediately when a tour or the assistant opens.
  useEffect(() => {
    setVisible(false);
    if (!id || busy) return;
    const t = setTimeout(() => setVisible(true), 1100);
    return () => clearTimeout(t);
  }, [id, busy]);

  if (!visible || busy || !id) return null;

  const dismiss = () => { setVisible(false); ob.dismissTip(id); };

  return (
    <aside
      role="complementary"
      aria-label={item ? `About ${item.title}` : "What's new"}
      className="fixed end-4 bottom-24 z-[60] w-[min(340px,calc(100vw-2rem))] animate-[tour-in_260ms_cubic-bezier(0.2,0.7,0.2,1)] rounded-2xl border bg-card shadow-[0_18px_48px_-14px_rgba(0,0,0,0.35)] motion-reduce:animate-none lg:bottom-6"
    >
      <div className="flex items-start gap-3 p-4">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">{item ? <Lightbulb className="size-4" /> : <Megaphone className="size-4" />}</span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold tracking-[0.06em] text-primary uppercase">{item ? "Tip" : "What's new"}</p>
          <h2 className="mt-0.5 text-[14px] font-semibold tracking-tight">{item ? item.title : announcement!.title}</h2>
          <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">{item ? item.body : announcement!.body}</p>
          {item?.example && (
            <p className="mt-2 rounded-md border bg-muted/60 px-2.5 py-1.5 font-mono text-[11.5px] leading-snug text-foreground/80"><span className="sr-only">Example: </span>{item.example}</p>
          )}
          {item?.shortcut && <p className="mt-2 flex items-start gap-1.5 text-[11.5px] text-muted-foreground"><Keyboard className="mt-px size-3.5 shrink-0" />{item.shortcut}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {item?.tour && TOUR_BY_ID.has(item.tour) && (
              <Button size="sm" onClick={() => { dismiss(); ob.startTour(item.tour!); }}><Compass className="size-3.5" /> Show me around</Button>
            )}
            {item?.guide && <Button asChild size="sm" variant="ghost"><Link href={`/dashboard/support/learn/${item.guide}`} onClick={dismiss}><BookOpen className="size-3.5" /> Guide</Link></Button>}
            {!item && announcement && <Button asChild size="sm"><Link href={announcement.href} onClick={dismiss}>{announcement.cta}</Link></Button>}
            <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={dismiss}>Got it</Button>
          </div>
        </div>
        <button type="button" onClick={dismiss} aria-label="Dismiss tip" className="-me-1 -mt-1 grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X className="size-4" /></button>
      </div>
    </aside>
  );
}
