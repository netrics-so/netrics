"use client";

import { useEffect, useState, type ComponentProps } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

/**
 * The spinning ring alone, decorative: for controls that say what is busy
 * themselves (a loading Button). Stands still under reduced motion.
 */
export function SpinnerMark({
  className,
  ...native
}: { className?: string } & NativeAttributes) {
  return (
    <span
      {...native}
      aria-hidden="true"
      data-slot="spinner-mark"
      className={cn(
        "inline-block size-4 shrink-0 rounded-full border-2 border-current/25 border-t-current motion-safe:animate-spin",
        className,
      )}
    />
  );
}

export type SpinnerProps = Omit<ComponentProps<"span">, "children"> & {
  /** What is loading; read by screen readers, not shown. */
  label: string;
};

/**
 * Something is loading: a status that screen readers announce. A live
 * region is announced when its content changes, not when it arrives with
 * its content, so the status is drawn silent (on the server and in the
 * first render) and its words are added once it is on the page: a
 * Spinner that is there from the start (a page's loading state) is
 * announced too.
 */
export function Spinner({ label, className, ...props }: SpinnerProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return (
    <span
      role="status"
      data-slot="spinner"
      className={cn("inline-flex items-center text-ink-muted", className)}
      {...props}
    >
      <SpinnerMark />
      {mounted ? <span className="sr-only">{label}</span> : null}
    </span>
  );
}
