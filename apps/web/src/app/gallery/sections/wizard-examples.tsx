"use client";

import { PAGE_SCROLL_CONTAINER } from "@netrics/ui/components/page";
import { cn } from "@netrics/ui/lib/cn";
import { useEffect, useRef, type ReactNode } from "react";

/*
 * The wizard example's stand-in for the shell's <main>: a box of fixed
 * height that scrolls while the window does not, with the page padding
 * (PAGE_SCROLL_CONTAINER), so the WizardFrame's footer pins to its bottom
 * as it does in the app. A new step starts at the top, as a new page
 * would (the box itself stays, so the browser does not reset it).
 */
export function WizardScrollBox({
  step,
  children,
  testId = "gallery-wizard-container",
}: {
  step: number;
  children: ReactNode;
  /** The box's test id (one per example). */
  testId?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    box.current?.scrollTo({ top: 0 });
  }, [step]);
  return (
    <div
      ref={box}
      data-testid={testId}
      className={cn(
        "h-144 max-h-[80dvh] min-w-0 overflow-auto overscroll-contain rounded-card bg-surface ring-1 ring-line ring-inset",
        PAGE_SCROLL_CONTAINER,
      )}
    >
      {children}
    </div>
  );
}
