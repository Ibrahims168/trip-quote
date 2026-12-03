/**
 * Only same-site paths are allowed as post-login destinations.
 * Rejects protocol-relative ("//evil.com"), backslash ("/\evil.com" —
 * browsers treat "\" like "/"), and any control characters.
 */
export function safeNextPath(raw: unknown, fallback = "/dashboard/start"): string {
  const s = typeof raw === "string" ? raw : "";
  if (!s.startsWith("/") || s.length > 2000) return fallback;
  if (s.startsWith("//") || s.includes("\\") || /[\u0000-\u001f\u007f]/.test(s)) return fallback;
  try {
    // Final check: resolving against a dummy origin must stay on that origin.
    const u = new URL(s, "https://tripquote.invalid");
    if (u.origin !== "https://tripquote.invalid") return fallback;
    return u.pathname + u.search + u.hash;
  } catch {
    return fallback;
  }
}
