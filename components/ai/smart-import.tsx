"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, FileText, ImageIcon, ScanLine, Square, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, Select, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { takeHomeHandoff } from "@/lib/home/handoff";
import { aiUpload, AiClientError, handoffUrl, writeHandoff } from "@/lib/ai/client";
import type { ImportResult } from "@/lib/ai/schemas";
import type { AiStatus } from "@/lib/ai/status";
import { AiBadge, AiUnavailable, ErrorNote, Thinking } from "./parts";
import { ImportResults, rowsFromImport, rowsToItems, type ImportRow } from "./import-results";

/**
 * Smart Import: drop screenshots, photos or PDFs of flight confirmations,
 * hotel reservations, supplier offers or packages → editable services.
 * Files are read in memory for this request only and are never stored.
 */
const ACCEPT = "image/png,image/jpeg,image/webp,image/gif,application/pdf";
const MAX_FILES = 5;
const MAX_FILE = 8 * 1024 * 1024;

export function SmartImport({ status, quotes, defaultMarkup, initialTarget }: { status: AiStatus; quotes: { id: string; title: string }[]; defaultMarkup: number; initialTarget?: string | null }) {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ result: ImportResult; files: string[] } | null>(null);
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [target, setTarget] = useState(initialTarget && quotes.some((q) => q.id === initialTarget) ? initialTarget : "new");
  const input = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    const urls = files.map((f) => (f.type.startsWith("image/") ? URL.createObjectURL(f) : ""));
    setPreviews(urls);
    return () => urls.forEach((u) => u && URL.revokeObjectURL(u));
  }, [files]);

  // Paste screenshots straight from the clipboard
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const pasted = [...(e.clipboardData?.files ?? [])];
      if (pasted.length) { e.preventDefault(); add(pasted); }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  });

  function add(list: File[]) {
    setError("");
    const ok = list.filter((f) => ACCEPT.split(",").includes(f.type));
    if (ok.length < list.length) setError("Some files were skipped — use PNG, JPG, WEBP, GIF or PDF.");
    const big = ok.find((f) => f.size > MAX_FILE);
    if (big) setError(`“${big.name}” is over 8 MB.`);
    setFiles((cur) => [...cur, ...ok.filter((f) => f.size <= MAX_FILE)].slice(0, MAX_FILES));
  }

  // Hand-off from the Home command center: attached files + note, run straight away if the agent confirmed the AI request there.
  useEffect(() => {
    const h = takeHomeHandoff("ai_import");
    if (!h) return;
    const ok = h.files.filter((f) => ACCEPT.split(",").includes(f.type) && f.size <= MAX_FILE).slice(0, MAX_FILES);
    if (ok.length) setFiles(ok);
    if (h.text) setNote(h.text.slice(0, 2000));
    if (h.autorun && ok.length && status.available) void extract(ok, h.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function extract(list: File[] = files, noteText: string = note) {
    setBusy(true);
    setError("");
    const ac = new AbortController();
    abort.current = ac;
    const form = new FormData();
    list.forEach((f) => form.append("files", f));
    if (noteText.trim()) form.append("note", noteText);
    try {
      const res = await aiUpload<{ result: ImportResult; files: string[] }>("/api/ai/import", form, ac.signal);
      setResult(res);
      setRows(rowsFromImport(res.result));
    } catch (e) {
      if (!(e instanceof AiClientError && e.code === "aborted")) setError(e instanceof Error ? e.message : "Import failed.");
    } finally {
      setBusy(false);
    }
  }

  function apply() {
    if (!result) return;
    const items = rowsToItems(rows);
    const t = result.result.trip;
    writeHandoff({
      target,
      source: "smart_import",
      ...(target === "new" ? { fields: { title: t.destination ? `${t.destination} trip` : "Imported trip", destination: t.destination ?? "", start_date: t.start_date, end_date: t.end_date, adults: t.adults, children: t.children, currency: result.result.currency, notes_internal: "Services imported with TripQuote AI Smart Import — verify against the original documents." } } : {}),
      items,
      checks: [...result.result.warnings, ...result.result.missing].slice(0, 6),
    });
    router.push(handoffUrl(target));
  }

  if (!status.available) return <div data-tour="si-unavailable"><AiUnavailable reason={status.reason ?? ""} code={status.reasonCode} canManage={status.canManage} /></div>;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <Card>
        <CardContent className="space-y-4 p-5">
          <div
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); add([...e.dataTransfer.files]); }}
            onClick={() => input.current?.click()}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.current?.click(); } }}
            role="button"
            tabIndex={0}
            aria-label="Upload files"
            data-tour="si-drop"
            className={cn("grid cursor-pointer place-items-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors", drag ? "border-primary bg-primary-soft/60" : "hover:border-primary/40 hover:bg-muted/40")}
          >
            <input ref={input} type="file" accept={ACCEPT} multiple hidden onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ""; }} />
            <span className="grid size-11 place-items-center rounded-xl bg-primary-soft text-primary"><Upload className="size-5" /></span>
            <p className="mt-3 text-sm font-medium">Drop files, click to browse, or paste a screenshot</p>
            <p className="mt-1 text-xs text-muted-foreground">Flight confirmations, hotel reservations, supplier offers, packages · PNG, JPG, WEBP, PDF · up to {MAX_FILES} files, 8 MB each</p>
          </div>

          {files.length > 0 && (
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {files.map((f, i) => (
                <li key={`${f.name}-${i}`} className="group relative overflow-hidden rounded-lg border bg-muted/40">
                  {previews[i] ? <img src={previews[i]} alt="" className="h-24 w-full object-cover object-top" /> : <div className="grid h-24 place-items-center text-muted-foreground"><FileText className="size-7" /></div>}
                  <p className="flex items-center gap-1 truncate border-t bg-card px-2 py-1 text-[11px]">{f.type === "application/pdf" ? <FileText className="size-3 shrink-0" /> : <ImageIcon className="size-3 shrink-0" />}<span className="truncate">{f.name}</span></p>
                  <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} className="absolute end-1 top-1 grid size-6 place-items-center rounded-full bg-background/90 shadow opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100" aria-label={`Remove ${f.name}`}><X className="size-3.5" /></button>
                </li>
              ))}
            </ul>
          )}

          <Field label="Note for the AI (optional)"><Textarea data-tour="si-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. “Only the return flights and the second hotel”" className="min-h-[60px]" maxLength={2000} /></Field>
          <div data-tour="si-extract" className="flex items-center gap-2">
            {busy ? <Button variant="outline" onClick={() => abort.current?.abort()}><Square className="size-4" /> Cancel</Button> : <Button onClick={() => extract()} disabled={!files.length}><ScanLine className="size-4" /> Extract services</Button>}
            {files.length > 0 && !busy && <Button variant="ghost" onClick={() => { setFiles([]); setResult(null); setRows([]); }}>Clear</Button>}
          </div>
          {error && <ErrorNote message={error} />}
          <p className="text-[11.5px] leading-relaxed text-muted-foreground">Files are read for this request only and are not stored. Passenger names, passport and card numbers are not extracted. Anything unclear is flagged for you instead of guessed.</p>
        </CardContent>
      </Card>

      <div data-tour="si-results" className="min-w-0">
        {busy ? (
          <Card><CardContent className="p-5"><Thinking label="Reading your documents…" lines={5} /></CardContent></Card>
        ) : result ? (
          <Card className="animate-[fade-up_250ms_ease-out]">
            <CardContent className="space-y-4 p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">Extracted services</p>
                <AiBadge label="AI extraction" />
              </div>
              <ImportResults result={result.result} files={result.files} rows={rows} onRows={setRows} defaultMarkup={defaultMarkup} />
              <div className="flex flex-wrap items-end gap-2 border-t pt-4">
                <Field label="Add to" className="min-w-[220px] flex-1 sm:flex-none">
                  <Select value={target} onChange={(e) => setTarget(e.target.value)}>
                    <option value="new">A new quotation</option>
                    {quotes.map((q) => <option key={q.id} value={q.id}>{q.title}</option>)}
                  </Select>
                </Field>
                <Button onClick={apply} disabled={!rowsToItems(rows).length}>Add {rowsToItems(rows).length} service{rowsToItems(rows).length === 1 ? "" : "s"} <ArrowRight className="size-4" /></Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="grid h-full min-h-[280px] place-items-center rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
            <div><ScanLine className="mx-auto mb-3 size-8 opacity-60" />Extracted flights, hotels, transfers and activities will appear here for you to check and edit.</div>
          </div>
        )}
      </div>
    </div>
  );
}
