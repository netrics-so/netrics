"use client";

import { useEffect, useRef, type ReactNode } from "react";

import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

export type WizardWidth = "column" | "full";

/**
 * The frame's own heading: a full-page wizard names itself and gives its
 * way out; a wizard inside a page whose header names it (a saved custom
 * API's Builder tab under its PageHeader and tabs) has neither, so the
 * page keeps one <h1>.
 */
type WizardHeading =
  | {
      /** The wizard's name: the page's one <h1>. */
      title: string;
      /** One or two lines under the title. */
      description?: string;
      /** The way out, above the title: a back or cancel link. */
      back: ReactNode;
    }
  | { title?: never; description?: never; back?: never };

export type WizardStepperWidth = "column" | "full";

export type WizardFrameProps = WizardHeading & {
  /** The Stepper. */
  stepper: ReactNode;
  /** The current step's content. */
  children: ReactNode;
  /**
   * The step's actions, at the end of the pinned footer (Back, Continue).
   * With neither `footer` nor `footerStart` (null: a step whose actions
   * are its own) there is no footer bar.
   */
  footer: ReactNode;
  /** An action at the footer's start (Save draft). */
  footerStart?: ReactNode;
  /**
   * column (default): the step in a readable column of at most 720 px;
   * full: the whole width (a grid of cards, a builder).
   */
  width?: WizardWidth;
  /**
   * column (default): the Stepper keeps to the 720 px column with the
   * header; full: it spans the frame's width, for six or more steps
   * whose names would be cut in the column (the custom API builder). The
   * step and the footer's actions keep their own width.
   */
  stepperWidth?: WizardStepperWidth;
  /**
   * The current step's key (its `?step=` value). When it changes after
   * the first render, the focus moves to the title, so a followed step
   * link (gone with its step) leaves the focus at the top of the new
   * step instead of on the page's body. Without it the focus is left
   * alone.
   */
  step?: string | number;
} & NativeAttributes;

/** The readable column: 720 px. */
const COLUMN = "max-w-180";

/** Buttons (and button-styled links) 44 px high for a finger on phones. */
const TOUCH = "max-phone:[&_[data-slot=button]]:min-h-11";

/*
 * A wizard's page (spec "Wizard"): back or cancel link, title, Stepper,
 * the step's content, and a footer with the step's actions pinned to the
 * bottom of the scroll container. It goes straight into the element that
 * scrolls the page (the shell's <main>, PAGE_SCROLL_CONTAINER) in place
 * of a Page, and fills at least its height, so the footer sits at the
 * bottom even under a short step.
 *
 * The footer is sticky like PageHeader's pinned bar and reads the same
 * variables: it reaches the container's side edges through
 * --page-pad-x and its bottom edge through --page-pad-y (browsers stick
 * inside the container's padding, the negative offset puts it flush). It
 * stays inside the container's own padding box, so nothing widens the
 * page; outside a Page container both are 0. The container keeps a
 * focused control clear of it (scroll padding, page.tsx).
 *
 * Without actions (no `footer`, no `footerStart`) the footer bar is left
 * out, so a step whose actions are its own has no empty bar pinned over it.
 *
 * On phones, the buttons in the back slot and the footer are 44 px high
 * (touch targets), 40 px elsewhere as everywhere.
 *
 * Focus: when `step` changes after the first render, the <h1>
 * (tabIndex -1, no ring: a reading position, not a control) takes the
 * focus, which scrolls only as far as it needs; screen readers read the
 * title, and the next Tab lands in the step's header. Not on arrival:
 * a page that just loaded keeps its own focus. "use client" for this
 * one effect.
 *
 * Header, Stepper and footer actions keep to the 720 px column in both
 * widths, so they line up with a form; `full` only widens the content.
 * `stepperWidth="full"` lets the Stepper alone span the frame (the title
 * stays in the column).
 */
export function WizardFrame({
  title,
  description,
  back,
  stepper,
  children,
  footer,
  footerStart,
  width = "column",
  stepperWidth = "column",
  step,
  ...native
}: WizardFrameProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(step);
  useEffect(() => {
    if (Object.is(shown.current, step)) return;
    shown.current = step;
    heading.current?.focus();
  }, [step]);
  return (
    <div
      {...native}
      data-slot="wizard-frame"
      data-width={width}
      className="flex min-h-full min-w-0 flex-col gap-6 animate-rise-in"
    >
      <header
        data-slot="wizard-header"
        data-stepper-width={stepperWidth}
        className={cn(
          "flex w-full min-w-0 flex-col gap-5",
          stepperWidth === "column" && COLUMN,
        )}
      >
        {title ? (
          <div
            className={cn(
              "flex min-w-0 flex-col items-start gap-1.5",
              stepperWidth === "full" && COLUMN,
            )}
          >
            {back ? (
              <div
                data-slot="wizard-back"
                className={cn("flex max-w-full min-w-0", TOUCH)}
              >
                {back}
              </div>
            ) : null}
            <h1
              ref={heading}
              tabIndex={-1}
              className="m-0 max-w-full min-w-0 text-[28px] leading-[1.2] font-semibold tracking-[-0.025em] text-balance break-words hyphens-auto text-ink outline-none max-phone:text-2xl"
            >
              {title}
            </h1>
            {description ? (
              <p className="m-0 max-w-prose text-sm leading-5 break-words hyphens-auto text-ink-muted">
                {description}
              </p>
            ) : null}
          </div>
        ) : null}
        {stepper}
      </header>
      <div
        data-slot="wizard-body"
        className={cn(
          "flex w-full min-w-0 flex-1 flex-col",
          width === "column" && COLUMN,
        )}
      >
        {children}
      </div>
      {hasContent(footer) || hasContent(footerStart) ? (
        <div
          data-slot="wizard-footer"
          className={cn(
            "sticky bottom-[calc(var(--page-pad-y,0px)*-1)] z-10",
            "-mx-(--page-pad-x) -mb-(--page-pad-y) px-(--page-pad-x)",
            "border-t border-line-soft bg-surface",
            "py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]",
            TOUCH,
          )}
        >
          <div
            className={cn(
              "flex w-full min-w-0 flex-wrap items-center gap-2",
              width === "column" && COLUMN,
            )}
          >
            {footerStart ? (
              <div
                data-slot="wizard-footer-start"
                className="flex max-w-full min-w-0 flex-wrap items-center gap-2"
              >
                {footerStart}
              </div>
            ) : null}
            <div
              data-slot="wizard-footer-actions"
              className="ms-auto flex max-w-full min-w-0 flex-wrap items-center justify-end gap-2"
            >
              {footer}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Whether a slot holds anything React renders. */
const hasContent = (node: ReactNode) =>
  node !== null && node !== undefined && node !== false && node !== "";
