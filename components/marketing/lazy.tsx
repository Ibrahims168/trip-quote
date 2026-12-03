"use client";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState, useSyncExternalStore, type ComponentType, type ReactNode } from "react";

/** Placeholder with the same footprint as the stage, so lazy demos never shift the layout. */
function StagePlaceholder({ ratio = "1200 / 750" }: { ratio?: string }) {
  return (
    <div className="w-full animate-pulse rounded-[14px] border bg-muted/60" style={{ aspectRatio: ratio }} aria-hidden>
      <div className="flex h-10 items-center gap-1.5 border-b px-4"><span className="size-3 rounded-full bg-border" /><span className="size-3 rounded-full bg-border" /><span className="size-3 rounded-full bg-border" /></div>
    </div>
  );
}
const Box = ({ h, className }: { h: string; className?: string }) => <div className={className} style={{ minHeight: h }} aria-hidden />;

const DesktopDemo = dynamic(() => import("./demo/hero-demo").then((m) => m.HeroDemo), { ssr: false, loading: () => <><div className="rounded-[20px] border p-1.5 sm:p-2"><StagePlaceholder /></div><div className="mt-5 h-[92px]" /></> });
const MobileDemo = dynamic(() => import("./demo/mobile-demo").then((m) => m.MobileDemo), { ssr: false, loading: () => <Box h="560px" /> });

const mq = "(max-width: 767px)";
const subscribe = (cb: () => void) => { const m = window.matchMedia(mq); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); };

/** Phones get a readable, native walkthrough; larger screens get the full product stage. */
export function LazyHeroDemo() {
  const small = useSyncExternalStore(subscribe, () => window.matchMedia(mq).matches, () => null as boolean | null);
  if (small === null) return <><div className="hidden rounded-[20px] border p-2 md:block"><StagePlaceholder /></div><Box h="560px" className="md:hidden" /></>;
  return small ? <MobileDemo /> : <DesktopDemo />;
}

export const LazyProductTour = deferred(dynamic(() => import("./product-tour").then((m) => m.ProductTour), { ssr: false, loading: () => <Box h="520px" /> }), () => <Box h="520px" />);
export const LazyAiShowcase = deferred(dynamic(() => import("./ai-section").then((m) => m.AiShowcase), { ssr: false, loading: () => <Box h="900px" /> }), () => <Box h="900px" />);
export const LazyBento = deferred(dynamic(() => import("./bento").then((m) => m.BentoGrid), { ssr: false, loading: () => <Box h="2200px" className="lg:!min-h-[1600px]" /> }), () => <Box h="2200px" className="lg:!min-h-[1600px]" />);
export const LazyCustomerShowcase = deferred(dynamic(() => import("./showcase").then((m) => m.CustomerShowcase), { ssr: false, loading: () => <StagePlaceholder /> }), () => <StagePlaceholder />);
export const LazySandbox = deferred(dynamic(() => import("./sandbox").then((m) => m.Sandbox), { ssr: false, loading: () => <Box h="640px" /> }), () => <Box h="640px" />);

/**
 * Mounts a below-the-fold section only when it comes near the viewport.
 * The placeholder has a similar footprint, so the page barely shifts; until
 * then the section costs no JavaScript, layout or animation work.
 */
function deferred<P extends object>(Comp: ComponentType<P>, placeholder: () => ReactNode) {
  function Deferred(props: P) {
    const ref = useRef<HTMLDivElement>(null);
    const [show, setShow] = useState(false);
    useEffect(() => {
      const el = ref.current;
      if (!el || typeof IntersectionObserver === "undefined") return setShow(true);
      // A deep link (/#solutions) needs the target rendered right away
      if (window.location.hash) return setShow(true);
      const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { setShow(true); io.disconnect(); } }, { rootMargin: "800px 0px" });
      io.observe(el);
      return () => io.disconnect();
    }, []);
    return show ? <Comp {...props} /> : <div ref={ref}>{placeholder()}</div>;
  }
  return Deferred;
}
