import { cn } from "@netrics/ui/lib/cn";

/**
 * The small red dot that says "something needs attention" on a control
 * (mockup ".round .dot"): the bell, Sync health in the minimized menu.
 * Decorative: the control's name says it. Positioned by the caller
 * (`className`, spacing scale); the ring separates it from what is under
 * it, in that surface's colour.
 */
export function AttentionDot({
  ring,
  className,
  "data-testid": testId,
}: {
  ring: "surface" | "background";
  className?: string;
  "data-testid"?: string;
}) {
  return (
    <span
      aria-hidden="true"
      data-testid={testId}
      className={cn(
        "absolute size-1.75 rounded-full bg-bad ring-2",
        ring === "surface" ? "ring-surface" : "ring-background",
        className,
      )}
    />
  );
}
