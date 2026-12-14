"use client";

import { cloneElement, type ReactElement, type ReactNode } from "react";

import { oneCallerElement } from "#lib/caller-element";
import { cn } from "#lib/cn";
import type { NativeAttributes } from "#lib/native";

import { mergeChildProps } from "./button";
import { Icon } from "./icon";
import { Truncate } from "./truncate";

export type StepState = "done" | "current" | "upcoming";

export type StepperStep = {
  id: string;
  /** The step's name. */
  label: string;
  state: StepState;
  /**
   * A done step's link, without children: `<Link href="?step=connect" />`.
   * Ignored on the current and upcoming steps, which are never links.
   */
  render?: ReactElement;
};

/**
 * Words for a step's state, read by assistive technology only (the
 * marker shows it to the eye): "completed", "not yet available". The
 * current step is marked aria-current="step" already; give `current`
 * only where that is not announced well enough.
 */
export type StepperStateLabels = {
  done: string;
  current?: string;
  upcoming: string;
};

export type StepperProps = {
  /** The navigation's accessible name ("Steps"). */
  label: string;
  steps: StepperStep[];
  /**
   * Where the user is, for phones ("Step 2 of 4"): below 720 px the list
   * gives way to this line and the current step's name.
   */
  compactText: string;
  /** The steps' states in words, for assistive technology. */
  stateLabels?: StepperStateLabels;
} & NativeAttributes;

/** The round marker: a check when done, else the step's number. */
function Marker({ state, number }: { state: StepState; number: number }) {
  return (
    <span
      aria-hidden="true"
      data-slot="stepper-marker"
      className={cn(
        "grid size-6 shrink-0 place-items-center rounded-full text-xs leading-none font-semibold tabular-nums",
        "transition-[background-color,box-shadow,color] duration-fast ease-standard",
        state === "done" && "bg-accent text-on-accent",
        state === "current" &&
          "bg-surface text-ink shadow-[inset_0_0_0_1.5px_var(--accent)]",
        state === "upcoming" &&
          "bg-surface text-ink-muted shadow-[inset_0_0_0_1px_var(--line-strong)]",
      )}
    >
      {state === "done" ? <Icon name="check" size={14} /> : number}
    </span>
  );
}

/*
 * The steps of a wizard (spec "Wizard"): an ordered list in a navigation
 * landmark. Done steps the caller can return to are links (their
 * `render`); the current step is marked aria-current="step"; later steps
 * are plain text, never a link or a button, so Tab skips them. With
 * `stateLabels` each step also says its state in words, hidden from
 * sight: in a done step's link name ("Choose source, completed") and
 * after an upcoming step's name ("not yet available"); aria-disabled
 * would say nothing on a plain span. Router-agnostic: the caller passes
 * the link element.
 *
 * From the phone breakpoint up the steps sit in a row, each a marker with
 * a hairline to the next and its name under it, cut with an ellipsis
 * (Truncate, the whole name in the title while cut) when four German
 * names meet a narrow column. Below it, the list goes (display: none, so
 * assistive technology skips it too) and one line says where the user is:
 * `compactText` and the current step's name, which wraps, over a bar of
 * one segment per step. Layout is CSS only: right at the first paint.
 */
export function Stepper({
  label,
  steps,
  compactText,
  stateLabels,
  ...native
}: StepperProps) {
  const current = steps.find((step) => step.state === "current");
  return (
    <nav {...native} aria-label={label} data-slot="stepper" className="min-w-0">
      <ol
        data-slot="stepper-list"
        className="m-0 flex min-w-0 list-none gap-2 p-0 max-phone:hidden"
      >
        {steps.map((step, index) => {
          const content: ReactNode = (
            <>
              <Marker state={step.state} number={index + 1} />
              <Truncate
                className={cn(
                  "max-w-full text-[13px] leading-5",
                  step.state === "upcoming"
                    ? "font-medium text-ink-muted"
                    : "font-semibold text-ink",
                )}
              >
                {step.label}
              </Truncate>
              {stateLabels?.[step.state] ? (
                // Part of the step's name (the link's, for a done one),
                // after a comma: "Choose source, completed".
                <span data-slot="stepper-state" className="sr-only">
                  {`, ${stateLabels[step.state]}`}
                </span>
              ) : null}
            </>
          );
          const shared =
            "flex max-w-full min-w-0 flex-col items-start gap-2 py-1";
          let body: ReactNode;
          if (step.state === "done" && step.render) {
            const element = oneCallerElement(step.render, "A step's render");
            const merged = mergeChildProps(
              { "data-slot": "stepper-link" },
              element.props,
            );
            merged.className = cn(
              shared,
              "rounded-small no-underline outline-none",
              "hover:[&>[data-slot=truncate]]:underline hover:[&>[data-slot=truncate]]:underline-offset-4",
              "focus-visible:focus-ring",
              element.props.className as string | undefined,
            );
            body = cloneElement(element, merged, content);
          } else if (step.state === "current") {
            body = (
              <span
                aria-current="step"
                data-slot="stepper-current"
                className={shared}
              >
                {content}
              </span>
            );
          } else if (step.state === "upcoming") {
            body = (
              <span data-slot="stepper-upcoming" className={shared}>
                {content}
              </span>
            );
          } else {
            body = (
              <span data-slot="stepper-done" className={shared}>
                {content}
              </span>
            );
          }
          return (
            <li
              key={step.id}
              data-slot="stepper-step"
              data-state={step.state}
              className={cn(
                "relative flex min-w-0 flex-1 flex-col",
                // The hairline to the next step, level with the marker's
                // middle (py-1 + 12 px), 8 px clear of both markers:
                // accent once the step is done.
                "after:pointer-events-none after:absolute after:start-8 after:end-0 after:top-4 after:h-px after:content-[''] last:after:hidden",
                step.state === "done" ? "after:bg-accent" : "after:bg-line",
              )}
            >
              {body}
            </li>
          );
        })}
      </ol>
      <p
        data-slot="stepper-compact"
        className="m-0 flex min-w-0 flex-col gap-1.5 break-words hyphens-auto phone:hidden"
      >
        <span className="text-xs leading-4 font-medium text-ink-muted tabular-nums">
          {compactText}
        </span>
        {current ? (
          <span className="text-sm leading-5 font-semibold text-ink">
            {current.label}
          </span>
        ) : null}
        <span aria-hidden="true" className="mt-1 flex gap-1">
          {steps.map((step) => (
            <span
              key={step.id}
              className={cn(
                "h-1 flex-1 rounded-full",
                step.state === "upcoming" ? "bg-fill" : "bg-accent",
              )}
            />
          ))}
        </span>
      </p>
    </nav>
  );
}
