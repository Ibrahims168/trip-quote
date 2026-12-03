"use client";
import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, LayoutDashboard, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { reportClientError } from "@/lib/report-error";

/** Errors inside the app keep the sidebar visible so users can carry on elsewhere. */
export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportClientError(error, "dashboard");
  }, [error]);
  return (
    <div className="grid min-h-[55dvh] place-items-center px-6" role="alert">
      <div className="max-w-sm text-center">
        <span className="mx-auto grid size-11 place-items-center rounded-full bg-muted text-muted-foreground"><AlertTriangle className="size-5" /></span>
        <h1 className="mt-4 text-lg font-semibold tracking-tight">This page couldn&apos;t load</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Your data is safe. Try again, or continue from the dashboard.{error.digest ? ` Reference ${error.digest}.` : ""}
        </p>
        <div className="mt-5 flex justify-center gap-2">
          <Button variant="outline" onClick={reset}><RotateCw className="size-4" /> Try again</Button>
          <Button asChild variant="ghost"><Link href="/dashboard/home"><LayoutDashboard className="size-4" /> Home</Link></Button>
        </div>
      </div>
    </div>
  );
}
