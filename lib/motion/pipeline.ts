/**
 * Real-progress pipeline. Each step is actual work; the UI only marks a step
 * done when its promise resolves — there are no timers and no fake progress.
 * A failed run can be resumed: completed steps are skipped, so a retry never
 * repeats work that already succeeded (e.g. saving twice).
 */
export type StepStatus = "pending" | "active" | "done" | "error" | "skipped";

export interface PipelineStep<C> {
  id: string;
  label: string;
  /** Optional: when it returns false the step is marked "skipped" (not run). */
  when?: (ctx: C) => boolean;
  /** Steps that can't be interrupted once started (e.g. a server write). */
  uninterruptible?: boolean;
  /** Does the work. May return a short, factual detail shown under the label. */
  run: (ctx: C, signal: AbortSignal) => Promise<string | void> | string | void;
}

export interface StepState { id: string; label: string; status: StepStatus; detail?: string; error?: string }

export type PipelineOutcome = { ok: true } | { ok: false; cancelled: boolean; error: string; stepId: string | null };

export class PipelineCancelled extends Error {
  constructor() { super("Cancelled"); this.name = "PipelineCancelled"; }
}

export const initialStates = <C>(steps: PipelineStep<C>[]): StepState[] => steps.map((s) => ({ id: s.id, label: s.label, status: "pending" }));

/**
 * Runs steps in order, reporting every change through onUpdate. `previous`
 * lets a retry keep earlier results: steps already "done"/"skipped" are not run again.
 */
export async function runPipeline<C>(
  steps: PipelineStep<C>[],
  ctx: C,
  opts: { signal?: AbortSignal; onUpdate?: (states: StepState[], activeUninterruptible: boolean) => void; previous?: StepState[] } = {},
): Promise<PipelineOutcome> {
  const states: StepState[] = steps.map((s) => {
    const prev = opts.previous?.find((p) => p.id === s.id);
    return prev && (prev.status === "done" || prev.status === "skipped") ? { ...prev } : { id: s.id, label: s.label, status: "pending" };
  });
  const emit = (locked = false) => opts.onUpdate?.(states.map((s) => ({ ...s })), locked);
  const signal = opts.signal ?? new AbortController().signal;
  emit();

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i]!;
    const st = states[i]!;
    if (st.status === "done" || st.status === "skipped") continue;
    if (signal.aborted) return { ok: false, cancelled: true, error: "Cancelled", stepId: step.id };
    if (step.when && !step.when(ctx)) { st.status = "skipped"; emit(); continue; }
    st.status = "active";
    st.error = undefined;
    emit(Boolean(step.uninterruptible));
    try {
      const detail = await step.run(ctx, signal);
      // An uninterruptible step that finished still counts, even if cancel was pressed meanwhile.
      if (signal.aborted && !step.uninterruptible) throw new PipelineCancelled();
      st.status = "done";
      if (typeof detail === "string" && detail) st.detail = detail;
      emit();
    } catch (e) {
      const cancelled = e instanceof PipelineCancelled || (signal.aborted && !step.uninterruptible);
      st.status = cancelled ? "pending" : "error";
      const error = cancelled ? "Cancelled" : e instanceof Error && e.message ? e.message : "Something went wrong.";
      if (!cancelled) st.error = error;
      emit();
      return { ok: false, cancelled, error, stepId: step.id };
    }
  }
  return { ok: true };
}

/** How many leading steps are finished (done or skipped). */
export const finishedCount = (states: StepState[]) => {
  let n = 0;
  for (const s of states) { if (s.status === "done" || s.status === "skipped") n++; else break; }
  return n;
};

/**
 * Visual pacing only: advance the number of steps *shown* as finished by at
 * most one per tick, never beyond what really finished. The operation itself
 * is never delayed by this.
 */
export const nextRevealed = (revealed: number, actual: number) => (revealed < actual ? revealed + 1 : Math.min(revealed, actual));

/** Overall progress 0–1 for a progress ring, based on revealed steps (active step counts half). */
export function progressOf(states: StepState[], revealed: number) {
  if (!states.length) return 0;
  const activeBonus = revealed < states.length && states[revealed]?.status === "active" ? 0.5 : 0;
  return Math.min(1, (revealed + activeBonus) / states.length);
}

/**
 * Keys that must never appear in anything shown to a customer. Used client-
 * side on the customer projection and server-side on the real public payload.
 */
export const PRIVATE_KEYS = ["unit_cost", "total_cost", "profit", "margin", "margin_pct", "markup", "markup_pct", "notes_internal", "cost"] as const;

/** Returns the paths of any private keys found (empty = customer-safe). */
export function findPrivateKeys(value: unknown, path = "$"): string[] {
  const hits: string[] = [];
  if (Array.isArray(value)) value.forEach((v, i) => hits.push(...findPrivateKeys(v, `${path}[${i}]`)));
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if ((PRIVATE_KEYS as readonly string[]).includes(k)) hits.push(`${path}.${k}`);
      hits.push(...findPrivateKeys(v, `${path}.${k}`));
    }
  }
  return hits;
}
