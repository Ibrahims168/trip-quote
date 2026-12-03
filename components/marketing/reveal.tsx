"use client";
import { useEffect } from "react";

/**
 * Progressive scroll reveals for any element with `data-reveal`
 * (optional `style={{ "--reveal-delay": "120ms" }}`). Content is fully visible
 * without JavaScript; one shared observer keeps it cheap.
 */
export function RevealObserver() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const root = document.documentElement;
    root.classList.add("js-reveal");
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) { e.target.setAttribute("data-shown", ""); io.unobserve(e.target); }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );
    const scan = () => document.querySelectorAll("[data-reveal]:not([data-shown])").forEach((el) => {
      // Anything already in view on load is shown immediately (no flash on refresh mid-page)
      const r = el.getBoundingClientRect();
      if (r.top < window.innerHeight && r.bottom > 0 && r.top < 80) el.setAttribute("data-shown", "");
      else io.observe(el);
    });
    scan();
    const mo = new MutationObserver(scan);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => { io.disconnect(); mo.disconnect(); root.classList.remove("js-reveal"); };
  }, []);
  return null;
}
