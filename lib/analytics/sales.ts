/**
 * Sales intelligence: the quotation funnel, where customers drop out, how
 * long each step takes, and performance by destination / agent / service.
 */
import { CATEGORY_ORDER } from "./categories";
import { inWindow } from "./period";
import { days, median, rate, type AMember, type EQ } from "./model";

export interface FunnelStage { id: "created" | "sent" | "opened" | "decided" | "accepted"; label: string; count: number; pctOfFirst: number | null; pctOfPrev: number | null }
export interface FunnelExit { id: "draft" | "not_opened" | "open" | "rejected" | "expired"; label: string; count: number; hint: string }

export interface FunnelData {
  cohortLabel: string;
  stages: FunnelStage[];
  exits: FunnelExit[];
  /** The step that loses the most quotations (by share), when there's enough data. */
  biggestDrop: { from: string; to: string; lost: number; pct: number } | null;
}

/** Funnel for the cohort of quotations CREATED in [from, to). */
export function funnel(list: EQ[], from: number, to: number, tracking: boolean): FunnelData {
  const cohort = list.filter((e) => inWindow(e.created, from, to));
  const sent = cohort.filter((e) => e.sent !== null || e.s !== "draft");
  const opened = sent.filter((e) => (e.q.view_count ?? 0) > 0 || !!e.q.first_viewed_at || e.s === "accepted" || e.s === "rejected");
  const decided = sent.filter((e) => e.s === "accepted" || e.s === "rejected" || e.s === "expired");
  const accepted = sent.filter((e) => e.s === "accepted");
  const raw: [FunnelStage["id"], string, number][] = [
    ["created", "Created", cohort.length],
    ["sent", "Sent", sent.length],
    ...(tracking ? [["opened", "Opened", opened.length] as [FunnelStage["id"], string, number]] : []),
    ["decided", "Decided", decided.length],
    ["accepted", "Accepted", accepted.length],
  ];
  const stages: FunnelStage[] = raw.map(([id, label, count], i) => ({
    id, label, count, pctOfFirst: rate(count, raw[0]![2]), pctOfPrev: i === 0 ? null : rate(count, raw[i - 1]![2]),
  }));
  const exits: FunnelExit[] = [
    { id: "draft", label: "Never sent", count: cohort.length - sent.length, hint: "Still drafts — they never reached a customer." },
    ...(tracking ? [{ id: "not_opened" as const, label: "Sent, never opened", count: sent.filter((e) => !opened.includes(e)).length, hint: "The customer hasn't opened the link (or opened it without tracking)." }] : []),
    { id: "open", label: "Still open", count: sent.filter((e) => e.s === "sent" || e.s === "viewed").length, hint: "Waiting for an answer — not lost yet." },
    { id: "rejected", label: "Declined", count: sent.filter((e) => e.s === "rejected").length, hint: "The customer declined." },
    { id: "expired", label: "Expired", count: sent.filter((e) => e.s === "expired").length, hint: "Validity passed without an answer." },
  ];
  let biggestDrop: FunnelData["biggestDrop"] = null;
  if (cohort.length >= 5) {
    for (let i = 1; i < stages.length; i++) {
      const prev = stages[i - 1]!, cur = stages[i]!;
      if (!prev.count) continue;
      const lost = prev.count - cur.count;
      const pct = (lost / prev.count) * 100;
      if (lost > 0 && (!biggestDrop || pct > biggestDrop.pct)) biggestDrop = { from: prev.label, to: cur.label, lost, pct };
    }
  }
  return { cohortLabel: "Quotations created in this period, followed to today", stages, exits, biggestDrop };
}

export interface Timing { id: string; label: string; median: number | null; n: number }

/** Median durations (days) for quotations created in [from, to). */
export function timings(list: EQ[], from: number, to: number): Timing[] {
  const cohort = list.filter((e) => inWindow(e.created, from, to));
  const d = (a: string | null, b: string | null) => (a && b ? days(Date.parse(b) - Date.parse(a)) : NaN);
  const ok = (v: number) => Number.isFinite(v) && v >= 0;
  const t = (id: string, label: string, vals: number[]): Timing => { const v = vals.filter(ok); return { id, label, median: median(v), n: v.length }; };
  return [
    t("to_send", "Created → sent", cohort.map((e) => d(e.q.created_at, e.q.sent_at))),
    t("to_open", "Sent → first opened", cohort.map((e) => d(e.q.sent_at, e.q.first_viewed_at))),
    t("to_decide", "Sent → customer answer", cohort.filter((e) => e.s === "accepted" || e.s === "rejected").map((e) => d(e.q.sent_at, e.q.responded_at))),
    t("to_accept", "Sent → accepted", cohort.filter((e) => e.s === "accepted").map((e) => d(e.q.sent_at, e.q.responded_at))),
  ];
}

export interface DimRow { key: string; label: string; sent: number; accepted: number; decided: number; conversion: number | null; winRate: number | null; value: number; medianDaysToAccept: number | null }

function dimRow(key: string, label: string, rows: EQ[]): DimRow {
  const sent = rows.filter((e) => e.s !== "draft");
  const acc = sent.filter((e) => e.s === "accepted");
  const decided = sent.filter((e) => e.s === "accepted" || e.s === "rejected" || e.s === "expired");
  return {
    key, label, sent: sent.length, accepted: acc.length, decided: decided.length,
    conversion: rate(acc.length, sent.length), winRate: rate(acc.length, decided.length),
    value: acc.reduce((a, e) => a + (e.total ?? 0), 0),
    medianDaysToAccept: median(acc.map((e) => (e.q.sent_at && e.q.responded_at ? days(Date.parse(e.q.responded_at) - Date.parse(e.q.sent_at)) : NaN)).filter((v) => Number.isFinite(v) && v >= 0)),
  };
}

/** Breakdown of quotations SENT in [from, to). */
export function byDimension(list: EQ[], from: number, to: number, dim: "destination" | "agent" | "category", members: AMember[] = []): DimRow[] {
  const cohort = list.filter((e) => inWindow(e.sent ?? e.created, from, to) && e.s !== "draft");
  const groups = new Map<string, EQ[]>();
  const add = (k: string, e: EQ) => { const g = groups.get(k); if (g) g.push(e); else groups.set(k, [e]); };
  for (const e of cohort) {
    if (dim === "destination") add(e.dest, e);
    else if (dim === "agent") add(e.owner ?? "unknown", e);
    else for (const c of new Set(e.q.items.map((i) => i.category))) add(c, e);
  }
  const names = new Map(members.map((m) => [m.id, m.name]));
  const label = (k: string) => (dim === "agent" ? names.get(k) ?? (k === "unknown" ? "Unassigned" : "Former member") : dim === "category" ? CATEGORY_ORDER.find((c) => c.id === k)?.label ?? k : k);
  return [...groups].map(([k, rows]) => dimRow(k, label(k), rows)).sort((a, b) => b.sent - a.sent);
}
