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

/** Examples side by side, wrapping on narrow screens. */
export function GalleryRow({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2">{children}</div>;
}

/**
 * One example with a caption under it, for states that need naming
 * (focused, disabled, loading).
 */
export function GalleryState({
  caption,
  children,
}: {
  caption: string;
  children: ReactNode;
}) {
  return (
    <figure className="m-0 flex flex-col items-start gap-2">
      {children}
      <figcaption className="text-xs text-ink-muted">{caption}</figcaption>
    </figure>
  );
}

/**
 * A narrow box (14 rem, dashed) for long-text examples: what a component
 * does when its text does not fit, as in a table cell or a phone footer.
 */
export function GalleryNarrow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <GalleryGroup label={label}>
      <div className="flex w-56 max-w-full flex-col items-start gap-2 rounded-control border border-dashed border-line-strong p-2">
        {children}
      </div>
    </GalleryGroup>
  );
}
