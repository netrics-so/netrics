import Link from "next/link";
import type { ReactNode } from "react";

import type { StoreTemplatePublishResult } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";
import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";
import type { StepState } from "@netrics/ui/components/stepper";
import { StatusChip } from "@netrics/ui/components/status-chip";

import type { Question } from "@/components/confirm-dialog";
import { dashboardHref, studioHref } from "@/lib/build-links";
import { ApiError, apiErrorMessage } from "@/lib/api";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import { useLocale, useT } from "@/lib/i18n/client";
import {
  itemSubject,
  itemValue,
  needsDecision,
  screensOn,
  swapState,
  type UpdateDashboard,
} from "@/lib/store-updates";

import type { Screen } from "./use-store-update";
import { useDescribe } from "./wording";

/**
 * The question before screens move: how many, which, and that it can be
 * undone.
 */
export function swapConfirmation(
  t: WebTranslator<"storeUpdate">,
  direction: "swap" | "swapBack",
  /** Null when the screens cannot be listed (the role cannot see them). */
  names: readonly string[] | null,
  locale: Locale,
): string {
  if (names === null)
    return t(
      direction === "swap"
        ? "progress.confirmSwapUnknown"
        : "progress.confirmSwapBackUnknown",
    );
  return t(
    direction === "swap" ? "progress.confirmSwap" : "progress.confirmSwapBack",
    {
      count: names.length,
      screens: new Intl.ListFormat(locale, { type: "conjunction" }).format(
        names,
      ),
    },
  );
}

/**
 * Asks before screens move (swap, swap again, switch back), in the app's
 * dialog, and moves them only when the customer agrees. Answers whether it
 * went ahead.
 */
export async function confirmSwap(
  direction: "swap" | "swapBack",
  entry: UpdateDashboard,
  screens: Screen[] | null,
  t: WebTranslator<"storeUpdate">,
  locale: Locale,
  actions: Pick<DashboardActions, "swap" | "swapBack" | "ask">,
): Promise<boolean> {
  const from = direction === "swap" ? entry.originalId : entry.copyId;
  const names = screens ? screensOn(screens, from) : null;
  const confirmed = await actions.ask({
    title: t(
      direction === "swap" ? "confirm.swapTitle" : "confirm.swapBackTitle",
    ),
    text: swapConfirmation(t, direction, names, locale),
    // The words of the button that asked, its count included.
    confirm:
      direction === "swap"
        ? swapLabel(t, entry, names)
        : t("progress.switchBack"),
    cancel: t("confirm.cancel"),
  });
  if (!confirmed) return false;
  if (direction === "swap") actions.swap(entry.key);
  else actions.swapBack(entry.key);
  return true;
}

/**
 * The words of the button that moves the screens to the copy, and of
 * its question's confirm button: "Switch 2 screens", "Use the updated
 * dashboard again" after a switch back, or "Use it on my screens" when
 * the screens cannot be listed.
 */
function swapLabel(
  t: WebTranslator<"storeUpdate">,
  entry: UpdateDashboard,
  names: readonly string[] | null,
): string {
  if (swapState(entry) === "swappedBack") return t("progress.swapAgain");
  return names
    ? t("progress.switchScreens", { count: names.length })
    : t("progress.swap");
}

export type Problem = {
  key: string;
  action: "copy" | "swap" | "swapBack" | "close" | "refresh";
  error: ApiError;
  /** Widget names of a store_update_unmergeable. */
  names: string[];
};
/** The draft "Publish all in order" stopped at (#783). */
export type PublishFailure = NonNullable<StoreTemplatePublishResult["failed"]>;

export type DashboardActions = {
  /** Publishes every draft in order, after one impact confirmation. */
  publishAll: () => void;
  copy: (
    key: string,
    options?: { replace?: boolean; discardCopyEdits?: boolean },
  ) => void;
  swap: (key: string) => void;
  swapBack: (key: string) => void;
  close: () => void;
  refresh: () => void;
  /** Asks a question in the app's dialog; true when confirmed. */
  ask: (question: Question) => Promise<boolean>;
};

/**
 * Steps 3–5 for one dashboard of the update, as one Card: what its
 * screens show now (the description), then Copy, Compare and Switch
 * screens, each with its action and whether it is done. A failure of
 * this dashboard's copy or switch is the Card's Banner, worded with what
 * to do next; the other dashboards keep their actions.
 */
export function DashboardSteps({
  workspaceId,
  entry,
  name,
  screens,
  canCopy,
  canSwap,
  pending,
  problem,
  actions,
  steps,
  once = (run) => run,
}: {
  workspaceId: string;
  entry: UpdateDashboard;
  name: string;
  screens: Screen[] | null;
  canCopy: boolean;
  canSwap: boolean;
  pending: string | null;
  problem: Problem | null;
  actions: DashboardActions;
  /** Its steps as the Stepper counts them (dashboardStepStates). */
  steps: Record<"copy" | "compare" | "switch", StepState>;
  /** One request at a time from the page (ProgressView's guard). */
  once?: (run: () => void) => () => void;
}) {
  const t = useT("storeUpdate"),
    locale = useLocale();
  const state = swapState(entry);
  const copied = entry.copyId !== null;
  const moving =
    screens && state !== "swapped" ? screensOn(screens, entry.originalId) : [];
  const list = new Intl.ListFormat(locale, { type: "conjunction" });
  /**
   * A step's button: busy while its own request runs; disabled with the
   * reason when the role or the update does not allow it, or while
   * another step's request runs.
   */
  const gate = (cannot: string | null, running: string) => {
    const busy = pending !== null && pending !== running;
    const reason = cannot ?? (busy ? t("progress.busyReason") : null);
    return {
      loading: pending === running,
      disabled: reason !== null,
      ...(reason ? { disabledReason: reason } : {}),
    };
  };
  const swap = (direction: "swap" | "swapBack") =>
    once(() => void confirmSwap(direction, entry, screens, t, locale, actions));
  return (
    <Card
      headingLevel={2}
      title={name || t("kinds.dashboard")}
      description={
        state === "swapped"
          ? t("progress.swapped")
          : state === "swappedBack"
            ? t("progress.switchedBack")
            : t("progress.liveOriginal")
      }
    >
      {problem ? (
        problem.action === "copy" ? (
          <ProblemText
            problem={problem}
            onDiscard={once(() =>
              actions.copy(entry.key, {
                replace: true,
                discardCopyEdits: true,
              }),
            )}
            onClose={once(actions.close)}
          />
        ) : (
          <ProblemText
            problem={problem}
            onRecreate={once(() => actions.copy(entry.key, { replace: true }))}
            onClose={once(actions.close)}
          />
        )
      ) : null}
      <ol className="m-0 flex list-none flex-col p-0">
        <Step title={t("stepper.copy")} done={steps.copy === "done"}>
          {copied ? (
            <StepText>{t("progress.copyCreated")}</StepText>
          ) : (
            <>
              <StepText>{t("progress.copyHint", { name })}</StepText>
              {canCopy && !entry.ready ? (
                // Said where it is seen, as well as on the button.
                <StepText tone="ink">{t("progress.copyWaiting")}</StepText>
              ) : null}
              <Actions>
                <Button
                  variant="primary"
                  {...gate(
                    !canCopy
                      ? t("progress.copyCannot")
                      : !entry.ready
                        ? t("progress.copyWaiting")
                        : null,
                    `copy:${entry.key}`,
                  )}
                  onClick={once(() => actions.copy(entry.key))}
                >
                  {pending === `copy:${entry.key}`
                    ? t("progress.creating")
                    : t("progress.createCopy")}
                </Button>
              </Actions>
            </>
          )}
        </Step>
        <Step title={t("stepper.compare")} done={steps.compare === "done"}>
          {copied ? (
            <>
              <StepText>{t("progress.compareHint")}</StepText>
              <Actions>
                {state === "swappedBack" ? (
                  // Archived since the switch back: read-only, not the Studio.
                  <Button variant="secondary" asChild>
                    <Link href={dashboardHref(workspaceId, entry.copyId!)}>
                      {t("progress.viewArchivedCopy")}
                    </Link>
                  </Button>
                ) : (
                  <Button variant="secondary" asChild>
                    <Link href={studioHref(workspaceId, entry.copyId!)}>
                      {t("progress.openCopy")}
                    </Link>
                  </Button>
                )}
                <Button variant="secondary" asChild>
                  <Link href={dashboardHref(workspaceId, entry.originalId)}>
                    {t("progress.openOriginal")}
                  </Link>
                </Button>
              </Actions>
            </>
          ) : (
            <StepText>{t("progress.afterCopy")}</StepText>
          )}
        </Step>
        <Step title={t("stepper.switch")} done={steps.switch === "done"}>
          {state === "swapped" ? (
            <>
              <StepText>{t("progress.switchBackHint")}</StepText>
              <Actions>
                <Button
                  variant="secondary"
                  {...gate(
                    canSwap ? null : t("progress.swapCannot"),
                    `swapBack:${entry.key}`,
                  )}
                  onClick={swap("swapBack")}
                >
                  {pending === `swapBack:${entry.key}`
                    ? t("progress.switchingBack")
                    : t("progress.switchBack")}
                </Button>
              </Actions>
            </>
          ) : copied ? (
            <>
              {screens ? (
                <StepText tone="ink">
                  {t("progress.screens", {
                    count: moving.length,
                    screens: list.format(moving),
                  })}
                </StepText>
              ) : null}
              <StepText>{t("progress.swapHint")}</StepText>
              <Actions>
                <Button
                  variant="primary"
                  {...gate(
                    canSwap ? null : t("progress.swapCannot"),
                    `swap:${entry.key}`,
                  )}
                  onClick={swap("swap")}
                >
                  {pending === `swap:${entry.key}`
                    ? t("progress.swapping")
                    : swapLabel(t, entry, screens ? moving : null)}
                </Button>
              </Actions>
            </>
          ) : (
            <StepText>{t("progress.afterCopy")}</StepText>
          )}
        </Step>
      </ol>
    </Card>
  );
}

/** One of a dashboard's steps: its name, Done once done, then its body. */
function Step({
  title,
  done,
  children,
}: {
  title: string;
  done: boolean;
  children: ReactNode;
}) {
  const t = useT("storeUpdate");
  return (
    <li className="flex min-w-0 flex-col gap-2 border-t border-line-soft py-4 first:border-t-0 first:pt-0 last:pb-0">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <h3 className="m-0 text-sm leading-5 font-semibold text-ink">
          {title}
        </h3>
        {done ? (
          <StatusChip tone="ok">{t("progress.stepDone")}</StatusChip>
        ) : null}
      </div>
      {children}
    </li>
  );
}

/** A line of a step: muted, or in ink for what the next click changes. */
function StepText({
  children,
  tone = "muted",
}: {
  children: ReactNode;
  tone?: "muted" | "ink";
}) {
  return (
    <p
      className={
        tone === "ink"
          ? "m-0 text-sm leading-5 break-words text-ink"
          : "m-0 text-[13px] leading-5 break-words text-ink-muted"
      }
    >
      {children}
    </p>
  );
}

/**
 * A failed copy or switch (or close), as an error Banner worded with
 * what to do next and the action that does it.
 */
export function ProblemText({
  problem,
  onDiscard,
  onRecreate,
  onClose,
}: {
  problem: Problem;
  onDiscard?: () => void;
  onRecreate?: () => void;
  onClose?: () => void;
}) {
  const t = useT("storeUpdate"),
    locale = useLocale();
  const { error } = problem;
  const list = new Intl.ListFormat(locale, { type: "conjunction" });
  const describe = useDescribe();
  const action = (label: string, run: () => void) => (
    <Button variant="secondary" size="small" onClick={run}>
      {label}
    </Button>
  );
  const close = onClose ? action(t("progress.close"), onClose) : null;
  if (error.code === "device_scope_not_applicable" && error.details.devices)
    return (
      <Banner
        tone="error"
        role="alert"
        title={t("progress.scopeProblems", {
          count: error.details.devices.length,
          screens: list.format(error.details.devices.map((d) => d.name)),
        })}
      />
    );
  if (error.code === "store_update_unmergeable")
    return (
      <Banner
        tone="error"
        role="alert"
        title={t("progress.unmergeable", { names: list.format(problem.names) })}
        action={close}
      />
    );
  if (error.code === "store_update_review_changed") {
    const items = (error.details.records ?? [])
      .flatMap((record) => record.items)
      .filter(
        (item) =>
          needsDecision(item) &&
          (!error.details.refs?.length ||
            error.details.refs.includes(item.ref)),
      );
    return (
      <Banner
        tone="error"
        role="alert"
        title={t("progress.reviewChanged")}
        action={close}
      >
        <ul className="m-0 mt-1 list-disc pl-5">
          {items.map((item) => (
            <li key={item.ref}>
              {describe(itemSubject(item.ref, itemValue(item)))}
            </li>
          ))}
        </ul>
      </Banner>
    );
  }
  return (
    <Banner
      tone="error"
      role="alert"
      title={apiErrorMessage(error, locale)}
      action={
        error.code === "store_update_copy_edited" && onDiscard
          ? action(t("progress.discardEdits"), onDiscard)
          : (error.code === "store_update_original_changed" ||
                error.code === "store_update_copy_missing") &&
              onRecreate
            ? action(t("progress.recreate"), onRecreate)
            : null
      }
    />
  );
}
