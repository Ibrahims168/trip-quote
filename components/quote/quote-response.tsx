"use client";
import { useEffect, useState } from "react";
import { CheckCircle2, Clock, Download, MessageSquareText, XCircle } from "lucide-react";
import { getDictionary, t } from "@/lib/i18n";
import type { QuoteStatus } from "@/lib/quote-config";

export function ViewTracker({ token }: { token: string }) {
  useEffect(() => {
    const key = `tq-viewed-${token}`;
    // One ping per browser session; the server also de-duplicates events.
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
    fetch(`/api/public/quotes/${token}/view`, { method: "POST", keepalive: true }).catch(() => {});
  }, [token]);
  return null;
}

export function QuoteResponse({ token, status: initialStatus, brand, agencyName, lang, showPdf, disabled }: {
  token: string; status: QuoteStatus; brand: string; agencyName: string; lang: string; showPdf: boolean; disabled?: boolean;
}) {
  const d = getDictionary(lang);
  const [status, setStatus] = useState(initialStatus);
  const [mode, setMode] = useState<null | "accepted" | "rejected" | "changes">(null);
  const [changesSent, setChangesSent] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    if (!mode) return;
    if (mode === "changes") return submitChanges();
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/public/quotes/${token}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ response: mode, note }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.code === "EXPIRED") setStatus("expired");
        else if (data.code === "ALREADY_RESPONDED") setStatus(mode);
        else setError(data.error || d.somethingWrong);
        return;
      }
      setStatus(mode);
      setMode(null);
    } catch {
      setError(d.somethingWrong);
    } finally {
      setBusy(false);
    }
  }

  async function submitChanges() {
    if (note.trim().length < 3) return setError(d.requestChangesHint);
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/public/quotes/${token}/changes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.code === "EXPIRED") setStatus("expired");
        else if (data.code === "TOO_MANY") setError(t(d.tooManyRequests, { agency: agencyName }));
        else setError(data.error || d.somethingWrong);
        return;
      }
      setChangesSent(true);
      setNote("");
      setMode(null);
    } catch {
      setError(d.somethingWrong);
    } finally {
      setBusy(false);
    }
  }

  const pdf = showPdf && (
    <button onClick={() => window.print()} className="flex w-full items-center justify-center gap-2 rounded-lg border py-2.5 text-sm font-medium hover:bg-slate-50">
      <Download className="size-4" /> {d.downloadPdf}
    </button>
  );

  if (status === "accepted" || status === "rejected" || status === "expired") {
    const Icon = status === "accepted" ? CheckCircle2 : status === "rejected" ? XCircle : Clock;
    const title = status === "accepted" ? d.acceptedTitle : status === "rejected" ? d.rejectedTitle : d.expiredTitle;
    const body = status === "accepted" ? d.acceptedBody : status === "rejected" ? d.rejectedBody : d.expiredBody;
    return (
      <div className="space-y-3">
        <div className={`rounded-lg p-4 text-sm ${status === "accepted" ? "bg-emerald-50 text-emerald-900" : status === "rejected" ? "bg-slate-100 text-slate-700" : "bg-amber-50 text-amber-900"}`}>
          <p className="flex items-center gap-2 font-semibold"><Icon className="size-4" /> {title}</p>
          <p className="mt-1">{t(body, { agency: agencyName })}</p>
        </div>
        {pdf}
      </div>
    );
  }

  if (mode) {
    return (
      <div className="space-y-3">
        <label className="block text-sm text-slate-600">
          {mode === "changes" ? d.requestChangesHint : d.noteOptional}
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} className="mt-1.5 min-h-[80px] w-full rounded-lg border px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2" style={{ ["--tw-ring-color" as string]: `${brand}40` }} />
        </label>
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <button onClick={submit} disabled={busy} className="w-full rounded-lg py-3 text-sm font-semibold text-white disabled:opacity-60" style={{ background: mode === "rejected" ? "#475569" : brand }}>
          {busy ? "…" : mode === "accepted" ? d.confirmAccept : mode === "changes" ? d.sendRequest : d.confirmReject}
        </button>
        <button onClick={() => setMode(null)} className="w-full py-1 text-sm text-slate-500 hover:text-slate-800">{d.cancel}</button>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {changesSent && (
        <div className="rounded-lg bg-sky-50 p-3 text-sm text-sky-900" role="status">
          <p className="flex items-center gap-2 font-semibold"><MessageSquareText className="size-4" /> {d.changesSentTitle}</p>
          <p className="mt-1">{t(d.changesSentBody, { agency: agencyName })}</p>
        </div>
      )}
      <button onClick={() => setMode("accepted")} disabled={disabled} className="w-full rounded-lg py-3 text-sm font-semibold text-white shadow-sm transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60" style={{ background: brand }}>
        {d.accept}
      </button>
      <div className="grid grid-cols-2 gap-2.5">
        <button onClick={() => setMode("rejected")} disabled={disabled} className="rounded-lg border py-2.5 text-sm font-medium hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60">{d.reject}</button>
        {showPdf ? (
          <button onClick={() => window.print()} className="flex items-center justify-center gap-1.5 rounded-lg border py-2.5 text-sm font-medium hover:bg-slate-50"><Download className="size-4" /> PDF</button>
        ) : <span />}
      </div>
      <button onClick={() => { setMode("changes"); setError(""); }} disabled={disabled} className="flex w-full items-center justify-center gap-1.5 py-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-60">
        <MessageSquareText className="size-4" /> {d.requestChanges}
      </button>
    </div>
  );
}
