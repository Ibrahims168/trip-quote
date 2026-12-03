"use client";
import { useEffect } from "react";
import { Puzzle, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { reportClientError } from "@/lib/report-error";

export default function ExtensionsError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { reportClientError(error, "extensions"); }, [error]);
  return (
    <div className="grid min-h-[50dvh] place-items-center px-6">
      <div className="max-w-sm text-center">
        <span className="mx-auto grid size-11 place-items-center rounded-full bg-muted text-muted-foreground"><Puzzle className="size-5" /></span>
        <h1 className="mt-4 text-lg font-semibold tracking-tight">Extensions couldn&apos;t load</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">Your extensions and settings are safe. Everything else in TripQuote keeps working.{error.digest ? ` Reference ${error.digest}.` : ""}</p>
        <Button className="mt-5" variant="outline" onClick={reset}><RotateCw className="size-4" /> Try again</Button>
      </div>
    </div>
  );
}
