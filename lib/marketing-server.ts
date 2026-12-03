import "server-only";
import { INTEGRATIONS, INTEGRATION_CATEGORIES, type IntegrationDef } from "@/lib/integrations/catalog";
import { operatorReady } from "@/lib/integrations/server/oauth";
import type { HubNode, HubStatus } from "@/lib/marketing";

/**
 * "available"   — live and connectable today.
 * "development" — built, but its OAuth app isn't registered yet, so nobody can connect it.
 * "planned"     — on the roadmap ("coming_soon" in the catalog).
 */
export function integrationStatus(def: IntegrationDef): HubStatus {
  if (def.availability === "coming_soon") return "planned";
  if (def.connection.type === "oauth" && !operatorReady(def.connection.provider)) return "development";
  return "available";
}

export function hubNodes(ids?: string[]): HubNode[] {
  const list = ids ? ids.map((id) => INTEGRATIONS.find((i) => i.id === id)).filter((x): x is IntegrationDef => Boolean(x)) : INTEGRATIONS;
  return list.map((d) => ({ id: d.id, name: d.name, brand: d.brand, status: integrationStatus(d), tagline: d.tagline, category: INTEGRATION_CATEGORIES[d.category] }));
}
