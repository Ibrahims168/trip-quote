/**
 * TripQuote motion system — use these instead of one-off animations.
 * Tokens: lib/motion/tokens.ts (+ --motion-* CSS vars in app/globals.css).
 * Real-progress pipelines: lib/motion/pipeline.ts. Success intensity: lib/motion/success.ts.
 */
export { useReducedMotion, usePresence, useTween, useElapsed } from "./hooks";
export { Skeleton, AnimatedNumber, SuccessMark, ProgressRing, ErrorState, Expandable, Swap } from "./primitives";
export { ProcessingDialog, ProcessingHeader, ProgressChecklist, useRevealedSteps } from "./processing";
export { DocumentScan, type ScanRegion } from "./document-scan";
export { WelcomeTransition, WorkspaceLoader } from "./welcome";
export { notifySuccess } from "./celebrate";
