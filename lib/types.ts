import type { ItemCategory, QuoteStatus } from "@/lib/quote-config";
import type { PlanTier } from "@/lib/plans";

export interface Agency {
  id: string;
  name: string;
  logo_url: string | null;
  brand_color: string;
  accent_color: string;
  email: string | null;
  phone: string | null;
  whatsapp: string | null;
  website: string | null;
  address: string | null;
  social: Record<string, string>;
  default_currency: string;
  quote_language: "en" | "ar" | "he";
  quote_template: "classic" | "editorial" | "minimal";
  default_terms: string | null;
  default_payment_terms: string | null;
  default_cancellation_policy: string | null;
  default_tax_rate: number;
  default_markup: number;
  /** Added by migration 20261203 — optional until it is applied. */
  default_valid_days?: number;
  min_margin?: number;
  default_show_item_prices?: boolean;
  quote_prefix?: string;
  custom_domain: string | null;
  plan: PlanTier;
  billing_interval: "month" | "year" | null;
  subscription_status: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  suspended: boolean;
  suspended_reason: string | null;
  created_at: string;
}

export interface Customer {
  id: string;
  agency_id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  country: string | null;
  notes: string | null;
  created_at: string;
  /** CRM fields (migration 20261204). */
  status?: string | null;
  tags?: string[];
  preferred_language?: string | null;
  preferred_currency?: string | null;
  preferences?: CustomerPreferences;
  archived_at?: string | null;
  updated_at?: string;
}

export interface CustomerPreferences {
  destinations?: string[];
  hotel_classes?: string[];
  meal_plans?: string[];
  budget_min?: number | null;
  budget_max?: number | null;
  budget_currency?: string | null;
  travelers?: string | null;
  styles?: string[];
}

export interface Note { id: string; body: string; created_at: string; created_by: string | null; customer_id: string | null; quote_id: string | null }
export interface FollowUp { id: string; due_date: string; note: string | null; done_at: string | null; customer_id: string | null; quote_id: string | null; created_at: string }

export interface Quote {
  id: string;
  agency_id: string;
  customer_id: string | null;
  reference: string;
  title: string;
  destination: string;
  start_date: string | null;
  end_date: string | null;
  adults: number;
  children: number;
  currency: string;
  status: QuoteStatus;
  cover_image_url: string | null;
  intro: string | null;
  included: string[];
  excluded: string[];
  cancellation_policy: string | null;
  payment_terms: string | null;
  terms: string | null;
  notes_internal: string | null;
  notes_customer: string | null;
  show_item_prices: boolean;
  valid_until: string | null;
  discount_type: "amount" | "percent";
  discount_value: number;
  tax_rate: number;
  total_cost: number;
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  total: number;
  profit: number;
  public_token: string;
  sent_at: string | null;
  first_viewed_at: string | null;
  last_viewed_at: string | null;
  view_count: number;
  responded_at: string | null;
  response_note: string | null;
  trip_profile?: Record<string, unknown>;
  archived_at?: string | null;
  tags?: string[];
  assigned_to?: string | null;
  in_negotiation?: boolean;
  created_at: string;
  updated_at: string;
}

export interface QuoteItem {
  id: string;
  category: ItemCategory;
  title: string;
  description: string | null;
  details: Record<string, string>;
  image_url: string | null;
  quantity: number;
  unit_cost: number;
  unit_price: number;
  sort_order: number;
}

export interface ItineraryDay {
  id: string;
  sort_order: number;
  title: string;
  location: string | null;
  description: string | null;
  image_url: string | null;
  accommodation: string | null;
  transport: string | null;
  activities: string[];
}

/** Shape returned by the get_public_quote() RPC — contains NO cost data. */
export interface PublicQuote {
  is_preview: boolean;
  quote: {
    reference: string;
    title: string;
    destination: string;
    start_date: string | null;
    end_date: string | null;
    adults: number;
    children: number;
    currency: string;
    status: QuoteStatus;
    cover_image_url: string | null;
    intro: string | null;
    included: string[];
    excluded: string[];
    cancellation_policy: string | null;
    payment_terms: string | null;
    terms: string | null;
    notes_customer: string | null;
    show_item_prices: boolean;
    valid_until: string | null;
    subtotal: number;
    discount_amount: number;
    tax_rate: number;
    tax_amount: number;
    total: number;
    responded_at: string | null;
    created_at: string;
    trip_profile?: Record<string, unknown>;
  };
  customer: { full_name: string } | null;
  agency: {
    name: string;
    logo_url: string | null;
    brand_color: string;
    accent_color: string;
    email: string | null;
    phone: string | null;
    whatsapp: string | null;
    website: string | null;
    address: string | null;
    social: Record<string, string>;
    plan: PlanTier;
    quote_language: "en" | "ar" | "he";
    quote_template: "classic" | "editorial" | "minimal";
  };
  items: {
    category: ItemCategory;
    title: string;
    description: string | null;
    details: Record<string, string>;
    image_url: string | null;
    quantity: number;
    line_total: number | null;
  }[];
  days: {
    title: string;
    location: string | null;
    description: string | null;
    image_url: string | null;
    accommodation: string | null;
    transport: string | null;
    activities: string[];
  }[];
}
export type { ItemCategory, QuoteStatus } from "@/lib/quote-config";
