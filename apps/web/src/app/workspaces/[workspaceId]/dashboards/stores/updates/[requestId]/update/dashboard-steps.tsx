import Link from "next/link";

import type { StoreTemplatePublishResult } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import type { Question } from "@/components/confirm-dialog";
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
    confirm: t(direction === "swap" ? "progress.swap" : "progress.switchBack"),
    cancel: t("confirm.cancel"),
  });
  if (!confirmed) return false;
  if (direction === "swap") actions.swap(entry.key);
  else actions.swapBack(entry.key);
  return true;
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

/** Steps 3–5 for one dashboard of the update. */
export function DashboardSteps({
  workspaceId,
  entry,
  name,
  screens,
  unpublished,
  canCopy,
  canSwap,
  pending,
  problem,
  actions,
}: {
  workspaceId: string;
  entry: UpdateDashboard;
  name: string;
  screens: Screen[] | null;
  unpublished: boolean;
  canCopy: boolean;
  canSwap: boolean;
  pending: string | null;
  problem: Problem | null;
  actions: DashboardActions;
}) {
  const t = useT("storeUpdate"),
    locale = useLocale();
  const state = swapState(entry);
  const busy = pending !== null;
  const moving =
    screens && state !== "swapped" ? screensOn(screens, entry.originalId) : [];
  const list = new Intl.ListFormat(locale, { type: "conjunction" });
  const base = `/workspaces/${workspaceId}/dashboards`;
  return (
    <>
      <section className="card store-update-stage">
        <h2>{t("steps.copy")}</h2>
        {entry.copyId === null ? (
          <>
            <p className="muted">{t("progress.copyHint", { name })}</p>
            {unpublished ? (
              <p className="muted">{t("progress.copyWaiting")}</p>
            ) : null}
            {canCopy ? (
              <button
                type="button"
                className="primary"
                disabled={!entry.ready || busy}
                onClick={() => actions.copy(entry.key)}
              >
                {pending === `copy:${entry.key}`
                  ? t("progress.creating")
                  : t("progress.createCopy")}
              </button>
            ) : (
              <p className="muted">{t("progress.copyCannot")}</p>
            )}
          </>
        ) : (
          <p className="store-update-state store-update-state--done">
            {t("progress.copyCreated")}
          </p>
        )}
        {problem?.action === "copy" ? (
          <ProblemText
            problem={problem}
            onDiscard={() =>
              actions.copy(entry.key, { replace: true, discardCopyEdits: true })
            }
            onClose={actions.close}
          />
        ) : null}
      </section>
      <section className="card store-update-stage">
        <h2>{t("steps.compare")}</h2>
        {entry.copyId ? (
          <>
            <p className="muted">{t("progress.compareHint")}</p>
            <p className="store-update-links">
              {state === "swappedBack" ? (
                // Archived since the switch back: read-only, not the Studio.
                <Link href={`${base}/${entry.copyId}`}>
                  {t("progress.viewArchivedCopy")}
                </Link>
              ) : (
                <Link href={`${base}/${entry.copyId}/studio`}>
                  {t("progress.openCopy")}
                </Link>
              )}
              <Link href={`${base}/${entry.originalId}`}>
                {t("progress.openOriginal")}
              </Link>
            </p>
          </>
        ) : (
          <p className="muted">{t("progress.afterCopy")}</p>
        )}
      </section>
      <section className="card store-update-stage">
        <h2>{t("steps.swap")}</h2>
        {state === "swapped" ? (
          <>
            <p className="store-update-state store-update-state--done">
              {t("progress.swapped")}
            </p>
            <p className="muted">{t("progress.switchBackHint")}</p>
            {canSwap ? (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void confirmSwap(
                    "swapBack",
                    entry,
                    screens,
                    t,
                    locale,
                    actions,
                  )
                }
              >
                {pending === `swapBack:${entry.key}`
                  ? t("progress.switchingBack")
                  : t("progress.switchBack")}
              </button>
            ) : (
              <p className="muted">{t("progress.swapCannot")}</p>
            )}
          </>
        ) : entry.copyId ? (
          <>
            {state === "swappedBack" ? (
              <p className="muted">{t("progress.switchedBack")}</p>
            ) : null}
            {screens ? (
              <p>
                {t("progress.screens", {
                  count: moving.length,
                  screens: list.format(moving),
                })}
              </p>
            ) : null}
            <p className="muted">{t("progress.swapHint")}</p>
            {canSwap ? (
              <button
                type="button"
                className="primary"
                disabled={busy}
                onClick={() =>
                  void confirmSwap("swap", entry, screens, t, locale, actions)
                }
              >
                {pending === `swap:${entry.key}`
                  ? t("progress.swapping")
                  : state === "swappedBack"
                    ? t("progress.swapAgain")
                    : t("progress.swap")}
              </button>
            ) : (
              <p className="muted">{t("progress.swapCannot")}</p>
            )}
          </>
        ) : (
          <p className="muted">{t("progress.afterCopy")}</p>
        )}
        {problem && problem.action !== "copy" ? (
          <ProblemText
            problem={problem}
            onRecreate={() => actions.copy(entry.key, { replace: true })}
            onClose={actions.close}
          />
        ) : null}
      </section>
    </>
  );
}

/** A failed copy or swap, worded with what to do next. */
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
  if (error.code === "device_scope_not_applicable" && error.details.devices)
    return (
      <p className="error" role="alert">
        {t("progress.scopeProblems", {
          count: error.details.devices.length,
          screens: list.format(error.details.devices.map((d) => d.name)),
        })}
      </p>
    );
  if (error.code === "store_update_unmergeable")
    return (
      <div className="error" role="alert">
        <p>
          {t("progress.unmergeable", { names: list.format(problem.names) })}
        </p>
        {onClose ? (
          <button type="button" onClick={onClose}>
            {t("progress.close")}
          </button>
        ) : null}
      </div>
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
      <div className="error" role="alert">
        <p>{t("progress.reviewChanged")}</p>
        <ul>
          {items.map((item) => (
            <li key={item.ref}>
              {describe(itemSubject(item.ref, itemValue(item)))}
            </li>
          ))}
        </ul>
        {onClose ? (
          <button type="button" onClick={onClose}>
            {t("progress.close")}
          </button>
        ) : null}
      </div>
    );
  }
  return (
    <div className="error" role="alert">
      <p>{apiErrorMessage(error, locale)}</p>
      {error.code === "store_update_copy_edited" && onDiscard ? (
        <button type="button" onClick={onDiscard}>
          {t("progress.discardEdits")}
        </button>
      ) : null}
      {(error.code === "store_update_original_changed" ||
        error.code === "store_update_copy_missing") &&
      onRecreate ? (
        <button type="button" onClick={onRecreate}>
          {t("progress.recreate")}
        </button>
      ) : null}
    </div>
  );
}
