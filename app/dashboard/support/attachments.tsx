"use client";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { FileText, Loader2, Paperclip, X } from "lucide-react";
// The browser Supabase client is loaded only when needed (uploads / sign-in security), keeping it out of the page bundle.
const browserClient = () => import("@/lib/supabase/client").then((m) => m.createClient());
import { ATTACHMENT_MAX_FILES, ATTACHMENT_TYPES, validateAttachment } from "@/lib/support";

export interface Attachment { path: string; name: string; size: number; type: string }

/** Uploads to the private support bucket under <agency_id>/<random>/; storage rules restrict access to the agency. */
export function AttachmentPicker({ agencyId, value, onChange, onBusyChange }: { agencyId: string; value: Attachment[]; onChange: (a: Attachment[]) => void; onBusyChange?: (busy: boolean) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function add(files: FileList | null) {
    if (!files?.length) return;
    const list = [...files].slice(0, ATTACHMENT_MAX_FILES - value.length);
    if (files.length > list.length) toast.error(`Up to ${ATTACHMENT_MAX_FILES} files per message.`);
    setBusy(true);
    onBusyChange?.(true);
    const supabase = (await browserClient());
    const added: Attachment[] = [];
    for (const f of list) {
      const err = validateAttachment(f);
      if (err) { toast.error(err); continue; }
      const safe = f.name.replace(/[^\w.\-]+/g, "_").slice(-100);
      const path = `${agencyId}/${crypto.randomUUID()}/${safe}`;
      const { error } = await supabase.storage.from("support-attachments").upload(path, f, { contentType: f.type, upsert: false });
      if (error) toast.error(`${f.name}: upload failed.`);
      else added.push({ path, name: f.name.slice(0, 160), size: f.size, type: f.type });
    }
    setBusy(false);
    onBusyChange?.(false);
    if (input.current) input.current.value = "";
    onChange([...value, ...added]);
  }

  return (
    <div>
      {value.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5">
          {value.map((a) => (
            <li key={a.path} className="inline-flex items-center gap-1.5 rounded-md border bg-muted/40 py-1 ps-2 pe-1 text-xs">
              <FileText className="size-3.5 text-muted-foreground" />{a.name}<span className="text-muted-foreground">{Math.ceil(a.size / 1024)} KB</span>
              <button type="button" onClick={() => onChange(value.filter((x) => x.path !== a.path))} className="rounded p-0.5 hover:bg-background" aria-label={`Remove ${a.name}`}><X className="size-3" /></button>
            </li>
          ))}
        </ul>
      )}
      <input ref={input} type="file" multiple hidden accept={ATTACHMENT_TYPES.join(",")} onChange={(e) => void add(e.target.files)} />
      <button type="button" disabled={busy || value.length >= ATTACHMENT_MAX_FILES} onClick={() => input.current?.click()} className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground disabled:opacity-50">
        {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Paperclip className="size-3.5" />} Attach screenshots or files <span className="font-normal">(images, PDF, TXT, CSV · 5 MB each)</span>
      </button>
    </div>
  );
}
