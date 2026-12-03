"use client";
import { useEffect } from "react";
import Link from "next/link";
import { RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { reportClientError } from "@/lib/report-error";

export default function RootError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportClientError(error, "root");
  }, [error]);
  return (
    <div className="grid min-h-[60dvh] place-items-center px-6">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold">Something went wrong</h1>
        <p className="mt-2 text-sm text-muted-foreground">An unexpected error occurred. Please try again — if it keeps happening, contact support{error.digest ? ` and quote reference ${error.digest}` : ""}.</p>
        <div className="mt-6 flex justify-center gap-2">
          <Button onClick={reset}><RotateCw className="size-4" /> Try again</Button>
          <Button asChild variant="outline"><Link href="/">Go to homepage</Link></Button>
        </div>
      </div>
    </div>
  );
}
