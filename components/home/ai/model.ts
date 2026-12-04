import type { HomeIntent, Suggestion } from "@/lib/home/intent";
import type { HomeResult } from "@/app/dashboard/home/actions";
import type { PaymentLine } from "@/app/dashboard/home/workspace-actions";
import type { RevenueReport, TripBrief } from "@/lib/home/workspace";
import type { AiDay, ImportResult, QuoteDraft } from "@/lib/ai/schemas";
import type { ImportRow } from "@/lib/ai/import-rows";
import type { OfferSummary } from "@/lib/home/followups";

export type Loadable<T> = { state: "loading" } | { state: "done"; data: T } | { state: "error"; error: string };

/** Upload → reading, both real: `progress` is the browser's upload fraction, then the server reads. */
export type ImportLoading = { state: "loading"; stage?: "uploading" | "reading"; progress?: number };
export interface ImportData {
  result: ImportResult;
  files: string[];
  rows: ImportRow[];
  /** Services the agent removed, kept for undo. */
  removed?: ImportRow[];
  /** Quotation the agent came from (Smart Import opened from a quotation) — offered first. */
  target?: { id: string; title: string } | null;
  /** Saved package id once saved. */
  packageId?: string | null;
}

export type Block =
  | { type: "text"; text: string; streaming?: boolean; error?: string }
  // Free cards. `snapshot` = ISO time the data was saved, when restored from history (Refresh reloads it live).
  | { type: "results"; intent: HomeIntent; title: string; empty: string; data: Loadable<HomeResult[]>; more?: { label: string; href: string }; packages?: boolean; snapshot?: string }
  | { type: "revenue"; intent: HomeIntent; data: Loadable<RevenueReport | null>; snapshot?: string }
  | { type: "payments"; intent: HomeIntent; data: Loadable<{ ready: boolean; rows: PaymentLine[] }>; snapshot?: string }
  | { type: "continue"; intent: HomeIntent; data: Loadable<{ id: string; title: string; subtitle: string; updated_at: string; missing: string[] } | null>; snapshot?: string }
  | { type: "confirm"; suggestion: Suggestion; alternatives: Suggestion[]; text: string; files: File[]; resolved?: "yes" | "no"; /** What the request is for, when it isn't the suggestion label (e.g. regenerating one service). */ purpose?: string }
  | { type: "quote_draft"; request: string; data: Loadable<{ draft: QuoteDraft; injection: boolean }> }
  | { type: "itinerary"; request: string; brief: TripBrief; data: Loadable<AiDay[]> | { state: "needs_input" } }
  | { type: "import"; note: string; fileNames: string[]; /** First image, for the scanning preview (this session only). */ thumb?: string | null; /** Pasted supplier text read as a document. */ text?: string; /** Retries reuse this key: a repeat never uses a second AI request. */ key: string; data: ImportLoading | { state: "done"; data: ImportData } | { state: "error"; error: string }; /** Ids of services being re-read. */ regenerating?: string[] }
  /** A follow-up result line ("Set prices for a 15% margin on 4 services"), with undo when it changed services. */
  | { type: "note"; tone: "done" | "info" | "warn"; text: string; detail?: string[]; undo?: { turnId: string; index: number; rows: ImportRow[]; removed: ImportRow[] }; undone?: boolean; choices?: { label: string; command: string }[] }
  | { type: "compare"; base: string; offers: OfferSummary[]; verdict: string | null; ratesDate: string | null }
  | { type: "write" };

export interface AttachedFile { name: string; type?: string; size?: number; /** Object URL for image thumbnails (this session only). */ url?: string }
export interface Turn { id: string; role: "user" | "assistant"; text?: string; files?: AttachedFile[]; blocks: Block[] }

export type PreviewTarget = { turnId: string; index: number };

export const uid = () => Math.random().toString(36).slice(2, 10);
export const requestKey = () => `imp_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;

/** What Home knows about AI availability and this month's usage (never key material). */
export interface HomeAi { available: boolean; reason: string | null; planAllows: boolean; canManage: boolean; used: number; limit: number }
/** Imperative hooks Home's quick actions use. */
export interface CommandApi { focus: () => void; attach: () => void; choosePackage: () => void; /** Smart Import mode + file picker (must run inside a click). */ startImport: () => void }
