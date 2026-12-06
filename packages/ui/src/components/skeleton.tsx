import type { ComponentProps } from "react";

import { cn } from "#lib/cn";

/**
 * A placeholder for content that is loading: a text line by default; size
 * it with className (`h-10 w-1/2`). Hidden from assistive technology: pair
 * it with a Spinner or a busy region that says what is loading.
 */
export function Skeleton({
  className,
  ...props
}: Omit<ComponentProps<"div">, "children">) {
  return (
    <div
      aria-hidden="true"
      data-slot="skeleton"
      className={cn(
        "h-3 w-full rounded-full bg-fill bg-[linear-gradient(90deg,var(--fill)_25%,var(--subtle)_50%,var(--fill)_75%)] bg-size-[200%_100%] motion-safe:animate-shimmer",
        className,
      )}
      {...props}
    />
  );
}
