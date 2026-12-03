"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/input";
import { PRIORITIES, TICKET_CATEGORIES, suggestTicketMeta, type Priority, type SupportRule, type TicketCategory } from "@/lib/support";
import { saveSupportAutomation } from "../../ops-actions";

type Template = { name: string; body: string };

export function AutomationEditor({ initialRules, initialTemplates }: { initialRules: SupportRule[]; initialTemplates: Template[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [rules, setRules] = useState(initialRules.map((r) => ({ ...r, text: r.keywords.join(", ") })));
  const [templates, setTemplates] = useState(initialTemplates);
  const [sample, setSample] = useState("");

  const parsed: SupportRule[] = rules.map(({ text, category, priority }) => ({ keywords: text.split(",").map((k) => k.trim().toLowerCase()).filter(Boolean), category, priority }));
  const test = sample.trim() ? suggestTicketMeta(sample, parsed) : null;
  const dirty = JSON.stringify(parsed) !== JSON.stringify(initialRules) || JSON.stringify(templates) !== JSON.stringify(initialTemplates);

  const save = () => start(async () => {
    const r = await saveSupportAutomation({ rules: parsed, templates });
    if (r.ok) { toast.success("Automation saved"); router.refresh(); } else toast.error(r.error);
  });

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <section className="rounded-xl border bg-card">
        <header className="flex items-center justify-between border-b px-5 py-3.5">
          <div><h2 className="text-[15px] font-semibold">Categorization rules</h2><p className="text-xs text-muted-foreground">First matching rule wins. Keywords are comma-separated.</p></div>
          <Button size="sm" variant="outline" onClick={() => setRules([...rules, { keywords: [], text: "", category: "other", priority: "normal" }])}><Plus className="size-3.5" /> Rule</Button>
        </header>
        <ul className="divide-y">
          {rules.map((r, i) => (
            <li key={i} className="grid gap-2 px-5 py-3 sm:grid-cols-[1fr_150px_110px_auto] sm:items-center">
              <Input aria-label="Keywords" value={r.text} placeholder="invoice, refund, card" onChange={(e) => setRules(rules.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
              <Select aria-label="Category" value={r.category} onChange={(e) => setRules(rules.map((x, j) => (j === i ? { ...x, category: e.target.value as TicketCategory } : x)))}>{Object.entries(TICKET_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
              <Select aria-label="Priority" value={r.priority} onChange={(e) => setRules(rules.map((x, j) => (j === i ? { ...x, priority: e.target.value as Priority } : x)))}>{Object.entries(PRIORITIES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>
              <Button size="icon" variant="ghost" aria-label="Remove rule" onClick={() => setRules(rules.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button>
            </li>
          ))}
          {!rules.length && <li className="px-5 py-6 text-sm text-muted-foreground">No rules — new requests default to “Other / Normal”.</li>}
        </ul>
        <div className="border-t bg-muted/30 px-5 py-3">
          <label className="text-xs font-medium" htmlFor="rule-test">Try it</label>
          <Input id="rule-test" value={sample} onChange={(e) => setSample(e.target.value)} placeholder="e.g. My card was charged twice" className="mt-1" />
          {sample.trim() && <p className="mt-1.5 text-xs text-muted-foreground">{test ? <>Suggests <b className="text-foreground">{TICKET_CATEGORIES[test.category]}</b> · <b className={PRIORITIES[test.priority].tone}>{PRIORITIES[test.priority].label}</b></> : "No rule matches."}</p>}
        </div>
      </section>

      <section className="rounded-xl border bg-card">
        <header className="flex items-center justify-between border-b px-5 py-3.5">
          <div><h2 className="text-[15px] font-semibold">Saved replies</h2><p className="text-xs text-muted-foreground">Insert them from the inbox composer.</p></div>
          <Button size="sm" variant="outline" onClick={() => setTemplates([...templates, { name: "", body: "" }])}><Plus className="size-3.5" /> Reply</Button>
        </header>
        <ul className="divide-y">
          {templates.map((t, i) => (
            <li key={i} className="space-y-2 px-5 py-3">
              <div className="flex gap-2">
                <Input aria-label="Name" value={t.name} placeholder="Name" onChange={(e) => setTemplates(templates.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                <Button size="icon" variant="ghost" aria-label="Remove reply" onClick={() => setTemplates(templates.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button>
              </div>
              <Textarea aria-label="Reply text" value={t.body} className="min-h-[80px]" onChange={(e) => setTemplates(templates.map((x, j) => (j === i ? { ...x, body: e.target.value } : x)))} />
            </li>
          ))}
          {!templates.length && <li className="px-5 py-6 text-sm text-muted-foreground">No saved replies yet.</li>}
        </ul>
      </section>

      <div className="sticky bottom-4 flex justify-end xl:col-span-2">
        <Button onClick={save} loading={pending} disabled={!dirty}>Save changes</Button>
      </div>
    </div>
  );
}
