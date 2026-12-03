"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { CheckCircle2, ClipboardPaste, Eye, Inbox, Sparkles, TrendingUp } from "lucide-react";
import { DemoControls } from "./controls";
import { BrowserFrame, Cursor, Stage, STAGE_H, STAGE_W, type CursorState } from "./stage";
import { BASE_STATE, Screen, type DemoState } from "./screens";
import { AI_DAYS, DEMO_LINES, PASTE_FIELDS, SUPPLIER_MESSAGE } from "./demo-data";
import { STEPS } from "./steps";
import { cn } from "@/lib/utils";

/* ────────────────────────────────────────────────────────────────────
 * Scripted product walkthrough. Each step is an async script that moves
 * the cursor to real elements on the stage ([data-demo] or a selector),
 * clicks, types and updates the fictional demo state. A follow-camera
 * zooms in on small actions and contextual cards float beside the product.
 * Isolated: nothing is saved, sent, tracked or requested from a server.
 * ──────────────────────────────────────────────────────────────────── */

class Cancelled extends Error {}

interface FloatNote { id: string; icon: LucideIcon; title: string; body: string; top: string; tone?: "success" | "primary" | "ai" }

interface Api {
  set: (patch: Partial<DemoState>) => void;
  get: () => DemoState;
  wait: (ms: number) => Promise<void>;
  move: (target: string, opts?: { dx?: number; dy?: number }) => Promise<void>;
  click: (target: string, opts?: { dx?: number; dy?: number }) => Promise<void>;
  type: (text: string, onText: (t: string) => void, speed?: number) => Promise<void>;
  camera: (target: string | null, zoom?: number) => Promise<void>;
  note: (n: FloatNote, ms?: number) => void;
}

interface Scene { ms: number; enter: Partial<DemoState>; end: Partial<DemoState>; run: (a: Api) => Promise<void> }

const chip = (group: string, label: string) => `[data-demo="${group}"] [role=radio]::${label}`;

const SCENES: Scene[] = [
  { // 1 · workspace
    ms: 2200, enter: { screen: "dashboard", track: 0 }, end: {},
    run: async (a) => {
      a.note({ id: "enquiry", icon: Inbox, title: "New customer enquiry", body: "Emma Clarke · Thailand · 2 travelers · 7 nights", top: "14%", tone: "primary" }, 3200);
      await a.wait(1600);
    },
  },
  { // 2 · move to New quotation
    ms: 1300, enter: {}, end: {},
    run: async (a) => { await a.move("new", { dx: 10, dy: 4 }); await a.wait(500); },
  },
  { // 3 · click
    ms: 1300, enter: { screen: "dashboard" }, end: { screen: "builder", tab: "details" },
    run: async (a) => { await a.click("new"); await a.wait(200); a.set({ screen: "builder", tab: "details" }); await a.wait(700); },
  },
  { // 4 · customer
    ms: 3200, enter: { screen: "builder", tab: "details" }, end: { custOpen: false, custQuery: "Emm", customer: "Emma Clarke" },
    run: async (a) => {
      await a.camera("cust", 1.16);
      await a.click("cust", { dx: -150 });
      a.set({ custOpen: true });
      await a.type("Emm", (t) => a.set({ custQuery: t }), 140);
      await a.wait(300);
      await a.click("cust-0", { dx: -120 });
      a.set({ customer: "Emma Clarke", custOpen: false });
      await a.wait(450);
    },
  },
  { // 5 · destination & dates
    ms: 4200, enter: {}, end: { dest: "Bangkok, Thailand", nights: 7, travelers: "couple" },
    run: async (a) => {
      await a.camera("dest", 1.14);
      await a.click("dest", { dx: -130 });
      await a.type("Bangkok, Thailand", (t) => a.set({ dest: t }), 55);
      await a.click(chip("nights", "7 nights"));
      a.set({ nights: 7 });
      await a.click(chip("travelers", "Couple"));
      a.set({ travelers: "couple" });
      await a.wait(350);
      await a.camera(null);
    },
  },
  { // 6 · Smart Paste
    ms: 4800, enter: {}, end: { pasteOpen: false, pasteText: SUPPLIER_MESSAGE, pasteRows: PASTE_FIELDS.length, pasteDone: true, lines: 2 },
    run: async (a) => {
      await a.click("paste-btn");
      a.set({ pasteOpen: true });
      await a.wait(400);
      a.set({ pasteText: SUPPLIER_MESSAGE }); // pasted, not typed
      await a.wait(500);
      await a.click("extract");
      for (let i = 1; i <= PASTE_FIELDS.length; i++) { a.set({ pasteRows: i }); await a.wait(110); }
      a.note({ id: "extracted", icon: ClipboardPaste, title: "Smart Paste", body: `${PASTE_FIELDS.length} fields found — nothing guessed`, top: "40%", tone: "success" }, 2200);
      await a.click("apply");
      a.set({ pasteDone: true, lines: 2 });
      await a.wait(450);
      a.set({ pasteOpen: false });
      await a.wait(300);
    },
  },
  { // 7 · AI organize
    ms: 4400, enter: { tab: "details" }, end: { tab: "itinerary", ai: "done", aiDays: AI_DAYS.length },
    run: async (a) => {
      await a.click("tab-itinerary");
      a.set({ tab: "itinerary" });
      await a.wait(300);
      await a.click("ai-btn");
      a.set({ ai: "thinking" });
      await a.wait(1300);
      a.set({ ai: "done" });
      for (let i = 1; i <= AI_DAYS.length; i++) { a.set({ aiDays: i }); await a.wait(140); }
      a.note({ id: "ai", icon: Sparkles, title: "Itinerary drafted", body: "8 days from your notes — review before sending", top: "30%", tone: "ai" }, 2200);
      await a.wait(600);
    },
  },
  { // 8 · services
    ms: 4200, enter: { tab: "itinerary" }, end: { tab: "services", lines: DEMO_LINES.length, addOpen: false },
    run: async (a) => {
      await a.click("tab-services");
      a.set({ tab: "services" });
      await a.wait(350);
      await a.click("add");
      a.set({ addOpen: true });
      await a.wait(250);
      await a.click("add-flight", { dx: -60 });
      a.set({ addOpen: false, lines: 3 });
      await a.wait(350);
      await a.click("add");
      a.set({ addOpen: true });
      await a.wait(250);
      await a.click("add-activity", { dx: -60 });
      a.set({ addOpen: false, lines: 4 });
      await a.wait(500);
    },
  },
  { // 9 · pricing
    ms: 3400, enter: { tab: "services" }, end: { markup: 20 },
    run: async (a) => {
      await a.camera("pricing", 1.15);
      await a.click(chip("markup", "15%"));
      a.set({ markup: 15 });
      await a.wait(600);
      await a.click(chip("markup", "20%"));
      a.set({ markup: 20 });
      a.note({ id: "profit", icon: TrendingUp, title: "Profit calculated", body: "Price, profit and margin — private to your agency", top: "56%", tone: "primary" }, 2200);
      await a.wait(800);
      await a.camera(null);
    },
  },
  { // 10 · generate
    ms: 2800, enter: {}, end: { generating: "idle", screen: "preview", device: "desktop", custScroll: 0 },
    run: async (a) => {
      await a.click("generate");
      a.set({ generating: "working" });
      await a.wait(1100);
      a.set({ generating: "done" });
      await a.wait(650);
      a.set({ generating: "idle", screen: "preview", device: "desktop", custScroll: 0 });
      await a.wait(300);
    },
  },
  { // 11 · preview
    ms: 4600, enter: { screen: "preview" }, end: { device: "mobile", custScroll: 520 },
    run: async (a) => {
      await a.wait(500);
      a.set({ custScroll: 560 });
      await a.wait(1100);
      a.set({ custScroll: 1150 });
      await a.wait(900);
      await a.click("device-mobile");
      a.set({ device: "mobile", custScroll: 0 });
      await a.wait(700);
      a.set({ custScroll: 520 });
      await a.wait(900);
    },
  },
  { // 12 · share
    ms: 3600, enter: { screen: "preview", device: "mobile", share: "closed" }, end: { share: "closed" },
    run: async (a) => {
      await a.click("share-btn");
      a.set({ share: "open" });
      await a.wait(500);
      await a.click("wa");
      a.set({ share: "whatsapp" });
      await a.wait(700);
      await a.click("wa-send");
      a.set({ share: "sent" });
      await a.wait(900);
      a.set({ share: "closed" });
    },
  },
  { // 13 · track
    ms: 5200, enter: { screen: "dashboard", share: "closed", track: 1, toast: false }, end: { track: 4, toast: true },
    run: async (a) => {
      await a.wait(900);
      a.set({ track: 2 });
      a.note({ id: "viewed", icon: Eye, title: "Emma opened your proposal", body: "On her phone · just now", top: "18%", tone: "primary" }, 2000);
      await a.wait(1100);
      a.set({ track: 3 });
      await a.wait(1300);
      a.set({ track: 4, toast: true });
      a.note({ id: "accepted", icon: CheckCircle2, title: "Quotation accepted", body: "Emma Clarke · Thailand Luxury Escape", top: "44%", tone: "success" }, 2400);
      await a.wait(1800);
    },
  },
];

function stateAt(index: number): DemoState {
  let s: DemoState = { ...BASE_STATE };
  for (let i = 0; i < index; i++) s = { ...s, ...SCENES[i]!.enter, ...SCENES[i]!.end };
  return { ...s, ...SCENES[index]!.enter };
}

interface Cam { x: number; y: number; z: number }
const NO_CAM: Cam = { x: 0, y: 0, z: 1 };

export function HeroDemo() {
  const [state, setState] = useState<DemoState>(() => stateAt(0));
  const stateRef = useRef(state);
  const [scene, setScene] = useState(0);
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [done, setDone] = useState(false);
  const [cursor, setCursor] = useState<CursorState>({ x: 900, y: 560, dur: 0, click: 0, visible: true });
  const [cam, setCam] = useState<Cam>(NO_CAM);
  const [notes, setNotes] = useState<(FloatNote & { leaving?: boolean })[]>([]);
  const stageRef = useRef<HTMLDivElement>(null);
  const camRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const userPaused = useRef(false);
  const autoPaused = useRef(false);
  const runId = useRef(0);
  const elapsed = useRef(0);
  const reduced = useRef(false);
  const camZoom = useRef(1);
  const cursorPos = useRef({ x: 900, y: 560 });

  const set = useCallback((patch: Partial<DemoState>) => {
    stateRef.current = { ...stateRef.current, ...patch };
    setState(stateRef.current);
  }, []);

  const find = useCallback((target: string): HTMLElement | null => {
    const root = stageRef.current;
    if (!root) return null;
    if (target.includes("::")) {
      const [sel, text] = target.split("::");
      return [...root.querySelectorAll<HTMLElement>(sel!)].find((el) => el.textContent?.trim() === text) ?? null;
    }
    return root.querySelector<HTMLElement>(target.startsWith("#") || target.includes("[") ? target : `[data-demo="${target}"]`);
  }, []);

  /** Element centre in the camera's local (unzoomed) 1200×750 coordinates — valid even mid-zoom. */
  const local = useCallback((el: HTMLElement, dx = 0, dy = 0) => {
    const c = camRef.current!.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const k = c.width / STAGE_W || 1;
    return { x: (r.left - c.left + r.width / 2) / k + dx, y: (r.top - c.top + r.height / 2) / k + dy };
  }, []);

  const frame = useCallback((p: { x: number; y: number }, z: number): Cam => {
    if (z <= 1) return NO_CAM;
    const clamp = (v: number, min: number) => Math.min(0, Math.max(min, v));
    return { z, x: clamp(STAGE_W / 2 - p.x * z, STAGE_W - STAGE_W * z), y: clamp(STAGE_H / 2 - p.y * z, STAGE_H - STAGE_H * z) };
  }, []);

  const start = useCallback((from: number) => {
    const id = ++runId.current;
    const live = () => { if (id !== runId.current) throw new Cancelled(); };
    const wait = (ms: number) => new Promise<void>((resolve, reject) => {
      let left = ms;
      let last = performance.now();
      const tick = () => {
        if (id !== runId.current) return reject(new Cancelled());
        const now = performance.now();
        if (!userPaused.current && !autoPaused.current) { left -= now - last; elapsed.current += now - last; }
        last = now;
        if (left <= 0) resolve(); else setTimeout(tick, 16);
      };
      tick();
    });
    const follow = (p: { x: number; y: number }) => { if (camZoom.current > 1 && !reduced.current) setCam(frame(p, camZoom.current)); };
    const move = async (target: string, o: { dx?: number; dy?: number } = {}) => {
      live();
      const el = find(target);
      if (!el) return;
      const p = local(el, (o.dx ?? 0) - 4, (o.dy ?? 0) - 3);
      const pos = cursorPos.current;
      const dist = Math.hypot(p.x - pos.x, p.y - pos.y);
      const dur = reduced.current ? 0 : Math.round(Math.min(780, Math.max(280, 170 + dist * 0.75)));
      cursorPos.current = p;
      follow(p);
      setCursor((c) => ({ ...c, x: p.x, y: p.y, dur, visible: true }));
      await wait(dur + 70);
    };
    const click = async (target: string, o?: { dx?: number; dy?: number }) => {
      await move(target, o);
      setCursor((c) => ({ ...c, click: c.click + 1 }));
      await wait(170);
    };
    const type = async (text: string, onText: (t: string) => void, speed = 85) => {
      for (let i = 1; i <= text.length; i++) {
        live();
        onText(text.slice(0, i));
        await wait(reduced.current ? 0 : speed * (0.6 + Math.random() * 0.8));
      }
    };
    const camera = async (target: string | null, zoom = 1.12) => {
      live();
      if (reduced.current) return;
      if (!target) { camZoom.current = 1; setCam(NO_CAM); await wait(450); return; }
      const el = find(target);
      if (!el) return;
      camZoom.current = zoom;
      setCam(frame(local(el), zoom));
      await wait(500);
    };
    const note = (n: FloatNote, ms = 2400) => {
      setNotes((list) => [...list.filter((x) => x.id !== n.id), n]);
      setTimeout(() => {
        if (id !== runId.current) return;
        setNotes((list) => list.map((x) => (x.id === n.id ? { ...x, leaving: true } : x)));
        setTimeout(() => setNotes((list) => list.filter((x) => x.id !== n.id)), 320);
      }, ms);
    };
    const api: Api = { set, get: () => stateRef.current, wait, move, click, type, camera, note };

    (async () => {
      try {
        for (let i = from; i < SCENES.length; i++) {
          live();
          setScene(i);
          elapsed.current = 0;
          set(stateAt(i));
          await SCENES[i]!.run(api);
        }
        live();
        setDone(true);
        setPlaying(false);
        userPaused.current = true;
      } catch (e) {
        if (!(e instanceof Cancelled)) console.error(e);
      }
    })();
  }, [find, set, local, frame]);

  useEffect(() => {
    const t = setInterval(() => setProgress(Math.min(1, elapsed.current / SCENES[scene]!.ms)), 100);
    return () => clearInterval(t);
  }, [scene]);

  useEffect(() => {
    reduced.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced.current) { userPaused.current = true; setPlaying(false); }
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    let idle: number | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (w.requestIdleCallback) idle = w.requestIdleCallback(() => start(0), { timeout: 1500 });
    else timer = setTimeout(() => start(0), 600);
    return () => {
      runId.current++;
      if (idle !== undefined) w.cancelIdleCallback?.(idle);
      if (timer) clearTimeout(timer);
    };
  }, [start]);

  // Pause when off-screen or the tab is hidden
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { autoPaused.current = !e!.isIntersecting || document.hidden; }, { threshold: 0.2 });
    io.observe(el);
    const vis = () => { if (document.hidden) autoPaused.current = true; };
    document.addEventListener("visibilitychange", vis);
    return () => { io.disconnect(); document.removeEventListener("visibilitychange", vis); };
  }, []);

  const jump = (i: number, play = true) => {
    const target = Math.max(0, Math.min(SCENES.length - 1, i));
    setDone(false);
    userPaused.current = !play;
    setPlaying(play);
    camZoom.current = 1;
    setCam(NO_CAM);
    setNotes([]);
    start(target);
  };
  const toggle = () => {
    if (done) return jump(0);
    userPaused.current = !userPaused.current;
    setPlaying(!userPaused.current);
  };

  const step = STEPS[scene]!;
  const segProgress = (i: number) => (done || i < scene ? 1 : i > scene ? 0 : progress);

  return (
    <div ref={rootRef} className="relative">
      <div className="relative rounded-[20px] border bg-card/50 p-1.5 shadow-[0_50px_120px_-50px_rgba(15,23,42,0.5)] sm:p-2 dark:bg-white/[0.03] dark:shadow-[0_50px_120px_-50px_rgba(0,0,0,0.9)]">
        <Stage ref={stageRef} label={`Product demonstration, step ${scene + 1} of ${STEPS.length}: ${step.label}. ${step.caption}`} className="rounded-[14px]">
          <div
            ref={camRef}
            className="absolute inset-0 origin-top-left will-change-transform"
            style={{ transform: `translate(${cam.x}px, ${cam.y}px) scale(${cam.z})`, transition: "transform 900ms cubic-bezier(0.65, 0, 0.25, 1)" }}
          >
            <div className="h-full p-2">
              <BrowserFrame url={step.url}>
                <Screen s={state} />
              </BrowserFrame>
            </div>
            <Cursor c={cursor} />
          </div>
        </Stage>
        <span className="pointer-events-none absolute end-4 bottom-4 rounded-full bg-foreground/80 px-2.5 py-1 text-[10.5px] font-medium text-background backdrop-blur" aria-hidden>Demo · sample data</span>
      </div>

      {/* Contextual floating cards (decorative; the caption below is the accessible description) */}
      <div className="pointer-events-none absolute inset-x-0 top-0 hidden aspect-[1200/750] xl:block" aria-hidden>
        {notes.map((n) => (
          <div
            key={n.id}
            className={cn(
              "absolute -left-[86px] w-[250px] transition-[opacity,transform,filter] duration-300 2xl:-left-[150px]",
              n.leaving ? "translate-y-1 scale-[0.97] opacity-0 blur-[2px]" : "animate-[float-card-in_450ms_cubic-bezier(0.2,0.7,0.2,1)_both]",
            )}
            style={{ top: n.top }}
          >
            <div className="flex items-start gap-3 rounded-2xl border bg-card/[0.97] p-3.5 shadow-[0_18px_50px_-18px_rgba(15,23,42,0.45)] backdrop-blur-md dark:bg-[#15171c]/[0.97]">
              <span className={cn("grid size-8 shrink-0 place-items-center rounded-full", n.tone === "success" ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400" : n.tone === "ai" ? "bg-[#7c6cf0]/12 text-[#7c6cf0]" : "bg-primary/12 text-primary")}>
                <n.icon className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="text-[13px] leading-tight font-semibold">{n.title}</p>
                <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">{n.body}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      <DemoControls
        playing={playing}
        done={done}
        index={scene}
        onToggle={toggle}
        onPrev={() => jump(scene - 1, playing)}
        onNext={() => jump(scene + 1, playing)}
        onReplay={() => jump(0)}
        onJump={(i) => jump(i)}
        segProgress={segProgress}
      />
    </div>
  );
}


export { STAGE_H };
