import Link from "next/link";
import { Compass } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center px-6">
      <div className="text-center">
        <Compass className="mx-auto size-10 text-primary" />
        <h1 className="mt-4 font-display text-4xl text-navy">Off the map</h1>
        <p className="mt-2 text-muted-foreground">This page doesn&apos;t exist, or the quotation link is no longer valid.</p>
        <Button asChild className="mt-6"><Link href="/">Back to TripQuote</Link></Button>
      </div>
    </div>
  );
}
