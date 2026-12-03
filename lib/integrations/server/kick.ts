import "server-only";
import { after } from "next/server";
import { log } from "@/lib/logger";
import { processPendingEvents } from "./engine";

/**
 * Drains the automation queue after the current response is sent, so the
 * user never waits on third-party APIs. The daily cron is the safety net
 * for anything missed (and for time-based triggers).
 */
export function kickAutomations() {
  try {
    after(async () => {
      try {
        await processPendingEvents({ budgetMs: 20_000 });
      } catch (e) {
        log.error("automations.kick_failed", { error: e instanceof Error ? e.message : String(e) });
      }
    });
  } catch {
    /* outside a request scope (tests, scripts) */
  }
}
