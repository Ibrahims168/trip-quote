import type { Agency, PublicQuote } from "@/lib/types";

/**
 * The agency fields a customer is allowed to see — mirrors get_public_quote()
 * in the database (same Free-plan overrides) so the live preview in the
 * editor looks exactly like the real customer page.
 */
export function publicAgency(a: Agency): PublicQuote["agency"] {
  const free = a.plan === "free";
  return {
    name: a.name,
    logo_url: a.logo_url,
    brand_color: free ? "#1d4ed8" : a.brand_color,
    accent_color: free ? "#0b1b33" : a.accent_color,
    email: a.email,
    phone: a.phone,
    whatsapp: a.whatsapp,
    website: a.website,
    address: a.address,
    social: a.social ?? {},
    plan: a.plan,
    quote_language: a.quote_language,
    quote_template: free ? "classic" : a.quote_template,
  };
}

export interface BuilderAgency {
  id: string;
  name: string;
  default_markup: number;
  min_margin: number;
  public: PublicQuote["agency"];
}

export const builderAgency = (a: Agency): BuilderAgency => ({
  id: a.id,
  name: a.name,
  default_markup: Number(a.default_markup),
  min_margin: Number(a.min_margin ?? 5),
  public: publicAgency(a),
});
