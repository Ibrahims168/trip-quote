/** Command palette matching: every typed word must appear in the label, hint or keywords — order doesn't matter. */
export function matchesAction(a: { label: string; hint?: string; keywords?: string }, q: string): boolean {
  const hay = `${a.label} ${a.hint ?? ""} ${a.keywords ?? ""}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}
