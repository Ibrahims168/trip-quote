import * as React from "react";
import { cn } from "@/lib/utils";

const field =
  "w-full rounded-md border border-input bg-card px-3 text-sm text-foreground shadow-[0_1px_0_rgba(11,27,51,0.03)] transition-colors placeholder:text-muted-foreground/70 focus-visible:border-primary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-60";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn(field, "h-10", className)} {...props} />
));
Input.displayName = "Input";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => <textarea ref={ref} className={cn(field, "min-h-[84px] py-2 leading-relaxed", className)} {...props} />,
);
Textarea.displayName = "Textarea";

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        field,
        "h-10 appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2212%22 height=%2212%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%235b6478%22 stroke-width=%222.5%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[length:12px] bg-[right_0.75rem_center] bg-no-repeat pe-8 rtl:bg-[left_0.75rem_center]",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  ),
);
Select.displayName = "Select";

export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("mb-1.5 block text-[13px] font-medium text-foreground/80", className)} {...props} />;
}

/**
 * Label + control. When the child is a single element, it gets an id and the
 * label points at it (htmlFor), so screen readers announce the label and
 * clicking the label focuses the field. Otherwise the label is still visible.
 */
export function Field({ label, hint, children, className }: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  const autoId = React.useId();
  const hintId = `${autoId}-hint`;
  let control = children;
  let forId: string | undefined;
  if (React.isValidElement<{ id?: string; "aria-describedby"?: string }>(children) && typeof children.type !== "symbol") {
    forId = children.props.id ?? autoId;
    control = React.cloneElement(children, { id: forId, ...(hint ? { "aria-describedby": children.props["aria-describedby"] ?? hintId } : {}) });
  }
  return (
    <div className={className}>
      <Label htmlFor={forId}>{label}</Label>
      {control}
      {hint && <p id={hintId} className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
