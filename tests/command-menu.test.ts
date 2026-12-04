import { describe, expect, it } from "vitest";
import { matchesAction } from "@/lib/command-match";

describe("command palette matching", () => {
  const brand = { label: "Brand — name, logo and colours", keywords: "logo color colour agency name branding" };
  it("matches every word in any order, including keywords", () => {
    expect(matchesAction(brand, "logo")).toBe(true);
    expect(matchesAction(brand, "colour brand")).toBe(true);
    expect(matchesAction(brand, "  LOGO   agency ")).toBe(true);
    expect(matchesAction(brand, "logo invoice")).toBe(false);
    expect(matchesAction({ label: "Quotations", hint: "Q-1004 · Bangkok" }, "bangkok q-1004")).toBe(true);
  });
});
