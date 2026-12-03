import "server-only";
import { NextResponse } from "next/server";
import type { AuthResult } from "./api-keys";

/** Quotation fields exposed by the API. Supplier costs, profit and internal notes are never included. */
export const QUOTE_FIELDS = "id, reference, title, destination, status, booking_status, booking_reference, start_date, end_date, adults, children, currency, total, valid_until, sent_at, responded_at, created_at, updated_at, customer:customers(id, full_name, email)";

/** Consistent JSON errors for the Developer API: { error: { message, status } }. */
export const apiError = (status: number, message: string, headers?: Record<string, string>) =>
  NextResponse.json({ error: { status, message } }, { status, headers });

export const authError = (r: Extract<AuthResult, { ok: false }>) => apiError(r.status, r.error, r.headers);

export const clampLimit = (v: string | null, def = 25) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 1 ? Math.min(100, Math.floor(n)) : def;
};

/** Opaque cursor = base64url(created_at|id). */
export const encodeCursor = (createdAt: string, id: string) => Buffer.from(`${createdAt}|${id}`).toString("base64url");
export function decodeCursor(c: string | null): { createdAt: string; id: string } | null {
  if (!c) return null;
  try {
    const [createdAt, id] = Buffer.from(c, "base64url").toString("utf8").split("|");
    if (!createdAt || !id || Number.isNaN(Date.parse(createdAt)) || !/^[0-9a-f-]{36}$/i.test(id)) return null;
    return { createdAt, id };
  } catch {
    return null;
  }
}
