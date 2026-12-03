/**
 * Tiny, safe Markdown renderer for help articles (headings, lists, bold,
 * italics, inline code, links, images). Produces React elements — no raw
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

export function Markdown({ source }: { source: string }) {
  const lines = source.replace(/\r\n?/g, "\n").trim().split("\n");
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let para: string[] = [];
  const flushPara = () => { if (para.length) { blocks.push(<p key={`p${blocks.length}`} className="my-3 leading-relaxed">{inline(para.join(" "), `p${blocks.length}`)}</p>); para = []; } };
  const flushList = () => {
    if (!list) return;
    const Tag = list.ordered ? "ol" : "ul";
    blocks.push(<Tag key={`l${blocks.length}`} className={list.ordered ? "my-3 list-decimal space-y-1.5 ps-6" : "my-3 list-disc space-y-1.5 ps-6"}>{list.items.map((it, i) => <li key={i} className="leading-relaxed">{inline(it, `l${blocks.length}-${i}`)}</li>)}</Tag>);
    list = null;
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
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
  flushPara(); flushList();
  return <div className="text-[15px] text-foreground/90">{blocks}</div>;
}

/** Plain-text version (for search snippets and the AI assistant's context). */
export const markdownToText = (s: string) => s.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[*`#>]/g, "").replace(/\n{3,}/g, "\n\n").trim();
