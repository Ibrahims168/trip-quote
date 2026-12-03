/** Fire-and-forget crash report from an error boundary (never throws). */
export function reportClientError(error: Error & { digest?: string }, boundary: string) {
  try {
    const payload = JSON.stringify({
      message: String(error?.message ?? "Unknown error").slice(0, 500),
      digest: error?.digest,
      path: window.location.pathname.replace(/\/q\/[a-f0-9]{20,64}/, "/q/[token]").slice(0, 300),
      boundary,
    });
    if (navigator.sendBeacon) navigator.sendBeacon("/api/client-errors", new Blob([payload], { type: "application/json" }));
    else void fetch("/api/client-errors", { method: "POST", headers: { "Content-Type": "application/json" }, body: payload, keepalive: true });
  } catch {
    /* reporting must never cause another error */
  }
}
