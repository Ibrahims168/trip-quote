import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { INTEGRATIONS, INTEGRATION_IDS, getIntegration, validateCredentials, validateWebhookUrl } from "@/lib/integrations/catalog";
import { BRAND_MARKS } from "@/lib/integrations/brand-marks";
import { DEFAULT_POLICY, canCreateAutomation, integrationAccess, parsePolicy, runsRemaining } from "@/lib/integrations/policy";
import {
  TEMPLATES, TRIGGER_IDS, actionIntegration, draftFromTemplate, evaluateConditions, newStepId, renderTemplate, requiredIntegrations, unknownVariables, validateAutomation,
  type WorkflowContext,
} from "@/lib/integrations/workflow";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

beforeAll(() => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key-for-derivation";
  delete process.env.INTEGRATIONS_ENCRYPTION_KEY;
});

const CTX: WorkflowContext = {
  agency: { name: "Horizon Travel", email: "hi@horizon.test", phone: "" },
  quote: { id: "q1", reference: "TQ-1001", title: "Bali Honeymoon", destination: "Ubud, Bali", status: "accepted", total: 4850, currency: "USD", start_date: "2027-03-14", end_date: "2027-03-24", travelers: 2, valid_until: "", link: "https://x.test/q/abc", booking_reference: "", tags: ["honeymoon"] },
  customer: { id: "c1", name: "Sara Cohen", first_name: "Sara", email: "sara@example.com", phone: "+44 7700 900123", country: "United Kingdom", tags: ["VIP", "Repeat"] },
  days_until: 3,
};

describe("integrations catalog", () => {
  it("includes every requested integration with unique kebab-case ids", () => {
    for (const id of ["google-calendar", "whatsapp-business", "telegram", "gmail", "google-drive", "google-sheets", "google-maps", "microsoft-outlook", "stripe", "zapier", "make", "currency-rates", "weather", "deepl"]) {
      expect(getIntegration(id), id).toBeTruthy();
    }
    expect(new Set(INTEGRATION_IDS).size).toBe(INTEGRATIONS.length);
    for (const id of INTEGRATION_IDS) expect(id).toMatch(/^[a-z0-9][a-z0-9-]{1,63}$/);
  });

  it("every OAuth integration declares the operator env it needs, and every brand renders", () => {
    for (const d of INTEGRATIONS) {
      if (d.connection.type === "oauth") expect(d.operatorEnv?.length, d.id).toBeGreaterThan(0);
      expect(Boolean(BRAND_MARKS[d.brand]) || ["outlook", "currency", "weather"].includes(d.brand), d.id).toBe(true);
    }
  });

  it("coming-soon integrations collect no credentials", () => {
    for (const d of INTEGRATIONS.filter((x) => x.availability === "coming_soon")) expect(d.connection.type, d.id).toBe("public");
  });

  it("validates credential shapes before calling the provider", () => {
    const tg = getIntegration("telegram")!;
    expect(validateCredentials(tg, { bot_token: "" })).toMatch(/required/);
    expect(validateCredentials(tg, { bot_token: "not-a-token" })).toMatch(/doesn't look right/);
    expect(validateCredentials(tg, { bot_token: "123456789:AAH-abcdefghijklmnopqrstuvwxyz012345" })).toBeNull();
    const stripe = getIntegration("stripe")!;
    expect(validateCredentials(stripe, { secret_key: "mock_stripe_restricted_key" })).toBeNull(); // webhook secret optional
    expect(validateCredentials(stripe, { secret_key: "pk_live_abcdefghijklmnopqrstuvwx" })).toMatch(/doesn't look right/);
  });

  it("only accepts https webhook URLs on the provider's own host (no SSRF)", () => {
    const z = getIntegration("zapier")!;
    expect(validateWebhookUrl(z, "https://hooks.zapier.com/hooks/catch/1/abc/")).toBeNull();
    expect(validateWebhookUrl(z, "http://hooks.zapier.com/hooks/catch/1/abc/")).toMatch(/https/);
    expect(validateWebhookUrl(z, "https://hooks.zapier.com.evil.test/x")).toBeTruthy();
    expect(validateWebhookUrl(z, "https://127.0.0.1/hooks")).toBeTruthy();
    expect(validateWebhookUrl(z, "https://user:pw@hooks.zapier.com/x")).toBeTruthy();
    expect(validateWebhookUrl(z, "https://hooks.zapier.com:8443/x")).toBeTruthy();
    const m = getIntegration("make")!;
    expect(validateWebhookUrl(m, "https://hook.eu1.make.com/abc123")).toBeNull();
    expect(validateWebhookUrl(m, "https://hook.eu1.make.com.attacker.io/abc")).toBeTruthy();
  });
});

describe("subscription policy", () => {
  it("merges admin overrides safely and drops junk", () => {
    const p = parsePolicy({ plans: { free: { maxAutomations: "5", monthlyRuns: -10, developerApi: "yes" }, evil: {} }, integrations: { stripe: { enabled: false, plan: "business" }, nope: { enabled: false }, gmail: { plan: "platinum" } } });
    expect(p.plans.free).toEqual({ maxAutomations: 5, monthlyRuns: 0, developerApi: false });
    expect(p.plans.business).toEqual(DEFAULT_POLICY.plans.business);
    expect(p.integrations).toEqual({ stripe: { enabled: false, plan: "business" } });
    expect(parsePolicy(null)).toEqual(DEFAULT_POLICY);
    expect(parsePolicy({ plans: { business: { maxAutomations: null } } }).plans.business.maxAutomations).toBeNull();
  });

  it("gates integrations by plan, admin switch and availability", () => {
    const wa = getIntegration("whatsapp-business")!;
    expect(integrationAccess(wa, "professional", DEFAULT_POLICY)).toBe("locked");
    expect(integrationAccess(wa, "business", DEFAULT_POLICY)).toBe("available");
    expect(integrationAccess(wa, "business", parsePolicy({ integrations: { "whatsapp-business": { enabled: false } } }))).toBe("disabled");
    expect(integrationAccess(wa, "professional", parsePolicy({ integrations: { "whatsapp-business": { plan: "professional" } } }))).toBe("available");
    expect(integrationAccess(getIntegration("paypal")!, "business", DEFAULT_POLICY)).toBe("coming_soon");
  });

  it("enforces automation and run limits", () => {
    expect(canCreateAutomation({ maxAutomations: 2, monthlyRuns: 100, developerApi: false }, 2)).toBe(false);
    expect(canCreateAutomation({ maxAutomations: null, monthlyRuns: 100, developerApi: false }, 999)).toBe(true);
    expect(runsRemaining({ maxAutomations: 2, monthlyRuns: 100, developerApi: false }, 130)).toBe(0);
    expect(runsRemaining({ maxAutomations: 2, monthlyRuns: null, developerApi: false }, 130)).toBeNull();
  });
});

describe("workflow engine logic", () => {
  it("renders variables with formatting and leaves typos visible", () => {
    expect(renderTemplate("Hi {customer.first_name}, {quote.title} is {quote.total}. Leaving {quote.start_date}.", CTX)).toBe("Hi Sara, Bali Honeymoon is $4,850. Leaving 14 Mar 2027.");
    expect(renderTemplate("{customer.frist_name}", CTX)).toBe("{customer.frist_name}");
    expect(renderTemplate("{payment.amount}", CTX)).toBe("");
  });

  it("flags variables that don't exist for the trigger", () => {
    expect(unknownVariables("{payment.amount} {quote.title}", "quotation.accepted")).toEqual(["payment.amount"]);
    expect(unknownVariables("{customer.name}", "customer.added")).toEqual([]);
    expect(unknownVariables("{days_until}", "quotation.created")).toEqual(["days_until"]);
  });

  it("evaluates number, text and list conditions with all/any", () => {
    expect(evaluateConditions({ match: "all", rules: [] }, CTX)).toBe(true);
    expect(evaluateConditions({ match: "all", rules: [{ field: "quote.total", op: "gt", value: 4000 }, { field: "customer.tags", op: "contains", value: "vip" }] }, CTX)).toBe(true);
    expect(evaluateConditions({ match: "all", rules: [{ field: "quote.total", op: "gt", value: 5000 }, { field: "customer.tags", op: "contains", value: "vip" }] }, CTX)).toBe(false);
    expect(evaluateConditions({ match: "any", rules: [{ field: "quote.total", op: "gt", value: 5000 }, { field: "quote.destination", op: "contains", value: "bali" }] }, CTX)).toBe(true);
    expect(evaluateConditions({ match: "all", rules: [{ field: "customer.email", op: "is_set" }] }, CTX)).toBe(true);
    expect(evaluateConditions({ match: "all", rules: [{ field: "nonexistent.field", op: "is_set" }] }, CTX)).toBe(false);
  });

  it("validates and normalises an automation", () => {
    const ok = validateAutomation({ name: " Overdue ", trigger: "departure.upcoming", trigger_config: { days_before: 999 }, actions: [{ id: "s-abcd", type: "notify_team", config: { title: "In {days_until} days", junk: "x" } }] });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.value.name).toBe("Overdue");
      expect(ok.value.trigger_config.days_before).toBe(60);
      expect(ok.value.actions[0]!.config).not.toHaveProperty("junk");
    }
  });

  it("rejects invalid automations with a clear reason", () => {
    const base = { name: "x", trigger: "customer.added", actions: [{ id: "s-abcd", type: "notify_team", config: { title: "Hi" } }] };
    expect(validateAutomation({ ...base, actions: [] })).toMatchObject({ ok: false, error: expect.stringMatching(/at least one action/) });
    expect(validateAutomation({ ...base, trigger: "quote.deleted" }).ok).toBe(false);
    expect(validateAutomation({ ...base, conditions: { match: "all", rules: [{ field: "payment.amount", op: "gt", value: 1 }] } })).toMatchObject({ ok: false, error: expect.stringMatching(/isn't available/) });
    expect(validateAutomation({ ...base, conditions: { match: "all", rules: [{ field: "customer.country", op: "gt", value: 1 }] } }).ok).toBe(false);
    expect(validateAutomation({ ...base, conditions: { match: "all", rules: [{ field: "customer.country", op: "eq", value: "" }] } })).toMatchObject({ ok: false, error: expect.stringMatching(/Enter a value/) });
    expect(validateAutomation({ ...base, actions: [{ id: "s-abcd", type: "save_to_drive", config: {} }] })).toMatchObject({ ok: false, error: expect.stringMatching(/isn't available/) });
    expect(validateAutomation({ ...base, actions: [{ id: "s-abcd", type: "notify_team", config: { title: "{quote.total}" } }] })).toMatchObject({ ok: false, error: expect.stringMatching(/quote.total/) });
    expect(validateAutomation({ ...base, actions: [{ id: "s-abcd", type: "send_whatsapp", config: { template: "Bad Name!" } }] })).toMatchObject({ ok: false, error: expect.stringMatching(/lowercase/) });
    expect(validateAutomation({ ...base, actions: Array.from({ length: 11 }, (_, i) => ({ id: `s-${i}abc`, type: "notify_team", config: { title: "x" } })) }).ok).toBe(false);
  });

  it("every template produces a valid automation", () => {
    for (const t of TEMPLATES) {
      const v = validateAutomation({ ...draftFromTemplate(t, newStepId), enabled: true });
      expect(v.ok, `${t.id}: ${!v.ok ? v.error : ""}`).toBe(true);
    }
  });

  it("works out which integration each step needs", () => {
    expect(actionIntegration("send_email", { provider: "microsoft-outlook" })).toBe("microsoft-outlook");
    expect(actionIntegration("send_email", { provider: "evil" })).toBe("gmail");
    expect(actionIntegration("notify_team", {})).toBeNull();
    expect(requiredIntegrations([{ id: "a", type: "append_sheet_row", config: {} }, { id: "b", type: "append_sheet_row", config: {} }, { id: "c", type: "notify_team", config: {} }])).toEqual(["google-sheets"]);
  });

  it("covers every trigger the brief asks for", () => {
    expect([...TRIGGER_IDS].sort()).toEqual(["booking.confirmed", "customer.added", "departure.upcoming", "payment.overdue", "payment.received", "quotation.accepted", "quotation.created", "quotation.expired"]);
  });
});

describe("credential vault", () => {
  it("round-trips, binds ciphertext to the workspace, and rejects tampering", async () => {
    const { openSecret, sealSecret } = await import("@/lib/integrations/server/vault");
    const sealed = sealSecret({ access_token: "ya29.secret-token-value" }, "agency-a", "conn-1");
    expect(sealed.startsWith("v1.")).toBe(true);
    expect(sealed).not.toContain("secret-token");
    expect(openSecret(sealed, "agency-a", "conn-1")).toEqual({ access_token: "ya29.secret-token-value" });
    expect(openSecret(sealed, "agency-b", "conn-1")).toBeNull(); // copied into another workspace
    expect(openSecret(sealed, "agency-a", "conn-2")).toBeNull();
    const parts = sealed.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(openSecret(parts.join("."), "agency-a", "conn-1")).toBeNull();
  });
});

describe("webhook signatures", () => {
  it("verifies Stripe signatures and rejects stale or forged ones", async () => {
    const { verifyStripeSignature } = await import("@/lib/integrations/server/providers/stripe");
    const secret = "whsec_test_secret_value_1234567890";
    const body = JSON.stringify({ id: "evt_1" });
    const t = Math.floor(Date.now() / 1000);
    const sig = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
    expect(verifyStripeSignature(body, `t=${t},v1=${sig}`, secret)).toBe(true);
    expect(verifyStripeSignature(body + " ", `t=${t},v1=${sig}`, secret)).toBe(false);
    expect(verifyStripeSignature(body, `t=${t - 600},v1=${createHmac("sha256", secret).update(`${t - 600}.${body}`).digest("hex")}`, secret)).toBe(false);
    expect(verifyStripeSignature(body, null, secret)).toBe(false);
  });

  it("verifies Meta (WhatsApp) signatures", async () => {
    const { verifyMetaSignature } = await import("@/lib/integrations/server/providers/whatsapp");
    const body = '{"entry":[]}';
    const good = `sha256=${createHmac("sha256", "appsecret").update(body).digest("hex")}`;
    expect(verifyMetaSignature(body, good, "appsecret")).toBe(true);
    expect(verifyMetaSignature(body, good, "othersecret")).toBe(false);
    expect(verifyMetaSignature(body, "sha1=abc", "appsecret")).toBe(false);
  });

  it("signs outgoing Zapier/Make payloads verifiably", async () => {
    const { signPayload } = await import("@/lib/integrations/server/providers/hooks");
    const header = signPayload("whsec_tq_x", '{"a":1}', 1700000000);
    expect(header).toBe(`t=1700000000,v1=${createHmac("sha256", "whsec_tq_x").update('1700000000.{"a":1}').digest("hex")}`);
  });

  it("Telegram invite links can't be forged for another customer", async () => {
    const { customerStartPayload, parseCustomerStartPayload } = await import("@/lib/integrations/server/providers/telegram");
    const cid = "3f2b8c1e-1234-4abc-9def-001122334455";
    const p = customerStartPayload("conn-1", cid);
    expect(p.length).toBeLessThanOrEqual(64);
    expect(parseCustomerStartPayload("conn-1", p)).toBe(cid);
    expect(parseCustomerStartPayload("conn-2", p)).toBeNull();
    expect(parseCustomerStartPayload("conn-1", p.replace(/^c_3/, "c_4"))).toBeNull();
  });
});

describe("WhatsApp messaging rules", () => {
  it("requires an international number, consent after any opt-out, and the 24h window for free text", async () => {
    const w = await import("@/lib/integrations/server/providers/whatsapp");
    expect(w.toWhatsAppNumber("+44 7700 900123")).toBe("447700900123");
    expect(w.toWhatsAppNumber("0044 7700 900123")).toBe("447700900123");
    expect(w.toWhatsAppNumber("07700 900123")).toBeNull();
    const day = 86_400_000;
    expect(w.hasWhatsAppConsent({ whatsapp_consent_at: null, whatsapp_opted_out_at: null, whatsapp_last_inbound_at: null })).toBe(false);
    expect(w.hasWhatsAppConsent({ whatsapp_consent_at: new Date(Date.now() - 2 * day).toISOString(), whatsapp_opted_out_at: new Date(Date.now() - day).toISOString(), whatsapp_last_inbound_at: null })).toBe(false);
    expect(w.hasWhatsAppConsent({ whatsapp_consent_at: new Date().toISOString(), whatsapp_opted_out_at: new Date(Date.now() - day).toISOString(), whatsapp_last_inbound_at: null })).toBe(true);
    expect(w.inServiceWindow({ whatsapp_consent_at: null, whatsapp_opted_out_at: null, whatsapp_last_inbound_at: new Date(Date.now() - 25 * 3600_000).toISOString() })).toBe(false);
    expect(w.isOptOut(" STOP ")).toBe(true);
    expect(w.isOptOut("stop please")).toBe(false);
  });
});

describe("HTTP client retries", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("retries transient failures, then succeeds", async () => {
    const { request } = await import("@/lib/integrations/server/http");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response("busy", { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(request("https://api.test/x", { service: "Test", retries: 2 })).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("doesn't retry auth errors and never follows redirects", async () => {
    const { request, IntegrationError } = await import("@/lib/integrations/server/http");
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { message: "Invalid token Bearer abc.def" } }), { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);
    const err = (await request("https://api.test/x", { service: "Test", retries: 3 }).catch((e: unknown) => e)) as InstanceType<typeof IntegrationError>;
    expect(err).toBeInstanceOf(IntegrationError);
    expect(err.code).toBe("auth");
    expect(err.message).not.toContain("abc.def");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![1].redirect).toBe("manual");

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 302, headers: { location: "http://169.254.169.254/" } })));
    const r = (await request("https://hooks.zapier.com/x", { service: "Zapier", retries: 0 }).catch((e: unknown) => e)) as InstanceType<typeof IntegrationError>;
    expect(r.code).toBe("config");
  });

  it("gives up after the retry budget with a retryable error", async () => {
    const { request, IntegrationError } = await import("@/lib/integrations/server/http");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 500 })));
    const err = (await request("https://api.test/x", { service: "Test", retries: 1 }).catch((e: unknown) => e)) as InstanceType<typeof IntegrationError>;
    expect(err.retryable).toBe(true);
  });
});

describe("Developer API keys", () => {
  it("generates keys that match the database constraints and hash deterministically", async () => {
    const { generateKey, hashKey } = await import("@/lib/integrations/server/api-keys");
    const k = generateKey();
    expect(k.key).toMatch(/^tq_live_[A-Za-z0-9]{32}$/);
    expect(k.prefix).toMatch(/^tq_live_[A-Za-z0-9]{4,8}$/);
    expect(k.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashKey(k.key)).toBe(k.hash);
    expect(generateKey().key).not.toBe(k.key);
  });

  it("round-trips pagination cursors and rejects junk", async () => {
    const { decodeCursor, encodeCursor } = await import("@/lib/integrations/server/api-response");
    const c = encodeCursor("2026-12-03T10:00:00.000Z", "3f2b8c1e-1234-4abc-9def-001122334455");
    expect(decodeCursor(c)).toEqual({ createdAt: "2026-12-03T10:00:00.000Z", id: "3f2b8c1e-1234-4abc-9def-001122334455" });
    expect(decodeCursor("garbage")).toBeNull();
    expect(decodeCursor(Buffer.from("2026-01-01|1 or 1=1").toString("base64url"))).toBeNull();
  });
});
