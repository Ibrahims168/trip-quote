import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { AiProviderId } from "./catalog";

/**
 * One interface for every AI provider. Feature code never talks to a vendor
 * API directly — it builds an AiRequest and gets back text + token usage.
 * Keys are passed in per call (from the server config) and never logged.
 */
export type AiPart =
  | { type: "text"; text: string }
  | { type: "image"; mediaType: "image/png" | "image/jpeg" | "image/webp" | "image/gif"; data: string }
  | { type: "pdf"; data: string; name: string };

export interface AiMessage { role: "user" | "assistant"; content: string | AiPart[] }

export interface AiRequest {
  system: string;
  messages: AiMessage[];
  maxTokens: number;
  /** Strict JSON Schema for structured output. */
  json?: Record<string, unknown>;
  effort?: "low" | "medium" | "high";
  signal?: AbortSignal;
}

export interface AiResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
  stop: "end" | "max_tokens" | "refusal" | "other";
}

export interface AiConnection { provider: AiProviderId; model: string; apiKey: string }

export class AiError extends Error {
  constructor(public code: "not_configured" | "invalid_key" | "rate_limited" | "quota" | "forbidden" | "bad_request" | "timeout" | "provider" | "invalid_output" | "refused" | "too_large", message: string, public status = 502) {
    super(message);
  }
}

const TIMEOUT = 90_000;
const partsOf = (c: AiMessage["content"]): AiPart[] => (typeof c === "string" ? [{ type: "text", text: c }] : c);

// ── Anthropic (official SDK) ─────────────────────────────────────────
const FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-sonnet-5-5", "claude-opus-5", "claude-fable-5-1", "claude-fable-5-2"]);

function anthropicBody(model: string, req: AiRequest) {
  const content = (m: AiMessage): Anthropic.Beta.BetaContentBlockParam[] =>
    partsOf(m.content).map((p) =>
      p.type === "text" ? { type: "text" as const, text: p.text }
        : p.type === "image" ? { type: "image" as const, source: { type: "base64" as const, media_type: p.mediaType, data: p.data } }
          : { type: "document" as const, source: { type: "base64" as const, media_type: "application/pdf" as const, data: p.data }, title: p.name.slice(0, 200) },
    );
  const fallback = FALLBACK_MODELS.has(model);
  return {
    model,
    max_tokens: req.maxTokens,
    system: req.system,
    messages: req.messages.map((m) => ({ role: m.role, content: content(m) })),
    output_config: { ...(req.effort ? { effort: req.effort } : {}), ...(req.json ? { format: { type: "json_schema" as const, schema: req.json } } : {}) },
    // On a safety decline, let the API retry on a suitable fallback model in the same call.
    ...(fallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
  };
}

function anthropicError(e: unknown): AiError {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return new AiError("invalid_key", "The AI provider rejected the API key. Check it in AI settings.", 502);
  if (e instanceof Anthropic.RateLimitError) return new AiError("rate_limited", "The AI provider is rate-limiting requests. Try again in a minute.", 429);
  if (e instanceof Anthropic.NotFoundError) return new AiError("bad_request", "The selected AI model isn't available for this key. Choose another model in AI settings.", 502);
  if (e instanceof Anthropic.BadRequestError) return new AiError("bad_request", "The AI provider couldn't process this request (the file may be unreadable or too large).", 400);
  if (e instanceof Anthropic.APIConnectionTimeoutError) return new AiError("timeout", "The AI request timed out. Please try again.", 504);
  if (e instanceof Anthropic.APIUserAbortError) return new AiError("timeout", "Request cancelled.", 499);
  if (e instanceof Anthropic.APIError) return new AiError("provider", "The AI provider returned an error. Please try again.", 502);
  return new AiError("provider", "Couldn't reach the AI provider. Please try again.", 502);
}

const anthropicStop = (s: string | null | undefined): AiResult["stop"] => (s === "end_turn" ? "end" : s === "max_tokens" ? "max_tokens" : s === "refusal" ? "refusal" : "other");
const textOf = (blocks: Anthropic.Beta.BetaContentBlock[]) => blocks.map((b) => (b.type === "text" ? b.text : "")).join("");

async function anthropicGenerate(c: AiConnection, req: AiRequest): Promise<AiResult> {
  const client = new Anthropic({ apiKey: c.apiKey, timeout: TIMEOUT, maxRetries: 1 });
  try {
    const msg = await client.beta.messages.create(anthropicBody(c.model, req) as Anthropic.Beta.MessageCreateParamsNonStreaming, { signal: req.signal });
    return { text: textOf(msg.content), inputTokens: msg.usage.input_tokens + (msg.usage.cache_read_input_tokens ?? 0), outputTokens: msg.usage.output_tokens, stop: anthropicStop(msg.stop_reason) };
  } catch (e) {
    throw anthropicError(e);
  }
}

async function anthropicStream(c: AiConnection, req: AiRequest, onText: (t: string) => void): Promise<AiResult> {
  const client = new Anthropic({ apiKey: c.apiKey, timeout: TIMEOUT, maxRetries: 1 });
  try {
    const stream = client.beta.messages.stream(anthropicBody(c.model, req) as Anthropic.Beta.MessageCreateParamsStreaming, { signal: req.signal });
    for await (const ev of stream) {
      if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") onText(ev.delta.text);
    }
    const msg = await stream.finalMessage();
    return { text: textOf(msg.content), inputTokens: msg.usage.input_tokens + (msg.usage.cache_read_input_tokens ?? 0), outputTokens: msg.usage.output_tokens, stop: anthropicStop(msg.stop_reason) };
  } catch (e) {
    throw anthropicError(e);
  }
}

// ── OpenAI (REST) ────────────────────────────────────────────────────
function openaiBody(model: string, req: AiRequest, stream: boolean) {
  const content = (m: AiMessage) => {
    const parts = partsOf(m.content);
    if (m.role === "assistant") return parts.map((p) => (p.type === "text" ? p.text : "")).join("");
    return parts.map((p) =>
      p.type === "text" ? { type: "text", text: p.text }
        : p.type === "image" ? { type: "image_url", image_url: { url: `data:${p.mediaType};base64,${p.data}` } }
          : { type: "file", file: { filename: p.name.slice(0, 120) || "document.pdf", file_data: `data:application/pdf;base64,${p.data}` } },
    );
  };
  return {
    model,
    max_tokens: req.maxTokens,
    stream,
    ...(stream ? { stream_options: { include_usage: true } } : {}),
    ...(req.json ? { response_format: { type: "json_schema", json_schema: { name: "result", strict: true, schema: req.json } } } : {}),
    messages: [{ role: "system", content: req.system }, ...req.messages.map((m) => ({ role: m.role, content: content(m) }))],
  };
}

async function httpError(res: Response): Promise<AiError> {
  await res.text().catch(() => ""); // drain; body may echo input, so it's not logged
  if (res.status === 401 || res.status === 403) return new AiError("invalid_key", "The AI provider rejected the API key. Check it in AI settings.", 502);
  if (res.status === 429) return new AiError("rate_limited", "The AI provider is rate-limiting requests (or the key is out of credit). Try again later.", 429);
  if (res.status === 404) return new AiError("bad_request", "The selected AI model isn't available for this key. Choose another model in AI settings.", 502);
  if (res.status === 400 || res.status === 413) return new AiError("bad_request", "The AI provider couldn't process this request (the file may be unreadable or too large).", 400);
  return new AiError("provider", "The AI provider returned an error. Please try again.", 502);
}

async function* sseLines(res: Response): AsyncGenerator<string> {
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (line.startsWith("data:")) yield line.slice(5).trim();
    }
  }
}

const withTimeout = (s?: AbortSignal) => (s ? AbortSignal.any([s, AbortSignal.timeout(TIMEOUT)]) : AbortSignal.timeout(TIMEOUT));
const netError = (e: unknown) => (e instanceof AiError ? e : (e as Error)?.name === "TimeoutError" || (e as Error)?.name === "AbortError" ? new AiError("timeout", "The AI request timed out. Please try again.", 504) : new AiError("provider", "Couldn't reach the AI provider. Please try again.", 502));
const openaiStop = (s: string | undefined): AiResult["stop"] => (s === "stop" ? "end" : s === "length" ? "max_tokens" : s === "content_filter" ? "refusal" : "other");

async function openaiCall(c: AiConnection, req: AiRequest, onText?: (t: string) => void): Promise<AiResult> {
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${c.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(openaiBody(c.model, req, Boolean(onText))),
      signal: withTimeout(req.signal),
    });
    if (!res.ok) throw await httpError(res);
    if (!onText) {
      const j = await res.json();
      const choice = j.choices?.[0];
      if (choice?.message?.refusal) return { text: "", inputTokens: j.usage?.prompt_tokens ?? 0, outputTokens: j.usage?.completion_tokens ?? 0, stop: "refusal" };
      return { text: String(choice?.message?.content ?? ""), inputTokens: j.usage?.prompt_tokens ?? 0, outputTokens: j.usage?.completion_tokens ?? 0, stop: openaiStop(choice?.finish_reason) };
    }
    let text = "", input = 0, output = 0, finish: string | undefined;
    for await (const data of sseLines(res)) {
      if (data === "[DONE]") break;
      try {
        const j = JSON.parse(data);
        const delta = j.choices?.[0]?.delta?.content;
        if (delta) { text += delta; onText(delta); }
        finish = j.choices?.[0]?.finish_reason ?? finish;
        if (j.usage) { input = j.usage.prompt_tokens ?? 0; output = j.usage.completion_tokens ?? 0; }
      } catch { /* keep-alive or partial line */ }
    }
    return { text, inputTokens: input, outputTokens: output, stop: openaiStop(finish) };
  } catch (e) {
    throw netError(e);
  }
}

// ── Google Gemini (REST) ─────────────────────────────────────────────
function geminiBody(req: AiRequest) {
  const parts = (m: AiMessage) => partsOf(m.content).map((p) =>
    p.type === "text" ? { text: p.text } : { inline_data: { mime_type: p.type === "pdf" ? "application/pdf" : p.mediaType, data: p.data } },
  );
  return {
    system_instruction: { parts: [{ text: req.json ? `${req.system}\n\nRespond with JSON only, matching this JSON Schema exactly:\n${JSON.stringify(req.json)}` : req.system }] },
    contents: req.messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: parts(m) })),
    generationConfig: { maxOutputTokens: req.maxTokens, ...(req.json ? { responseMimeType: "application/json" } : {}) },
  };
}

const geminiStop = (s: string | undefined): AiResult["stop"] => (s === "STOP" ? "end" : s === "MAX_TOKENS" ? "max_tokens" : s === "SAFETY" || s === "PROHIBITED_CONTENT" ? "refusal" : "other");

async function geminiCall(c: AiConnection, req: AiRequest, onText?: (t: string) => void): Promise<AiResult> {
  const base = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(c.model)}`;
  try {
    const res = await fetch(onText ? `${base}:streamGenerateContent?alt=sse` : `${base}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": c.apiKey, "Content-Type": "application/json" },
      body: JSON.stringify(geminiBody(req)),
      signal: withTimeout(req.signal),
    });
    if (!res.ok) throw await httpError(res);
    const read = (j: { candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[]; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number } }) => ({
      text: (j.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join(""),
      finish: j.candidates?.[0]?.finishReason,
      input: j.usageMetadata?.promptTokenCount,
      output: j.usageMetadata?.candidatesTokenCount,
    });
    if (!onText) {
      const r = read(await res.json());
      return { text: r.text, inputTokens: r.input ?? 0, outputTokens: r.output ?? 0, stop: geminiStop(r.finish) };
    }
    let text = "", input = 0, output = 0, finish: string | undefined;
    for await (const data of sseLines(res)) {
      try {
        const r = read(JSON.parse(data));
        if (r.text) { text += r.text; onText(r.text); }
        finish = r.finish ?? finish;
        input = r.input ?? input;
        output = r.output ?? output;
      } catch { /* partial line */ }
    }
    return { text, inputTokens: input, outputTokens: output, stop: geminiStop(finish) };
  } catch (e) {
    throw netError(e);
  }
}

// ── Public API ───────────────────────────────────────────────────────
export function generate(c: AiConnection, req: AiRequest): Promise<AiResult> {
  if (c.provider === "anthropic") return anthropicGenerate(c, req);
  if (c.provider === "openai") return openaiCall(c, req);
  return geminiCall(c, req);
}

export function streamText(c: AiConnection, req: AiRequest, onText: (t: string) => void): Promise<AiResult> {
  if (c.provider === "anthropic") return anthropicStream(c, req, onText);
  if (c.provider === "openai") return openaiCall(c, req, onText);
  return geminiCall(c, req, onText);
}
