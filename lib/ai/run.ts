import "server-only";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { getAgencyContext, type AgencyContext } from "@/lib/auth";
import { getExtensionAccess } from "@/lib/extensions/server";
import { rateLimit } from "@/lib/rate-limit";
import { isSameOrigin } from "@/lib/http";
import { log } from "@/lib/logger";
import type { AiFeature } from "./catalog";
import { resolveAi } from "./config";
import { checkAiAccess } from "./policy";
import { AiError, generate, streamText, type AiConnection, type AiRequest, type AiResult } from "./providers";
import { extractJson } from "./guard";
import { strictJsonSchema } from "./json-schema";
import { monthlyRequests, recordUsage } from "./usage";

/**
 * The single entry point for AI routes. It runs every check in order —
 * same-origin, signed in, plan, extension, provider key, rate limits and the
 * monthly allowance — then gives the route a session that calls the provider,
 * validates structured output and meters usage.
 */
export interface AiSession {
  ctx: AgencyContext;
  conn: AiConnection;
  source: "workspace" | "platform";
  feature: AiFeature;
  structured<S extends z.ZodType>(req: Omit<AiRequest, "json">, schema: S): Promise<z.output<S>>;
  stream(req: AiRequest, onText: (t: string) => void): Promise<AiResult>;
}

export const aiJsonError = (message: string, status: number, code?: string) => NextResponse.json({ error: message, code }, { status });

export function aiErrorResponse(e: unknown) {
  if (e instanceof AiError) return aiJsonError(e.message, e.status, e.code);
  log.error("ai.unexpected", { err: e instanceof Error ? e.message : "unknown" });
  return aiJsonError("Something went wrong with the AI request. Please try again.", 500);
}

export async function openAiSession(req: Request, feature: AiFeature): Promise<{ ok: true; session: AiSession } | { ok: false; response: NextResponse }> {
  const fail = (message: string, status: number, code?: string) => ({ ok: false as const, response: aiJsonError(message, status, code) });
  if (!isSameOrigin(req)) return fail("Forbidden", 403);
  const ctx = await getAgencyContext();
  if (!ctx) return fail("Your session expired — please sign in again.", 401, "unauthenticated");

  const [ext, ai, used] = await Promise.all([getExtensionAccess(), resolveAi(ctx.agency.id), monthlyRequests(ctx.agency.id)]);
  const access = checkAiAccess({
    plan: ctx.plan.id,
    planAllowsAi: ctx.plan.can.ai,
    suspended: ctx.agency.suspended,
    extensionOn: ext.on("ai-assistant") && (feature !== "smart_import" || ext.on("screenshot-to-quote")),
    extensionName: !ext.on("ai-assistant") ? "AI Travel Assistant" : "Smart Import",
    keySource: ai.source,
    usedThisMonth: used,
    workspaceLimit: ai.settings?.monthly_request_limit ?? null,
  });
  if (!access.ok) return fail(access.message, access.status, access.code);
  if (!rateLimit(`ai:user:${ctx.userId}`, 40, 10 * 60_000).ok) return fail("You're sending AI requests very quickly. Please wait a few minutes.", 429, "rate_limited");
  if (!rateLimit(`ai:agency:${ctx.agency.id}`, 300, 60 * 60_000).ok) return fail("Your workspace has reached its hourly AI limit. Try again later.", 429, "rate_limited");

  const conn = ai.conn!;
  const source = ai.source!;
  const meter = (r: Pick<AiResult, "inputTokens" | "outputTokens"> | null, status: "ok" | "error" | "invalid_output" | "refused") =>
    recordUsage({ agencyId: ctx.agency.id, userId: ctx.userId, feature, provider: conn.provider, model: conn.model, source, inputTokens: r?.inputTokens ?? 0, outputTokens: r?.outputTokens ?? 0, status });

  const call = async (r: AiRequest, onText?: (t: string) => void) => {
    try {
      return onText ? await streamText(conn, r, onText) : await generate(conn, r);
    } catch (e) {
      await meter(null, "error");
      if (e instanceof AiError) log.warn("ai.provider_error", { feature, provider: conn.provider, code: e.code });
      throw e;
    }
  };

  const session: AiSession = {
    ctx, conn, source, feature,
    async structured(r, schema) {
      const json = strictJsonSchema(schema);
      let messages = r.messages;
      for (let attempt = 0; attempt < 2; attempt++) {
        const res = await call({ ...r, messages, json });
        if (res.stop === "refusal") {
          await meter(res, "refused");
          throw new AiError("refused", "The AI declined this request. Try rephrasing it or removing unusual content.", 422);
        }
        const parsed = schema.safeParse(extractJson(res.text));
        if (parsed.success) {
          await meter(res, "ok");
          return parsed.data;
        }
        await meter(res, "invalid_output");
        log.warn("ai.invalid_output", { feature, provider: conn.provider, stop: res.stop, issue: parsed.error.issues[0]?.path.join(".") });
        if (res.stop === "max_tokens") break;
        // One corrective retry with the validation problem (no user content echoed in logs).
        messages = [...r.messages, { role: "assistant", content: res.text.slice(0, 20_000) || "{}" }, { role: "user", content: `That JSON did not match the required schema (${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".") || "root"}: ${i.message}`).join("; ")}). Reply again with only valid JSON that matches the schema exactly.` }];
      }
      throw new AiError("invalid_output", "The AI response couldn't be used safely. Please try again.", 502);
    },
    async stream(r, onText) {
      const res = await call(r, onText);
      await meter(res, res.stop === "refusal" ? "refused" : "ok");
      return res;
    },
  };
  return { ok: true, session };
}

/** Streams plain text to the browser; errors after the first byte are appended as a marked line. */
export function textStream(run: (write: (t: string) => void) => Promise<void>, headers: Record<string, string> = {}) {
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        await run((t) => controller.enqueue(enc.encode(t)));
      } catch (e) {
        const msg = e instanceof AiError ? e.message : "The AI response was interrupted. Please try again.";
        controller.enqueue(enc.encode(`\n\n[[error:${msg}]]`));
      } finally {
        controller.close();
      }
    },
  });
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...headers } });
}
