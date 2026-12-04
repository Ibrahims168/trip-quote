/** Analytics tab ids — shared by the server page (URL parsing) and the client shell. */
export const TAB_IDS = ["performance", "sales", "destinations", "profit", "customers", "forecast", "simulator"] as const;
export type TabId = (typeof TAB_IDS)[number];
export const isTabId = (v: unknown): v is TabId => typeof v === "string" && (TAB_IDS as readonly string[]).includes(v);
