/**
 * Minimal structured logger. In production every entry is one JSON line
 * (easy to search in Vercel / any log drain); in development it's readable.
 *
 * Sensitive values are redacted before anything is written, so passwords,
 * tokens, cookies, keys and quotation links never end up in logs.
 */
type Level = "debug" | "info" | "warn" | "error";

const SENSITIVE_KEY = /pass(word)?|secret|token|authorization|cookie|api[-_]?key|service[-_]?role|signature|card|cvc|iban/i;
const SENSITIVE_VALUE: [RegExp, string][] = [
  [/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, "[jwt]"], // JWTs
  [/\b(sk|rk|pk|whsec)_(live|test)_[A-Za-z0-9]{8,}/g, "[stripe-key]"],
  [/\bsb_(secret|publishable)_[A-Za-z0-9_-]{8,}/g, "[supabase-key]"],
  [/\/q\/[a-f0-9]{20,64}/g, "/q/[token]"], // customer quotation links
  [/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [redacted]"],
];

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 5) return "[depth]";
  if (typeof value === "string") {
    let s = value.length > 2000 ? `${value.slice(0, 2000)}…` : value;
    for (const [re, rep] of SENSITIVE_VALUE) s = s.replace(re, rep);
    return s;
  }
  if (value instanceof Error) return { name: value.name, message: redact(value.message, depth + 1), digest: (value as { digest?: string }).digest };
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redact(v, depth + 1));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value).slice(0, 50)) out[k] = SENSITIVE_KEY.test(k) ? "[redacted]" : redact(v, depth + 1);
    return out;
  }
  return value;
}

function write(level: Level, msg: string, ctx?: Record<string, unknown>) {
  if (level === "debug" && process.env.NODE_ENV === "production") return;
  const entry = { level, msg: redact(msg) as string, time: new Date().toISOString(), ...(ctx ? (redact(ctx) as object) : {}) };
  const fn = level === "error" ? console.error : level === "warn" ? console.warn : console.log;
  if (process.env.NODE_ENV === "production") fn(JSON.stringify(entry));
  else fn(`[${level}] ${entry.msg}`, ctx ? redact(ctx) : "");
}

export const log = {
  debug: (msg: string, ctx?: Record<string, unknown>) => write("debug", msg, ctx),
  info: (msg: string, ctx?: Record<string, unknown>) => write("info", msg, ctx),
  warn: (msg: string, ctx?: Record<string, unknown>) => write("warn", msg, ctx),
  error: (msg: string, ctx?: Record<string, unknown>) => write("error", msg, ctx),
};
