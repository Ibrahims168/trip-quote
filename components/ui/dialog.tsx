"use client";
import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { usePresence } from "@/components/motion/hooks";

/**
 * Accessible modal built on the native <dialog> element: focus trapping,
 * Esc to close and the backdrop come from the browser.
 */
export function Dialog({ open, onClose, title, description, children, className, footer, wide }: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
  wide?: boolean;
}) {
  const ref = React.useRef<HTMLDialogElement>(null);
  // Keep the content during the closing animation (tq-dialog in globals.css).
  const { mounted } = usePresence(open);

  React.useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}
      className={cn(
        "tq-dialog m-auto w-[calc(100%-2rem)] max-w-lg overflow-visible rounded-xl border bg-card p-0 text-foreground shadow-2xl",
        wide && "max-w-2xl",
        className,
      )}
    >
      {mounted && (
        <div className="flex max-h-[min(85dvh,760px)] flex-col">
          <div className="flex items-start justify-between gap-4 border-b px-5 py-4">
            <div>
              <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
              {description && <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p>}
            </div>
            <button type="button" onClick={onClose} className="-me-1 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label="Close">
              <X className="size-4" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer && <div className="flex justify-end gap-2 border-t px-5 py-3">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}
