import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { searchArticles, suggestTicketMeta, validateAttachment, type ArticleLite } from "@/lib/support";
import { Markdown, markdownToText } from "@/lib/markdown";
import { describeChange, quoteUsage } from "@/lib/billing-rules";
import { PLANS } from "@/lib/plans";

const ARTICLES: ArticleLite[] = [
  { slug: "download-pdf", title: "Downloading a PDF", summary: "Save any quotation as a PDF", category: "sharing", body: "print dialog save as pdf" },
  { slug: "smart-paste", title: "Using Smart Paste", summary: "Paste a supplier email", category: "quotations", body: "whatsapp hotel confirmation" },
  { slug: "manage-subscription", title: "Managing your subscription", summary: "Change plan, invoices, cancel", category: "billing", body: "card payment method" },
];

describe("help search", () => {
  it("ranks title matches first and ignores filler words", () => {
    expect(searchArticles(ARTICLES, "how do I download a pdf?")[0]!.slug).toBe("download-pdf");
    expect(searchArticles(ARTICLES, "whatsapp message")[0]!.slug).toBe("smart-paste");
    expect(searchArticles(ARTICLES, "update my card")[0]!.slug).toBe("manage-subscription");
    expect(searchArticles(ARTICLES, "the a to")).toEqual([]);
  });
});

describe("ticket suggestions", () => {
  const rules = [{ keywords: ["invoice", "payment"], category: "billing" as const, priority: "high" as const }, { keywords: ["logo"], category: "branding" as const, priority: "low" as const }];
  it("suggests category and priority from admin rules", () => {
    expect(suggestTicketMeta("My payment failed yesterday", rules)).toEqual({ category: "billing", priority: "high" });
    expect(suggestTicketMeta("How do I change my LOGO", rules)).toEqual({ category: "branding", priority: "low" });
    expect(suggestTicketMeta("hello", rules)).toBeNull();
  });
  it("validates attachments", () => {
    expect(validateAttachment({ name: "a.png", size: 1000, type: "image/png" })).toBeNull();
    expect(validateAttachment({ name: "a.exe", size: 1000, type: "application/x-msdownload" })).toMatch(/image, PDF/);
    expect(validateAttachment({ name: "big.pdf", size: 6 * 1024 * 1024, type: "application/pdf" })).toMatch(/5 MB/);
  });
});

describe("markdown", () => {
  it("renders safely without raw HTML", () => {
    const html = renderToStaticMarkup(createElement(Markdown, { source: "## Title\n1. **Bold** step\n<script>alert(1)</script>\n[bad](javascript:alert(1)) [good](/dashboard)\n![shot](/help/x.png)" }));
    expect(html).toContain("<h3");
    expect(html).toContain("<strong");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("javascript:");
    expect(html).toContain('href="/dashboard"');
    expect(html).toContain('src="/help/x.png"');
  });
  it("produces plain text", () => {
    expect(markdownToText("## Hi\nSee [docs](/x) ![i](/y.png)")).toBe("Hi\nSee docs");
  });
});

describe("billing rules", () => {
  it("lists features gained and lost between plans", () => {
    const up = describeChange("free", "business");
    expect(up.gained).toContain("AI itinerary drafts");
    expect(up.lost).toEqual([]);
    const down = describeChange("business", "professional");
    expect(down.lost).toContain("AI itinerary drafts");
  });
  it("reports only real limits", () => {
    expect(quoteUsage(PLANS.free, 2)).toEqual({ used: 2, limit: 3, remaining: 1, near: true, reached: false });
    expect(quoteUsage(PLANS.professional, 40)).toEqual({ used: 40, limit: null, remaining: null, near: false, reached: false });
  });
});
