import { NextResponse } from "next/server";
import { createPublicClient } from "@/lib/supabase/public";

export const dynamic = "force-dynamic";

/**
 * Health check for uptime monitors (e.g. Better Stack, UptimeRobot, Vercel).
 * 200 = app and database reachable; 503 = database unreachable.
 * Reveals no configuration, versions of dependencies or secrets.
 */
export async function GET() {
  const started = Date.now();
  let database: "ok" | "down" = "down";
  try {
    const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 4000));
    const query = createPublicClient().from("platform_settings").select("key").limit(1);
    const { error } = await Promise.race([query, timeout]);
    if (!error) database = "ok";
  } catch {
    database = "down";
  }
  const ok = database === "ok";
  return NextResponse.json(
    { status: ok ? "ok" : "degraded", checks: { app: "ok", database }, latency_ms: Date.now() - started, time: new Date().toISOString() },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
