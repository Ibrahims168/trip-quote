/**
 * Contextual success: how loudly to celebrate each kind of action.
 *  - subtle:    routine — a small toast with an animated check.
 *  - standard:  meaningful — toast with a richer mark and a description.
 *  - celebrate: business milestones — expressive mark with a soft burst.
 * Success is only ever shown after the operation has actually completed.
 */
export type SuccessIntensity = "subtle" | "standard" | "celebrate";

export type SuccessKind =
  | "quote_generated"
  | "quote_accepted"
  | "package_created"
  | "pdf_exported"
  | "customer_added"
  | "extension_installed"
  | "task_completed"
  | "changes_saved";

export const SUCCESS_INTENSITY: Record<SuccessKind, SuccessIntensity> = {
  quote_generated: "celebrate",
  quote_accepted: "celebrate",
  package_created: "standard",
  extension_installed: "standard",
  customer_added: "subtle",
  pdf_exported: "subtle",
  task_completed: "subtle",
  changes_saved: "subtle",
};

export const intensityFor = (kind: SuccessKind): SuccessIntensity => SUCCESS_INTENSITY[kind] ?? "subtle";

/** Toast duration per intensity (ms) — milestones linger a little longer. */
export const SUCCESS_DURATION: Record<SuccessIntensity, number> = { subtle: 2600, standard: 4000, celebrate: 5500 };
