"use client";
import { useEffect } from "react";
import { reportClientError } from "@/lib/report-error";

/** Last-resort error page when the root layout itself fails. Uses inline styles: no app CSS is guaranteed here. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportClientError(error, "global");
  }, [error]);
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif", background: "#fff", color: "#0b1b33" }}>
        <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24 }}>
          <div style={{ maxWidth: 420, textAlign: "center" }}>
            <h1 style={{ fontSize: 20, fontWeight: 600, margin: 0 }}>TripQuote is having trouble</h1>
            <p style={{ fontSize: 14, color: "#475569", marginTop: 8 }}>
              Please try again in a moment. Your saved work is safe.{error.digest ? ` Reference: ${error.digest}` : ""}
            </p>
            <button onClick={reset} style={{ marginTop: 20, height: 40, padding: "0 16px", borderRadius: 6, border: 0, background: "#1d4ed8", color: "#fff", fontSize: 14, fontWeight: 500, cursor: "pointer" }}>
              Try again
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
