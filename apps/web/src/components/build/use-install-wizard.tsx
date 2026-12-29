"use client";

import { Skeleton } from "@netrics/ui/components/skeleton";
import { Stepper, type StepperStep } from "@netrics/ui/components/stepper";
import { useRouter, useSearchParams } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";

import { ShallowLink } from "@/components/page/shallow-link";
import { useT } from "@/lib/i18n/client";
import {
  pushPageState,
  replacePageState,
  useFinishedPageStates,
  useLeaveGuard,
} from "@/lib/leave-guard";
import { usePressGate, type PressGate } from "@/lib/press-gate";

/*
 * The shell both template install wizards share (the App Portfolio's and
 * the Developer Portfolio's): the steps in the URL (`?step=`), the leave
 * guard, the finished flow after the install, the gate on a step's
 * action, the focus queue and the Stepper. The steps' markup stays each
 * template's own.
 *
 * - `go` moves to a step: one history entry, none for the step shown.
 * - The URL follows the step shown: on arrival and whenever the URL or the
 *   step changes, a `?step=` the choices do not reach (a reload, a link, a
 *   choice undone, a source the server refused) is written as the step
 *   shown, in place. Once installed only on arrival (a reload or link to
 *   another step is written as Done): the Back from Done is the finished
 *   flow's (useFinishedPageStates). Not before the session's install was
 *   looked for and the sources are known.
 * - Changed and not installed: leaving asks, browser Back included.
 * - The action of a step that just appeared takes a pointer press only
 *   once the step has been on screen a moment (usePressGate).
 * - The focus after a step change goes to the title (WizardFrame), unless
 *   a field waits for it (`focusOn`); a field error the server tied to a
 *   choice moves there.
 * - `create` installs once and moves to Done once, while the wizard is
 *   still shown; `installAnother` starts over from the first step.
 */

/** Focuses `id`, or the first control inside it (a group of boxes). */
function focusControl(id: string) {
  const element = document.getElementById(id);
  if (!element) return;
  const control = element.matches("input, button, a[href], [tabindex]")
    ? element
    : (element.querySelector<HTMLElement>(
        'input:not([type="hidden"]), button, [role="checkbox"], a[href], [tabindex="0"]',
      ) ?? element);
  control.focus({ preventScroll: true });
  control.scrollIntoView?.({ block: "center" });
}

export type InstallWizardShell<S extends string> = {
  /** To a step: one history entry, none for the step already shown. */
  go: (target: S) => void;
  /** Shows `target` (going there when needed), then focuses `id`. */
  focusOn: (target: S, id: string) => void;
  gate: PressGate;
  /** Create: installs once (not while `blocked`), then Done once. */
  create: (event: MouseEvent<HTMLButtonElement>, blocked: boolean) => void;
  /** "Install another": forgets the install, back to the first step. */
  installAnother: () => void;
  /** The Stepper, or null until the step can be shown. */
  stepper: ReactNode;
  /** The leave guard's dialog: render it in the frame. */
  leaveDialog: ReactNode;
  /** Until the session's install was looked for: no step, a skeleton. */
  pending: ReactNode;
};

export function useInstallWizard<S extends string>({
  steps,
  step,
  requested,
  href,
  checked,
  known,
  installed,
  dirty,
  focusTarget,
  install,
  startOver,
  leaveTo,
  labels,
}: {
  steps: readonly S[];
  /** The step shown (resolved from the URL and the choices). */
  step: S;
  /** `?step=` as the URL has it. */
  requested: string | undefined;
  href: (target: S) => string;
  /** The session's install was looked for. */
  checked: boolean;
  /** The sources are known (or the install is): the URL can be corrected. */
  known: boolean;
  installed: boolean;
  /** Changed and not installed. */
  dirty: boolean;
  /** A field the server's refusal belongs to: shown and focused once. */
  focusTarget: { step: S; id: string; error: unknown } | null;
  install: () => Promise<boolean>;
  startOver: () => void;
  /** Where Leave goes when nothing of the app is below (a new tab). */
  leaveTo: string;
  labels: {
    steps: Record<S, string>;
    label: string;
    compact: (current: number, total: number) => string;
    completed: string;
    upcoming: string;
  };
}): InstallWizardShell<S> {
  const common = useT("common");
  const router = useRouter();
  const params = useSearchParams();
  const index = steps.indexOf(step);

  const go = (target: S) => {
    const next = href(target);
    if (next !== window.location.pathname + window.location.search)
      pushPageState(next);
  };

  const leaveDialog = useLeaveGuard(dirty, common("leaveUnsaved"), {
    history: true,
    onLeaveInPlace: () => router.push(leaveTo),
  });

  // The URL follows the step shown (see above), keyed by URL and step.
  const url = params.toString();
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!checked || !known) return;
    const key = `${url}\u0000${step}`;
    if (handled.current === key) return;
    const arrival = handled.current === null;
    handled.current = key;
    if (installed && !arrival) return;
    // The bare URL (from Templates) is the first step and stays as it is.
    if (requested === undefined ? step !== steps[0] : requested !== step)
      replacePageState(href(step));
    // href follows the page's base, which the URL holds.
  }, [checked, known, url, step, installed, requested]);

  useFinishedPageStates(step === "done" && installed);

  const gate = usePressGate(checked ? step : null);

  const [pendingFocus, setPendingFocus] = useState<{
    step: S;
    id: string;
  } | null>(null);
  useEffect(() => {
    if (!pendingFocus || pendingFocus.step !== step) return;
    focusControl(pendingFocus.id);
    setPendingFocus(null);
  }, [pendingFocus, step]);
  const focusOn = (target: S, id: string) => {
    setPendingFocus({ step: target, id });
    if (target !== step) go(target);
  };

  // An error the server tied to a choice: to its step, at its field.
  const shownError = useRef<unknown>(null);
  useEffect(() => {
    if (!focusTarget || shownError.current === focusTarget.error) return;
    shownError.current = focusTarget.error;
    focusOn(focusTarget.step, focusTarget.id);
    // focusOn reads the step of this render.
  }, [focusTarget?.error]);

  // Mounted: an install that answers after the wizard was left writes
  // no Done URL onto the page that follows (Done shows on coming back).
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const toDone = useRef(false);
  const create = (event: MouseEvent<HTMLButtonElement>, blocked: boolean) => {
    if (!gate.accept(event) || blocked) return;
    void install().then((done) => {
      if (done && mounted.current && !toDone.current) {
        toDone.current = true;
        go("done" as S);
      }
    });
  };
  const installAnother = () => {
    startOver();
    toDone.current = false;
    go(steps[0]!);
  };

  const stepItems: StepperStep[] = steps.map((id, at) => {
    const state = at < index ? "done" : at === index ? "current" : "upcoming";
    // A done step is a link back while the choices can change.
    const link = state === "done" && !installed;
    return {
      id,
      label: labels.steps[id],
      state,
      ...(link ? { render: <ShallowLink href={href(id)} /> } : {}),
    };
  });
  const stepper = checked ? (
    <Stepper
      label={labels.label}
      compactText={labels.compact(index + 1, steps.length)}
      stateLabels={{ done: labels.completed, upcoming: labels.upcoming }}
      steps={stepItems}
    />
  ) : null;

  const pending = (
    <div className="flex min-w-0 flex-col gap-4" aria-busy="true">
      <Skeleton className="h-5 w-1/2" />
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-11 w-full" />
    </div>
  );

  return {
    go,
    focusOn,
    gate,
    create,
    installAnother,
    stepper,
    leaveDialog,
    pending,
  };
}
