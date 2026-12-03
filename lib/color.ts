/** WCAG 2 contrast helpers for brand colors. */
const lin = (c: number) => {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
};

export function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 0;
  const n = parseInt(m[1]!, 16);
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}

export function contrast(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

export const isHex = (v: string) => /^#[0-9a-fA-F]{6}$/.test(v);

/** Curated brand pairs (primary, accent) that pass 4.5:1 with white button text. */
export const BRAND_PRESETS: { name: string; brand: string; accent: string }[] = [
  { name: "Ocean", brand: "#0e7490", accent: "#0b1b33" },
  { name: "Royal", brand: "#3355d6", accent: "#0f1117" },
  { name: "Emerald", brand: "#047857", accent: "#052e1c" },
  { name: "Sunset", brand: "#c2410c", accent: "#2a1206" },
  { name: "Berry", brand: "#be185d", accent: "#2b0a1a" },
  { name: "Violet", brand: "#6d28d9", accent: "#1a0b3b" },
  { name: "Sand", brand: "#92400e", accent: "#1f1408" },
  { name: "Graphite", brand: "#334155", accent: "#0f172a" },
];
