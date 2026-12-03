"use client";
import { useEffect } from "react";

/** Opens the browser's print dialog (Save as PDF) once images have loaded. Used by ?print=1 links. */
export function AutoPrint() {
  useEffect(() => {
    const go = () => setTimeout(() => window.print(), 300);
    if (document.readyState === "complete") go();
    else window.addEventListener("load", go, { once: true });
  }, []);
  return null;
}
