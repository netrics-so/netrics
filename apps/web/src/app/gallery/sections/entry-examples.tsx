import type { ReactNode } from "react";

import { BrandSurface } from "@netrics/ui/components/entry-frame";
import { Logo, type LogoVariant } from "@netrics/ui/components/logo";
import { cn } from "@netrics/ui/lib/cn";

/*
 * The entry section's examples (sections/entry.tsx): the logo's three
 * variants on the three grounds an entry page has (the form pane's
 * surface, the page's background, the brand pane's graphite), and the
 * password fields in a column of an entry block's width.
 */

const WIDTHS: Record<LogoVariant, string> = {
  symbol: "w-16",
  horizontal: "w-40",
  board: "w-56",
};

export type Ground = "surface" | "background" | "graphite";

/** One ground with the three variants on it, captioned. */
export function LogoGround({
  ground,
  label,
  name,
  captions,
}: {
  ground: Ground;
  label: string;
  /** The logo's accessible name ("netrics"). */
  name: string;
  captions: Record<LogoVariant, string>;
}) {
  const variants: LogoVariant[] = ["symbol", "horizontal", "board"];
  const body = (
    <div className="flex flex-wrap items-end gap-x-8 gap-y-4 p-4">
      {variants.map((variant) => (
        <figure key={variant} className="m-0 flex flex-col items-start gap-2">
          <Logo
            variant={variant}
            tone={ground === "graphite" ? "on-brand" : "auto"}
            label={name}
            className={WIDTHS[variant]}
          />
          <figcaption className="text-xs">{captions[variant]}</figcaption>
        </figure>
      ))}
    </div>
  );
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p className="m-0 text-xs font-semibold text-ink-muted">{label}</p>
      {ground === "graphite" ? (
        <BrandSurface
          data-testid="gallery-entry-graphite"
          className="rounded-card"
        >
          {body}
        </BrandSurface>
      ) : (
        <div
          className={cn(
            "rounded-card text-ink-muted ring-1 ring-line ring-inset",
            ground === "surface" ? "bg-surface" : "bg-background",
          )}
        >
          {body}
        </div>
      )}
    </div>
  );
}

/** A column as wide as an entry page's block (24 rem), or 320 px. */
export function EntryColumn({
  narrow = false,
  children,
}: {
  narrow?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex w-full min-w-0 flex-col gap-5",
        narrow
          ? "max-w-80 rounded-control border border-dashed border-line-strong p-2"
          : "max-w-[24rem]",
      )}
    >
      {children}
    </div>
  );
}
