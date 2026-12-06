import type { ReactNode } from "react";

/**
 * One gallery section: a box with a small heading, found by the visual
 * checks as `gallery-<name>` (e2e/visual/gallery.visual.spec.ts).
 */
export function GallerySection({
  name,
  heading,
  children,
}: {
  name: string;
  heading: string;
  children: ReactNode;
}) {
  const headingId = `gallery-${name}-heading`;
  return (
    <section
      data-testid={`gallery-${name}`}
      aria-labelledby={headingId}
      className="flex min-w-0 flex-col gap-6 rounded-card bg-surface p-5 ring-1 ring-line phone:p-6"
    >
      {/* The ! wins over globals.css's bare h2 rule until that file goes
          (ADR 0033 stage 1, Task 8). */}
      <h2
        id={headingId}
        className="m-0! text-xs! leading-4! font-semibold! tracking-[0.06em] text-ink-muted uppercase"
      >
        {heading}
      </h2>
      {children}
    </section>
  );
}

/** A labelled group inside a section. */
export function GalleryGroup({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <h3 className="m-0 text-sm font-semibold text-ink">{label}</h3>
      {children}
    </div>
  );
}
