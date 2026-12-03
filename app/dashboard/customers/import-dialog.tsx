"use client";
import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, FileUp, Upload } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { CUSTOMER_FIELDS, buildImportRows, findDuplicates, guessMapping, parseCsv, type CustomerFieldKey } from "@/lib/crm";
import { cn } from "@/lib/utils";
import { importCustomers } from "./actions";

/** CSV import: upload → map columns → preview with validation & duplicates → import. All checks are repeated on the server. */
export function ImportDialog({ open, onClose, existing }: { open: boolean; onClose: () => void; existing: { id: string; full_name: string; email: string | null; phone: string | null }[] }) {
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [rows, setRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<number, CustomerFieldKey | "">>({});
  const [skipDup, setSkipDup] = useState(true);
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ imported: number; duplicates: number; invalid: number } | null>(null);

  const reset = () => { setRows([]); setName(""); setMapping({}); setResult(null); if (file.current) file.current.value = ""; };
  const close = () => { reset(); onClose(); };

  async function load(f: File) {
    if (f.size > 5 * 1024 * 1024) return toast.error("Files up to 5 MB, please.");
    const parsed = parseCsv(await f.text());
    if (parsed.length < 2) return toast.error("The file needs a header row and at least one customer.");
    setName(f.name);
    setRows(parsed);
    setMapping(guessMapping(parsed[0]!));
    setResult(null);
  }

  const headers = rows[0] ?? [];
  const built = useMemo(() => (rows.length ? buildImportRows(rows.slice(1), mapping) : []), [rows, mapping]);
  const preview = useMemo(() => {
    const pool = [...existing];
    return built.map((b) => {
      const dup = b.errors.length ? [] : findDuplicates(b.row, pool);
      if (!b.errors.length && !dup.length) pool.push({ id: `new-${b.line}`, ...b.row });
      return { ...b, dup: dup[0] ?? null };
    });
  }, [built, existing]);
  const valid = preview.filter((p) => !p.errors.length);
  const dups = valid.filter((p) => p.dup);
  const toImport = skipDup ? valid.filter((p) => !p.dup) : valid;
  const hasName = Object.values(mapping).includes("full_name") || (Object.values(mapping).includes("first_name"));

  function run() {
    start(async () => {
      const res = await importCustomers(toImport.map((p) => p.row), { skipDuplicates: skipDup });
      if (!res.ok) return void toast.error(res.error);
      setResult(res);
      toast.success(`Imported ${res.imported} customer${res.imported === 1 ? "" : "s"}`);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onClose={close} title="Import customers" description="Upload a CSV file exported from Excel, Google Sheets or another CRM." wide
      footer={result ? <Button onClick={close}>Done</Button> : rows.length ? <><Button variant="ghost" onClick={reset}>Choose another file</Button><Button onClick={run} loading={pending} disabled={!hasName || toImport.length === 0}>Import {toImport.length} customer{toImport.length === 1 ? "" : "s"}</Button></> : undefined}>
      {result ? (
        <div className="py-6 text-center">
          <CheckCircle2 className="mx-auto size-10 text-success" />
          <p className="mt-3 font-medium">{result.imported} customer{result.imported === 1 ? "" : "s"} imported</p>
          <p className="mt-1 text-sm text-muted-foreground">{result.duplicates ? `${result.duplicates} duplicate${result.duplicates === 1 ? "" : "s"} skipped. ` : ""}{result.invalid ? `${result.invalid} invalid row${result.invalid === 1 ? "" : "s"} skipped.` : ""}</p>
        </div>
      ) : !rows.length ? (
        <label
          className="flex cursor-pointer flex-col items-center rounded-xl border-2 border-dashed px-6 py-12 text-center transition hover:border-primary/50 hover:bg-muted/40"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) void load(f); }}
        >
          <Upload className="size-8 text-muted-foreground" />
          <p className="mt-3 font-medium">Drop a CSV file here, or click to choose</p>
          <p className="mt-1 text-sm text-muted-foreground">Columns like Name, Email, Phone, Country, Tags and Notes are detected automatically.</p>
          <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); }} />
        </label>
      ) : (
        <div className="space-y-5">
          <p className="flex items-center gap-2 text-sm"><FileUp className="size-4 text-muted-foreground" /><b className="font-medium">{name}</b> · {rows.length - 1} rows</p>

          <div>
            <p className="mb-2 text-sm font-medium">1. Match your columns</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {headers.map((h, i) => (
                <label key={i} className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm">
                  <span className="min-w-0 flex-1 truncate" title={h}>{h || <i className="text-muted-foreground">Column {i + 1}</i>}</span>
                  <Select value={mapping[i] ?? ""} onChange={(e) => setMapping({ ...mapping, [i]: e.target.value as CustomerFieldKey | "" })} className="h-8 w-36 text-xs" aria-label={`Map column ${h}`}>
                    <option value="">Skip</option>
                    {CUSTOMER_FIELDS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
                  </Select>
                </label>
              ))}
            </div>
            {!hasName && <p className="mt-2 flex items-center gap-1.5 text-xs text-danger"><AlertTriangle className="size-3.5" /> Map a column to “Full name” (or First/Last name).</p>}
          </div>

          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">2. Preview</p>
              <p className="text-xs text-muted-foreground">{valid.length} valid · {preview.length - valid.length} with errors · {dups.length} possible duplicates</p>
            </div>
            <div className="scroll-thin max-h-64 overflow-auto rounded-lg border">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-card text-left text-muted-foreground"><tr><th className="px-2.5 py-2 font-medium">Line</th><th className="px-2.5 py-2 font-medium">Name</th><th className="px-2.5 py-2 font-medium">Email</th><th className="px-2.5 py-2 font-medium">Phone</th><th className="px-2.5 py-2 font-medium">Check</th></tr></thead>
                <tbody className="divide-y">
                  {preview.slice(0, 100).map((p) => (
                    <tr key={p.line} className={cn(p.errors.length ? "bg-danger/5" : p.dup && "bg-amber-50/60 dark:bg-amber-950/20")}>
                      <td className="px-2.5 py-1.5 text-muted-foreground">{p.line}</td>
                      <td className="px-2.5 py-1.5">{p.row.full_name || "—"}</td>
                      <td className="px-2.5 py-1.5">{p.row.email ?? "—"}</td>
                      <td className="px-2.5 py-1.5">{p.row.phone ?? "—"}</td>
                      <td className="px-2.5 py-1.5">{p.errors.length ? <span className="text-danger">{p.errors.join(", ")}</span> : p.dup ? <span className="text-amber-700 dark:text-amber-400">Same {p.dup.reason} as {p.dup.match.full_name}</span> : <span className="text-success">OK</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {preview.length > 100 && <p className="mt-1 text-xs text-muted-foreground">Showing the first 100 of {preview.length} rows.</p>}
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={skipDup} onChange={(e) => setSkipDup(e.target.checked)} className="accent-[var(--primary)]" />
            Skip possible duplicates (same email or phone as an existing customer)
          </label>
        </div>
      )}
    </Dialog>
  );
}
