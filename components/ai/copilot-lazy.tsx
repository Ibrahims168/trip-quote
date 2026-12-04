"use client";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useCopilot } from "./copilot-context";

// The Copilot panel (and its AI tools) is only downloaded the first time it opens —
// most page views never open it, so it shouldn't weigh on every dashboard page.
const Panel = dynamic(() => import("./copilot-panel").then((m) => m.CopilotPanel), { ssr: false });

export function CopilotPanelLazy({ defaultMarkup }: { defaultMarkup: number }) {
  const { open } = useCopilot();
  const [loaded, setLoaded] = useState(false);
  useEffect(() => { if (open) setLoaded(true); }, [open]);
  return loaded ? <Panel defaultMarkup={defaultMarkup} /> : null;
}
