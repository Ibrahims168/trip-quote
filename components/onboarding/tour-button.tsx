"use client";
import { Compass } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { TOUR_BY_ID } from "@/lib/onboarding/tours";
import { useOnboardingOptional } from "./provider";

/** Starts a registered product tour. Renders nothing outside the dashboard or for unknown tours. */
export function TourButton({ tour, children, ...props }: { tour: string; children?: React.ReactNode } & Omit<ButtonProps, "onClick">) {
  const ob = useOnboardingOptional();
  const def = TOUR_BY_ID.get(tour);
  if (!ob || !def) return null;
  return (
    <Button type="button" variant="ghost" size="sm" {...props} onClick={() => ob.startTour(tour)}>
      <Compass className="size-3.5" /> {children ?? `Take the ${def.minutes}-minute tour`}
    </Button>
  );
}
