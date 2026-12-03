import "server-only";
import { IntegrationError, request } from "../http";

/** Small in-memory TTL cache so repeated page views don't hammer free APIs. */
const cache = new Map<string, { at: number; value: unknown }>();
async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T;
  const value = await fn();
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 500) for (const [k, v] of cache) if (Date.now() - v.at > ttlMs) cache.delete(k);
  return value;
}

// ── Currency (Frankfurter · ECB reference rates) ────────────────────
export async function exchangeRates(base: string, symbols: string[]) {
  const b = base.toUpperCase();
  const syms = [...new Set(symbols.map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z]{3}$/.test(s) && s !== b))].slice(0, 12);
  if (!/^[A-Z]{3}$/.test(b)) throw new IntegrationError("Invalid currency.", "config");
  if (!syms.length) return { date: null as string | null, rates: {} as Record<string, number> };
  return cached(`fx:${b}:${syms.join(",")}`, 60 * 60_000, async () => {
    const r = await request<{ date: string; rates: Record<string, number> }>(`https://api.frankfurter.dev/v1/latest?base=${b}&symbols=${syms.join(",")}`, { service: "Currency rates", timeoutMs: 6000 });
    return { date: r.date ?? null, rates: r.rates ?? {} };
  });
}

// ── Weather (Open-Meteo) ────────────────────────────────────────────
export interface Place { name: string; country: string; lat: number; lon: number }

export async function geocodeOpen(name: string): Promise<Place | null> {
  const q = name.trim().slice(0, 100);
  if (!q) return null;
  return cached(`geo:${q.toLowerCase()}`, 24 * 3600_000, async () => {
    const r = await request<{ results?: { name: string; country?: string; latitude: number; longitude: number }[] }>(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=en&format=json`,
      { service: "Weather", timeoutMs: 6000 },
    );
    const p = r.results?.[0];
    return p ? { name: p.name, country: p.country ?? "", lat: p.latitude, lon: p.longitude } : null;
  });
}

const WMO: Record<number, string> = {
  0: "Clear", 1: "Mostly clear", 2: "Partly cloudy", 3: "Overcast", 45: "Fog", 48: "Fog",
  51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle", 61: "Light rain", 63: "Rain", 65: "Heavy rain",
  71: "Light snow", 73: "Snow", 75: "Heavy snow", 80: "Showers", 81: "Showers", 82: "Heavy showers",
  95: "Thunderstorms", 96: "Thunderstorms", 99: "Thunderstorms",
};

export interface ForecastDay { date: string; max: number; min: number; rain: number | null; summary: string; code: number }

/**
 * Forecast for a trip. Open-Meteo forecasts 16 days ahead; beyond that we
 * say when it will be available instead of guessing.
 */
export async function tripForecast(destination: string, start: string | null, end: string | null, units: "celsius" | "fahrenheit") {
  const place = await geocodeOpen(destination);
  if (!place) return { status: "unknown_place" as const };
  const today = new Date().toISOString().slice(0, 10);
  const horizon = new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 10);
  const from = start && start > today ? start : today;
  const toWanted = end && end >= from ? end : from;
  if (from > horizon) {
    const avail = new Date(new Date(`${from}T12:00:00Z`).getTime() - 15 * 86_400_000).toISOString().slice(0, 10);
    return { status: "too_early" as const, place, availableFrom: avail };
  }
  if (end && end < today) return { status: "past" as const, place };
  const to = toWanted > horizon ? horizon : toWanted;
  const r = await cached(`wx:${place.lat},${place.lon}:${from}:${to}:${units}`, 3 * 3600_000, () =>
    request<{ daily?: { time: string[]; temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_probability_max?: (number | null)[]; weather_code: number[] } }>(
      `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code&timezone=auto&start_date=${from}&end_date=${to}&temperature_unit=${units}`,
      { service: "Weather", timeoutMs: 6000 },
    ),
  );
  const d = r.daily;
  const days: ForecastDay[] = (d?.time ?? []).slice(0, 16).map((date, i) => ({
    date, max: Math.round(d!.temperature_2m_max[i]!), min: Math.round(d!.temperature_2m_min[i]!),
    rain: d!.precipitation_probability_max?.[i] ?? null, code: d!.weather_code[i]!, summary: WMO[d!.weather_code[i]!] ?? "Mixed",
  }));
  return { status: "ok" as const, place, days, unit: units === "fahrenheit" ? "°F" : "°C", partial: toWanted > horizon };
}

// ── Google Maps (server-side key) ───────────────────────────────────
export async function verifyMapsKey(key: string) {
  const r = await request<{ status: string; error_message?: string }>(`https://maps.googleapis.com/maps/api/geocode/json?address=London&key=${encodeURIComponent(key)}`, { service: "Google Maps", retries: 1 });
  if (r.status !== "OK") throw new IntegrationError(`Google Maps: ${r.error_message ?? r.status}. Enable the Geocoding API for this key.`, r.status === "REQUEST_DENIED" ? "auth" : "provider");
}

export async function geocodeGoogle(key: string, address: string): Promise<{ lat: number; lng: number } | null> {
  return cached(`gm:${address.toLowerCase()}`, 7 * 24 * 3600_000, async () => {
    const r = await request<{ status: string; results?: { geometry: { location: { lat: number; lng: number } } }[]; error_message?: string }>(
      `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address.slice(0, 200))}&key=${encodeURIComponent(key)}`,
      { service: "Google Maps", timeoutMs: 6000 },
    );
    if (r.status === "REQUEST_DENIED") throw new IntegrationError(`Google Maps: ${r.error_message ?? "request denied"}`, "auth");
    return r.results?.[0]?.geometry.location ?? null;
  });
}

/** Fetches a static route map image. The key stays on the server. */
export async function staticRouteMap(key: string, points: { lat: number; lng: number }[], dark: boolean) {
  const pts = points.slice(0, 15);
  const u = new URL("https://maps.googleapis.com/maps/api/staticmap");
  u.searchParams.set("size", "640x360");
  u.searchParams.set("scale", "2");
  u.searchParams.set("maptype", "roadmap");
  pts.forEach((p, i) => u.searchParams.append("markers", `color:0x1d4ed8|label:${i < 9 ? i + 1 : String.fromCharCode(56 + i)}|${p.lat.toFixed(5)},${p.lng.toFixed(5)}`));
  if (pts.length > 1) u.searchParams.set("path", `color:0x1d4ed8cc|weight:3|geodesic:true|${pts.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join("|")}`);
  if (dark) for (const s of ["element:geometry|color:0x1f2733", "element:labels.text.fill|color:0x9aa4b2", "feature:water|color:0x0f1720", "feature:road|color:0x2c3644"]) u.searchParams.append("style", s);
  u.searchParams.set("key", key);
  const res = await request<Response>(u.toString(), { service: "Google Maps", raw: true, timeoutMs: 8000 });
  const type = res.headers.get("content-type") ?? "";
  if (!type.startsWith("image/")) throw new IntegrationError("Google Maps didn't return an image. Enable the Maps Static API for this key.", "config");
  return { bytes: new Uint8Array(await res.arrayBuffer()), type };
}

// ── DeepL ───────────────────────────────────────────────────────────
const deeplBase = (key: string) => (key.endsWith(":fx") ? "https://api-free.deepl.com/v2" : "https://api.deepl.com/v2");

export async function deeplUsage(key: string) {
  const r = await request<{ character_count: number; character_limit: number }>(`${deeplBase(key)}/usage`, { service: "DeepL", headers: { Authorization: `DeepL-Auth-Key ${key}` }, retries: 1 });
  return { used: r.character_count, limit: r.character_limit, plan: key.endsWith(":fx") ? "DeepL API Free" : "DeepL API Pro" };
}

export async function translate(key: string, texts: string[], target: string) {
  const r = await request<{ translations: { text: string; detected_source_language: string }[] }>(`${deeplBase(key)}/translate`, {
    service: "DeepL",
    method: "POST",
    headers: { Authorization: `DeepL-Auth-Key ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ text: texts.map((t) => t.slice(0, 5000)), target_lang: target, preserve_formatting: true }),
    timeoutMs: 15_000,
  });
  return r.translations.map((t) => ({ text: t.text, source: t.detected_source_language }));
}
