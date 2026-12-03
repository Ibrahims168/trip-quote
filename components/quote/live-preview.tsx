"use client";
import { useDeferredValue, useEffect, useRef, useState } from "react";
import { ExternalLink, FileText, Monitor, Smartphone, X } from "lucide-react";
import { Segmented } from "@/components/ui/choice";
import { PublicQuoteView } from "./public-quote-view";
import type { PublicQuote } from "@/lib/types";
import { cn } from "@/lib/utils";

type Device = "desktop" | "mobile" | "pdf";
const WIDTH: Record<Device, number> = { desktop: 1120, mobile: 390, pdf: 794 };

/**
 * Renders the real customer page component at a fixed virtual width and
 * scales it to fit the pane. The customer page uses container queries, so
 * "mobile" really is the mobile layout, not a squeezed desktop.
 */
export function LivePreview({ data, publicUrl, onClose }: { data: PublicQuote; publicUrl?: string; onClose: () => void }) {
  const deferred = useDeferredValue(data);
  const [device, setDevice] = useState<Device>("desktop");
  const paneRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const [paneWidth, setPaneWidth] = useState(0);
  const [pageHeight, setPageHeight] = useState(0);

  useEffect(() => {
    const pane = paneRef.current;
    const page = pageRef.current;
    if (!pane || !page) return;
    const ro = new ResizeObserver(() => {
      setPaneWidth(pane.clientWidth);
      setPageHeight(page.scrollHeight);
    });
    ro.observe(pane);
    ro.observe(page);
    return () => ro.disconnect();
  }, []);

  const width = WIDTH[device];
  const available = Math.max(0, paneWidth - 32);
  const scale = available > 0 ? Math.min(1, available / width) : 1;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b bg-card px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-success/60" /><span className="relative inline-flex size-2 rounded-full bg-success" /></span>
          <p className="text-xs font-medium">Live preview</p>
        </div>
        <div className="flex items-center gap-1.5">
          <Segmented
            label="Preview device"
            value={device}
            onChange={setDevice}
            options={[
              { value: "desktop", label: "Desktop", icon: Monitor },
              { value: "mobile", label: "Mobile", icon: Smartphone },
              { value: "pdf", label: "PDF", icon: FileText, hint: "Print / PDF layout" },
            ]}
          />
          {publicUrl && (
            <a href={publicUrl} target="_blank" rel="noreferrer" className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground" title="Open the saved customer page" aria-label="Open the saved customer page">
              <ExternalLink className="size-3.5" />
            </a>
          )}
          <button type="button" onClick={onClose} className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Close preview"><X className="size-4" /></button>
        </div>
      </div>
      <div ref={paneRef} className="scroll-thin min-h-0 flex-1 overflow-auto bg-[repeating-linear-gradient(45deg,transparent_0_10px,color-mix(in_srgb,var(--foreground)_3%,transparent)_10px_11px)] p-4">
        <div style={{ height: pageHeight * scale, width: width * scale }} className="mx-auto overflow-hidden rounded-lg">
          <div
            ref={pageRef}
            aria-label="Customer quotation preview"
            className={cn(
              "@container origin-top-left overflow-hidden bg-white shadow-[0_8px_40px_-12px_rgba(0,0,0,0.25)] ring-1 ring-black/5",
              device === "mobile" ? "rounded-[28px]" : "rounded-lg",
              device === "pdf" && "pdf-sim",
            )}
            style={{ width, transform: `scale(${scale})` }}
            inert
          >
            <PublicQuoteView data={deferred} token="preview" embedded />
          </div>
        </div>
        {device === "pdf" && <p className="mt-3 text-center text-[11px] text-muted-foreground">Approximation of the A4 print layout. Customers download the PDF from their browser.</p>}
      </div>
    </div>
  );
}
