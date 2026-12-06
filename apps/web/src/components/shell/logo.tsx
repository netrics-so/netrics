import { cn } from "@netrics/ui/lib/cn";

/*
 * The placeholder logo (spec "Top bar"): a rounded square outline around
 * a ring, in the ink colour, until the real logo exists. Decorative: the
 * button or link around it carries the name.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 28"
      aria-hidden="true"
      focusable="false"
      className={cn("size-7 shrink-0 text-ink", className)}
      fill="none"
      stroke="currentColor"
    >
      <rect x="1" y="1" width="26" height="26" rx="8" strokeWidth="2" />
      <circle cx="14" cy="14" r="3.75" strokeWidth="2.5" />
    </svg>
  );
}

/** The wordmark beside the mark: the product name, not translated. */
export function Wordmark({
  children,
  className,
}: {
  children: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "text-[15px] font-[650] tracking-[-0.01em] whitespace-nowrap text-ink",
        className,
      )}
    >
      {children}
    </span>
  );
}
