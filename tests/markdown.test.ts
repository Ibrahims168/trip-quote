import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { Markdown } from "@/lib/markdown";

const html = (s: string) => renderToStaticMarkup(createElement(Markdown, { source: s }));

describe("markdown tables", () => {
  it("renders a pipe table with header, rows and alignment", () => {
    const out = html("Intro\n\n| Service | Cost | Markup |\n|---|---:|---|\n| Flight | 2000 | **30%** |\n| Hotel | 2100 | 21.4% |\n\nAfter");
    expect(out).toContain("<table");
    expect(out).toContain(">Service</th>");
    expect(out).toContain("text-align:end");
    expect(out).toContain("<strong");
    expect((out.match(/<tr/g) ?? []).length).toBe(3);
    expect(out).toContain("<p");
  });
  it("leaves pipe lines without a separator as text", () => {
    const out = html("| just | text |");
    expect(out).not.toContain("<table");
    expect(out).toContain("| just | text |");
  });
});
