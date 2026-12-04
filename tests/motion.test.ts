import { describe, expect, it, vi } from "vitest";
import { findPrivateKeys, finishedCount, nextRevealed, progressOf, runPipeline, type PipelineStep, type StepState } from "@/lib/motion/pipeline";
import { intensityFor, SUCCESS_INTENSITY } from "@/lib/motion/success";
import { welcomeCookie, WELCOME_COOKIE } from "@/lib/motion/welcome";

type Ctx = { log: string[]; saves: number; failVerify?: boolean };
const steps = (): PipelineStep<Ctx>[] => [
  { id: "a", label: "A", run: (c) => { c.log.push("a"); return "detail a"; } },
  { id: "skip", label: "Skip", when: () => false, run: (c) => { c.log.push("skip"); } },
  { id: "save", label: "Save", uninterruptible: true, run: async (c) => { c.saves++; c.log.push("save"); } },
  { id: "verify", label: "Verify", run: async (c) => { c.log.push("verify"); if (c.failVerify) throw new Error("check failed"); } },
];

describe("runPipeline", () => {
  it("runs steps in order, skips by condition and reports details", async () => {
    const ctx: Ctx = { log: [], saves: 0 };
    const updates: StepState[][] = [];
    const out = await runPipeline(steps(), ctx, { onUpdate: (s) => updates.push(s) });
    expect(out).toEqual({ ok: true });
    expect(ctx.log).toEqual(["a", "save", "verify"]);
    const last = updates.at(-1)!;
    expect(last.map((s) => s.status)).toEqual(["done", "skipped", "done", "done"]);
    expect(last[0]!.detail).toBe("detail a");
  });

  it("never marks a step done before its work resolves", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const seen: string[] = [];
    const p = runPipeline<object>([{ id: "slow", label: "Slow", run: () => gate }], {}, { onUpdate: (s) => seen.push(s[0]!.status) });
    await Promise.resolve();
    expect(seen).not.toContain("done");
    release();
    await p;
    expect(seen.at(-1)).toBe("done");
  });

  it("stops at a failure and a retry resumes without repeating the save", async () => {
    const ctx: Ctx = { log: [], saves: 0, failVerify: true };
    let states: StepState[] = [];
    const first = await runPipeline(steps(), ctx, { onUpdate: (s) => (states = s) });
    expect(first).toMatchObject({ ok: false, cancelled: false, error: "check failed", stepId: "verify" });
    expect(states.find((s) => s.id === "verify")).toMatchObject({ status: "error", error: "check failed" });
    ctx.failVerify = false;
    const second = await runPipeline(steps(), ctx, { previous: states, onUpdate: (s) => (states = s) });
    expect(second.ok).toBe(true);
    expect(ctx.saves).toBe(1);
    expect(ctx.log.filter((l) => l === "a")).toHaveLength(1);
  });

  it("cancels between steps but lets an uninterruptible step finish", async () => {
    const ac = new AbortController();
    const ctx: Ctx = { log: [], saves: 0 };
    const s = steps();
    s[2] = { ...s[2]!, run: async (c) => { ac.abort(); c.saves++; } };
    const out = await runPipeline(s, ctx, { signal: ac.signal });
    expect(out).toMatchObject({ ok: false, cancelled: true, stepId: "verify" });
    expect(ctx.saves).toBe(1);
    expect(ctx.log).not.toContain("verify");
  });

  it("flags when an uninterruptible step is running", async () => {
    const locks: boolean[] = [];
    await runPipeline(steps(), { log: [], saves: 0 }, { onUpdate: (_, locked) => locks.push(locked) });
    expect(locks.filter(Boolean)).toHaveLength(1);
  });
});

describe("reveal pacing", () => {
  it("counts leading finished steps only", () => {
    const st = (...s: StepState["status"][]) => s.map((status, i) => ({ id: String(i), label: "", status }));
    expect(finishedCount(st("done", "skipped", "active", "done"))).toBe(2);
    expect(finishedCount(st("pending"))).toBe(0);
  });
  it("advances one step at a time and never beyond reality", () => {
    expect(nextRevealed(0, 5)).toBe(1);
    expect(nextRevealed(3, 3)).toBe(3);
    expect(nextRevealed(4, 2)).toBe(2);
  });
  it("progress is 0–1 and counts the active step as half", () => {
    const s: StepState[] = [{ id: "a", label: "", status: "done" }, { id: "b", label: "", status: "active" }];
    expect(progressOf(s, 1)).toBe(0.75);
    expect(progressOf(s, 2)).toBe(1);
    expect(progressOf([], 0)).toBe(0);
  });
});

describe("findPrivateKeys", () => {
  it("finds costs, margins and internal notes at any depth", () => {
    expect(findPrivateKeys({ quote: { title: "x", notes_internal: "y" }, items: [{ title: "h", unit_cost: 5 }] })).toEqual(["$.quote.notes_internal", "$.items[0].unit_cost"]);
  });
  it("passes a customer-safe payload", () => {
    expect(findPrivateKeys({ quote: { total: 100, subtotal: 100 }, items: [{ title: "Hotel", line_total: 100, details: { _in: "2026-01-01" } }] })).toEqual([]);
  });
});

describe("success intensity", () => {
  it("celebrates milestones and keeps routine actions subtle", () => {
    expect(intensityFor("quote_generated")).toBe("celebrate");
    expect(intensityFor("quote_accepted")).toBe("celebrate");
    expect(intensityFor("changes_saved")).toBe("subtle");
    expect(intensityFor("task_completed")).toBe("subtle");
    expect(Object.keys(SUCCESS_INTENSITY)).toHaveLength(8);
  });
});

describe("welcome cookie", () => {
  it("is short-lived, identity-free and readable once by the browser", () => {
    const c = welcomeCookie("back");
    expect(c).toMatchObject({ name: WELCOME_COOKIE, value: "back", maxAge: 120, path: "/", sameSite: "lax", httpOnly: false });
  });
});

vi.restoreAllMocks();
