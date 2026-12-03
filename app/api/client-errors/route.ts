import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, isSameOrigin } from "@/lib/http";
import { limitByIp } from "@/lib/rate-limit";
import { log } from "@/lib/logger";

/**
 * Receives crash reports from error boundaries in the browser so client-side
 * failures show up in server logs next to server errors. Only a short,
 * redacted message is kept — never form contents or user data.
 */
const body = z.object({
  message: z.string().max(500),
  digest: z.string().max(100).optional(),
  path: z.string().max(300).optional(),
  boundary: z.string().max(50).optional(),
});

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return new NextResponse(null, { status: 403 });
  if (!(await limitByIp("client-error", 20, 60_000)).ok) return new NextResponse(null, { status: 429 });
  const p = body.safeParse(await readJson(req, 4_000));
  if (!p.success) return new NextResponse(null, { status: 400 });
  log.error("client error", { ...p.data, ua: req.headers.get("user-agent")?.slice(0, 160) });
  return new NextResponse(null, { status: 204 });
}
