"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { BookOpen, Search } from "lucide-react";
import { searchArticles, type ArticleLite } from "@/lib/support";

export function HelpSearch({ articles }: { articles: ArticleLite[] }) {
  const [q, setQ] = useState("");
  const results = useMemo(() => searchArticles(articles, q, 6), [articles, q]);
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search — e.g. download a PDF, change my logo, Smart Paste"
        aria-label="Search help articles"
        className="h-12 w-full rounded-xl border bg-card ps-11 pe-4 text-[15px] shadow-sm outline-none transition-shadow focus:shadow-[0_0_0_4px_color-mix(in_srgb,var(--primary)_18%,transparent)]"
      />
      {q.trim().length > 1 && (
        <div className="absolute inset-x-0 top-full z-20 mt-2 animate-[dialog-in_140ms_ease-out] overflow-hidden rounded-xl border bg-card shadow-xl">
          {results.length === 0 ? <p className="px-4 py-5 text-sm text-muted-foreground">No articles match “{q}”. Try other words or <Link href="/contact" className="text-primary hover:underline">contact us</Link>.</p> : (
            <ul className="divide-y">
              {results.map((a) => (
                <li key={a.slug}><Link href={`/help/${a.slug}`} className="flex gap-3 px-4 py-3 hover:bg-muted"><BookOpen className="mt-0.5 size-4 shrink-0 text-muted-foreground" /><span><span className="block text-[14px] font-medium">{a.title}</span><span className="block text-[12.5px] text-muted-foreground">{a.summary}</span></span></Link></li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
