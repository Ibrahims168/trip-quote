"use client";
import { useRef, useState } from "react";
import { Upload, X } from "lucide-react";
import { toast } from "sonner";
// The browser Supabase client is loaded only when needed (uploads / sign-in security), keeping it out of the page bundle.
const browserClient = () => import("@/lib/supabase/client").then((m) => m.createClient());
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { SafeImage } from "@/components/safe-image";
import { cn } from "@/lib/utils";

const MAX = 5 * 1024 * 1024;
const TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/svg+xml"];

/** Paste an image URL or upload to Supabase Storage under <agencyId>/… (enforced by storage RLS). */
export function ImageField({ value, onChange, agencyId, folder = "images", className, compact }: {
  value: string | null | undefined;
  onChange: (url: string | null) => void;
  agencyId: string;
  folder?: string;
  className?: string;
  compact?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function upload(file: File) {
    if (!TYPES.includes(file.type)) return toast.error("Use a PNG, JPG, WEBP, GIF or SVG image.");
    if (file.size > MAX) return toast.error("Images must be 5 MB or smaller.");
    setBusy(true);
    try {
      const supabase = (await browserClient());
      const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
      const path = `${agencyId}/${folder}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from("agency-assets").upload(path, file, { cacheControl: "31536000", upsert: false });
      if (error) throw error;
      const { data } = supabase.storage.from("agency-assets").getPublicUrl(path);
      onChange(data.publicUrl);
    } catch {
      toast.error("Upload failed. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={cn("flex items-center gap-2", className)}>
      {value ? (
        <div className="relative shrink-0">
          <SafeImage src={value} alt="" className={cn("rounded-md border", compact ? "size-10" : "h-14 w-20")} />
          <button type="button" onClick={() => onChange(null)} className="absolute -right-1.5 -top-1.5 grid size-5 place-items-center rounded-full bg-[#0b1b33] text-white" aria-label="Remove image">
            <X className="size-3" />
          </button>
        </div>
      ) : null}
      <Input value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} placeholder="Paste image URL…" className="min-w-0 flex-1" />
      <input ref={ref} type="file" accept={TYPES.join(",")} hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      <Button type="button" variant="outline" size="icon" onClick={() => ref.current?.click()} loading={busy} aria-label="Upload image">
        {!busy && <Upload className="size-4" />}
      </Button>
    </div>
  );
}
