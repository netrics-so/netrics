import { useId, type ReactNode } from "react";

import { cn } from "#lib/cn";

export type SectionProps = {
  /** A second-level heading that also names the section. */
  title?: string;
  /** One or two lines under the title. */
  description?: string;
  /** Controls for the whole section, at the right of its head. */
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
};

/**
 * A group of a page under a small uppercase heading (mockup's group
 * heading, ".gbox h3"): a region named by its title, or a plain group
 * when it has none. Spacing between sections is the Page's.
 */
export function Section({
  title,
  description,
  actions,
  children,
  className,
}: SectionProps) {
  const headingId = useId();
  const head =
    title || description || actions ? (
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        {title || description ? (
          <div className="flex min-w-0 flex-col gap-1">
            {title ? (
              <h2
                id={headingId}
                className="m-0 text-xs leading-4 font-semibold tracking-[0.06em] break-words text-ink-muted uppercase"
              >
                {title}
              </h2>
            ) : null}
            {description ? (
              <p className="m-0 max-w-prose text-[13px] break-words text-ink-muted">
                {description}
              </p>
            ) : null}
          </div>
        ) : null}
        {actions ? (
          <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2">
            {actions}
          </div>
        ) : null}
      </div>
    ) : null;
  const classes = cn("flex min-w-0 flex-col gap-3", className);

  return title ? (
    <section
      data-slot="section"
      aria-labelledby={headingId}
      className={classes}
    >
      {head}
      {children}
    </section>
  ) : (
    <div data-slot="section" className={classes}>
      {head}
      {children}
    </div>
  );
}
