/**
 * Tiny, safe Markdown renderer for help articles and AI replies (headings,
 * lists, tables, bold, italics, inline code, links, images). Produces React elements — no raw
 * HTML is ever injected, so article content can't run scripts.
 */
import type { ReactNode } from "react";

const SAFE_URL = /^(\/(?!\/)|https:\/\/)/;

function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(!\[([^\]]*)\]\(([^)\s]+)\))|(\[([^\]]+)\]\(([^)\s]+)\))|(\*\*([^*]+)\*\*)|(\*([^*]+)\*)|(`([^`]+)`)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const k = `${key}-${i++}`;
    if (m[1]) {
      if (SAFE_URL.test(m[3]!)) out.push(<img key={k} src={m[3]} alt={m[2]} loading="lazy" className="my-4 w-full rounded-lg border shadow-sm" />);
    } else if (m[4]) {
      const href = m[6]!;
      out.push(SAFE_URL.test(href) ? <a key={k} href={href} className="font-medium text-primary underline-offset-2 hover:underline" {...(href.startsWith("https://") ? { target: "_blank", rel: "noreferrer" } : {})}>{m[5]}</a> : m[5]);
    } else if (m[7]) out.push(<strong key={k} className="font-semibold">{m[8]}</strong>);
    else if (m[9]) out.push(<em key={k}>{m[10]}</em>);
    else if (m[11]) out.push(<code key={k} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.9em]">{m[12]}</code>);
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const cells = (row: string) => row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());

export function Markdown({ source }: { source: string }) {
  const lines = source.replace(/\r\n?/g, "\n").trim().split("\n");
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let para: string[] = [];
  let table: string[] = [];
  const flushTable = () => {
    if (!table.length) return;
    const rows = table; table = [];
    const k = `t${blocks.length}`;
    // A real table needs a header and a --- separator; otherwise keep the lines as text.
    if (rows.length < 2 || !TABLE_SEP.test(rows[1]!)) { para.push(...rows.map((r) => r.trim())); return; }
    const head = cells(rows[0]!);
    const body = rows.slice(2).map(cells);
    const align = cells(rows[1]!).map((c) => (c.endsWith(":") ? (c.startsWith(":") ? "center" : "end") : "start") as "start" | "center" | "end");
    blocks.push(
      <div key={k} className="my-3 overflow-x-auto rounded-lg border">
        <table className="w-full border-collapse text-[0.92em]">
          <thead className="bg-muted/50"><tr>{head.map((c, i) => <th key={i} style={{ textAlign: align[i] ?? "start" }} className="border-b px-3 py-2 font-semibold whitespace-nowrap">{inline(c, `${k}h${i}`)}</th>)}</tr></thead>
          <tbody>{body.map((r, ri) => <tr key={ri} className="border-b last:border-b-0">{head.map((_, ci) => <td key={ci} style={{ textAlign: align[ci] ?? "start" }} className="px-3 py-1.5 tabular-nums">{inline(r[ci] ?? "", `${k}-${ri}-${ci}`)}</td>)}</tr>)}</tbody>
        </table>
      </div>,
    );
  };
  const flushPara = () => { if (para.length) { blocks.push(<p key={`p${blocks.length}`} className="my-3 leading-relaxed">{inline(para.join(" "), `p${blocks.length}`)}</p>); para = []; } };
  const flushList = () => {
    if (!list) return;
    const Tag = list.ordered ? "ol" : "ul";
    blocks.push(<Tag key={`l${blocks.length}`} className={list.ordered ? "my-3 list-decimal space-y-1.5 ps-6" : "my-3 list-disc space-y-1.5 ps-6"}>{list.items.map((it, i) => <li key={i} className="leading-relaxed">{inline(it, `l${blocks.length}-${i}`)}</li>)}</Tag>);
    list = null;
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (TABLE_ROW.test(line)) { flushPara(); flushList(); table.push(line); continue; }
    flushTable();
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    const ol = /^\s*\d+\.\s+(.*)$/.exec(line);
    const ul = /^\s*[-*]\s+(.*)$/.exec(line);
    if (!line.trim()) { flushPara(); flushList(); continue; }
    if (h) {
      flushPara(); flushList();
      const level = h[1]!.length;
      const cls = level === 1 ? "mt-8 mb-3 text-2xl font-semibold tracking-tight" : level === 2 ? "mt-7 mb-2 text-lg font-semibold tracking-tight" : "mt-5 mb-2 font-semibold";
      blocks.push(level === 1 ? <h2 key={`h${blocks.length}`} className={cls}>{inline(h[2]!, `h${blocks.length}`)}</h2> : level === 2 ? <h3 key={`h${blocks.length}`} className={cls}>{inline(h[2]!, `h${blocks.length}`)}</h3> : <h4 key={`h${blocks.length}`} className={cls}>{inline(h[2]!, `h${blocks.length}`)}</h4>);
    } else if (ol || ul) {
      flushPara();
      const ordered = Boolean(ol);
      if (!list || list.ordered !== ordered) { flushList(); list = { ordered, items: [] }; }
      list.items.push((ol ?? ul)![1]!);
    } else {
      flushList();
      para.push(line.trim());
    }
  }
  flushTable(); flushPara(); flushList();
  return <div className="text-[15px] text-foreground/90">{blocks}</div>;
}

/** Plain-text version (for search snippets and the AI assistant's context). */
export const markdownToText = (s: string) => s.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[*`#>]/g, "").replace(/\n{3,}/g, "\n\n").trim();
