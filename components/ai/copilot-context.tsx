"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import type { QuoteOutline, ReviewFix } from "@/lib/ai/review-rules";
import type { HandoffDay, HandoffItem } from "@/lib/ai/client";

/**
 * Copilot state shared across the dashboard: whether the panel is open, which
 * page the agent is on, and — on pages that opt in, like the quotation
 * editor — live data and "apply" callbacks so AI results can be inserted as
 * normal, undoable edits.
 */
export type CopilotPageKind = "quote" | "new_quote" | "quotes" | "customer" | "customers" | "analytics" | "library" | "overview" | "ai" | "other";

export interface CopilotQuoteBridge {
  title: string;
  getOutline: () => QuoteOutline;
  addItems: (items: HandoffItem[]) => void;
  addDays: (days: HandoffDay[], mode: "append" | "replace") => void;
  applyFix: (fix: ReviewFix) => void;
  setIntro: (text: string) => void;
  undo: () => void;
}

export interface CopilotPage { kind: CopilotPageKind; id: string | null; label: string }

interface Ctx {
  open: boolean;
  setOpen: (v: boolean) => void;
  toggle: () => void;
  /** Open the panel and immediately run a quick action by id. */
  launch: (actionId: string) => void;
  pendingAction: string | null;
  clearPending: () => void;
  page: CopilotPage;
  bridge: CopilotQuoteBridge | null;
  registerBridge: (b: CopilotQuoteBridge | null) => void;
}

const CopilotCtx = createContext<Ctx | null>(null);

export function pageFromPath(path: string): CopilotPage {
  const seg = path.split("/").filter(Boolean); // ["dashboard", ...]
  const [, a, b] = seg;
  const uuid = (s?: string) => (s && /^[0-9a-f-]{36}$/i.test(s) ? s : null);
  if (!a) return { kind: "overview", id: null, label: "Overview" };
  if (a === "home") return { kind: "other", id: null, label: "Home" };
  if (a === "quotes" && b === "new") return { kind: "new_quote", id: null, label: "New quotation" };
  if (a === "quotes" && uuid(b)) return { kind: "quote", id: b!, label: "Quotation" };
  if (a === "quotes") return { kind: "quotes", id: null, label: "Quotations" };
  if (a === "customers" && uuid(b)) return { kind: "customer", id: b!, label: "Customer" };
  if (a === "customers") return { kind: "customers", id: null, label: "Customers" };
  if (a === "analytics") return { kind: "analytics", id: null, label: "Analytics" };
  if (a === "library") return { kind: "library", id: null, label: "Library" };
  if (a === "ai") return { kind: "ai", id: null, label: "Intelligence" };
  return { kind: "other", id: null, label: "TripQuote" };
}

const OPEN_KEY = "tq-copilot-open";

export function CopilotProvider({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpenState] = useState(false);
  const [pendingAction, setPending] = useState<string | null>(null);
  const [bridge, setBridge] = useState<CopilotQuoteBridge | null>(null);
  const page = useMemo(() => pageFromPath(path), [path]);
  const bridgeRef = useRef(bridge);
  bridgeRef.current = bridge;

  const setOpen = useCallback((v: boolean) => {
    setOpenState(v);
    try { window.sessionStorage.setItem(OPEN_KEY, v ? "1" : "0"); } catch { /* ignore */ }
  }, []);
  // On Home the AI workspace *is* the assistant: focus its composer rather than opening a second chat.
  const onHome = path === "/dashboard/home";
  const toggle = useCallback(() => { if (onHome) { window.dispatchEvent(new Event("tq:focus-composer")); return; } setOpen(!open); }, [open, setOpen, onHome]);
  const launch = useCallback((id: string) => { setPending(id); setOpen(true); }, [setOpen]);

  // Restore across reloads in the same tab; reflect state for layout CSS.
  useEffect(() => {
    try { if (window.sessionStorage.getItem(OPEN_KEY) === "1" && window.innerWidth >= 1280) setOpenState(true); } catch { /* ignore */ }
  }, []);
  useEffect(() => {
    document.documentElement.toggleAttribute("data-copilot-open", open);
    return () => document.documentElement.removeAttribute("data-copilot-open");
  }, [open]);

  // Ctrl/⌘ + J toggles the Copilot
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") { e.preventDefault(); toggle(); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [toggle]);
  // Leaving a page for Home closes the side panel (Home has its own conversation view).
  useEffect(() => { if (onHome) setOpenState(false); }, [onHome]);

  const registerBridge = useCallback((b: CopilotQuoteBridge | null) => setBridge(b), []);

  const value = useMemo<Ctx>(() => ({ open, setOpen, toggle, launch, pendingAction, clearPending: () => setPending(null), page, bridge, registerBridge }), [open, setOpen, toggle, launch, pendingAction, page, bridge, registerBridge]);
  return <CopilotCtx.Provider value={value}>{children}</CopilotCtx.Provider>;
}

export function useCopilot() {
  const c = useContext(CopilotCtx);
  if (!c) throw new Error("useCopilot must be used inside CopilotProvider");
  return c;
}

/** Same as useCopilot, but returns null outside the dashboard (e.g. in tests or public pages). */
export function useOptionalCopilot() {
  return useContext(CopilotCtx);
}
