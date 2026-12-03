"use client";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Bookmark, Check, Copy, MessageCircle, RefreshCw, Sparkles, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Select, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { AI_LANGUAGES, WRITE_KINDS, WRITE_TONES, isRtl, type AiLanguage, type WriteKind, type WriteTone } from "@/lib/ai/catalog";
import { aiStream, AiClientError } from "@/lib/ai/client";
import { saveLibraryItem } from "@/app/dashboard/library/actions";
import { AiBadge, ErrorNote } from "./parts";

/**
 * Writing Assistant. Streams a draft into an editable box. Nothing is ever
 * sent from here: copying or opening WhatsApp is the agent's explicit action.
 */
export function Writer({ quoteId, customerId, defaultKind = "customer_message", kinds, compact, onUseAsIntro, autoStart }: {
  quoteId?: string | null; customerId?: string | null; defaultKind?: WriteKind; kinds?: WriteKind[]; compact?: boolean;
  onUseAsIntro?: (text: string) => void; autoStart?: boolean;
}) {
  const [kind, setKind] = useState<WriteKind>(defaultKind);
  const [tone, setTone] = useState<WriteTone>("warm");
  const [language, setLanguage] = useState<AiLanguage>("en");
  const [instructions, setInstructions] = useState("");
  const [source, setSource] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const started = useRef(false);
  const rtl = isRtl(language);

  async function generate() {
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    setBusy(true);
    setError("");
    setText("");
    try {
      await aiStream("/api/ai/write", { kind, tone, language, quote_id: quoteId ?? null, customer_id: customerId ?? null, instructions: instructions || null, source_text: source || null }, setText, ac.signal);
    } catch (e) {
      const partial = (e as { partial?: string }).partial;
      if (partial) setText(partial);
      if (!(e instanceof AiClientError && e.code === "aborted")) setError(e instanceof Error ? e.message : "The AI request failed.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (autoStart && !started.current) { started.current = true; void generate(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function copy() {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  async function saveTemplate() {
    const title = window.prompt("Name this template", kind === "policy" ? "Standard cancellation policy" : "Message template");
    if (!title?.trim()) return;
    const res = await saveLibraryItem(kind === "policy" ? { kind: "policy", title: title.trim(), data: { text } } : { kind: "description", title: title.trim(), data: { text } });
    if (res.ok) toast.success("Saved to your library");
    else toast.error(res.error);
  }

  const options = kinds ?? (Object.keys(WRITE_KINDS) as WriteKind[]);

  return (
    <div className="space-y-3">
      <div className={cn("grid gap-2", compact ? "grid-cols-3" : "sm:grid-cols-3")}>
        <Field label="Write"><Select value={kind} onChange={(e) => setKind(e.target.value as WriteKind)} className={compact ? "h-8 text-[13px]" : ""}>{options.map((k) => <option key={k} value={k}>{WRITE_KINDS[k]}</option>)}</Select></Field>
        <Field label="Tone"><Select value={tone} onChange={(e) => setTone(e.target.value as WriteTone)} className={compact ? "h-8 text-[13px]" : ""}>{(Object.keys(WRITE_TONES) as WriteTone[]).map((t) => <option key={t} value={t}>{WRITE_TONES[t]}</option>)}</Select></Field>
        <Field label="Language"><Select value={language} onChange={(e) => setLanguage(e.target.value as AiLanguage)} className={compact ? "h-8 text-[13px]" : ""}>{(Object.keys(AI_LANGUAGES) as AiLanguage[]).map((l) => <option key={l} value={l}>{AI_LANGUAGES[l]}</option>)}</Select></Field>
      </div>
      {!compact && (
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Instructions (optional)"><Textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="e.g. mention the early-booking deadline, keep it short" className="min-h-[64px]" /></Field>
          <Field label="Text to rewrite or translate (optional)"><Textarea value={source} onChange={(e) => setSource(e.target.value)} placeholder="Paste your own text to polish or translate" className="min-h-[64px]" /></Field>
        </div>
      )}
      {compact && <Textarea value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Instructions (optional)" aria-label="Instructions" className="min-h-[44px] text-[13px]" />}
      <div className="flex flex-wrap gap-2">
        {busy ? (
          <Button size="sm" variant="outline" onClick={() => abort.current?.abort()}><Square className="size-3.5" /> Stop</Button>
        ) : (
          <Button size="sm" onClick={generate}>{text ? <RefreshCw className="size-3.5" /> : <Sparkles className="size-3.5" />} {text ? "Regenerate" : "Write it"}</Button>
        )}
      </div>
      {error && <ErrorNote message={error} />}
      {(text || busy) && (
        <div className="space-y-2 animate-[fade-up_200ms_ease-out]">
          <div className="flex items-center justify-between"><AiBadge /><span className="text-[11px] text-muted-foreground">Edit freely — nothing is sent until you send it.</span></div>
          <Textarea value={text} onChange={(e) => setText(e.target.value)} dir={rtl ? "rtl" : "ltr"} lang={language} aria-label="Generated text" className={cn("min-h-[160px] text-[13.5px] leading-relaxed", rtl && "text-right")} aria-busy={busy} />
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="outline" className="h-7 text-xs" disabled={!text || busy} onClick={copy}>{copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} {copied ? "Copied" : "Copy"}</Button>
            {kind === "whatsapp" && <Button asChild size="sm" variant="outline" className="h-7 text-xs"><a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" aria-disabled={!text || busy}><MessageCircle className="size-3.5" /> Open in WhatsApp</a></Button>}
            {onUseAsIntro && kind === "description" && <Button size="sm" variant="outline" className="h-7 text-xs" disabled={!text || busy} onClick={() => onUseAsIntro(text)}>Use as introduction</Button>}
            {(kind === "policy" || kind === "description") && <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={!text || busy} onClick={saveTemplate}><Bookmark className="size-3.5" /> Save to library</Button>}
          </div>
        </div>
      )}
    </div>
  );
}
