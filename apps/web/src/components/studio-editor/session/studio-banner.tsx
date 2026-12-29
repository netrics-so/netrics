"use client";

import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";

import { Banner } from "@netrics/ui/components/banner";
import type { IssueListItem } from "@netrics/ui/components/issue-list";
import { Button } from "@netrics/ui/components/button";
import { IconButton } from "@netrics/ui/components/icon-button";
import { TextLink } from "@netrics/ui/components/text-link";

import { useT } from "@/lib/i18n/client";
import type { StudioProblem } from "@/lib/studio-document";

import { useStudio, type StudioStoreUpdate } from "../context/studio-context";
import {
  liveUnfinished,
  unfinishedIssues,
  type UnfinishedText,
} from "./unfinished-texts";
import { useFocusAfterRetry } from "../shared/use-option-list";
import { useSaveReason } from "./use-bar-state";
import { useUnfinishedItems } from "./use-held";
import { STUDIO_BANNER } from "./use-save-focus";

/**
 * The problems list the banner shows (the inspector's `StudioProblems`,
 * handed in by the Studio): the draft's problems, then `extra` (the
 * unfinished texts `held` lists, as they count now), under `title`.
 */
export type ProblemsSlot = (input: {
  problems: readonly StudioProblem[];
  extra?: readonly IssueListItem[];
  held?: readonly UnfinishedText[];
  title: string;
}) => ReactNode;

/** What competes for the Studio's one banner (spec "The banner slot"). */
export type BannerKind =
  "conflict" | "refused" | "unreachable" | "lists" | "store-update";

/**
 * The slot shows the first of these that applies (call 9); a lower one
 * shows when the higher clears. Nothing is stacked, nothing is lost: each
 * lower item has a second home (the inspector's problems, the state chip,
 * the fields' own load errors, the bar's More menu).
 */
export const BANNER_PRIORITY: readonly BannerKind[] = [
  "conflict",
  "refused",
  "unreachable",
  "lists",
  "store-update",
];

/** The banner the slot shows, or null. */
export function pickBanner(active: ReadonlySet<BannerKind>): BannerKind | null {
  return BANNER_PRIORITY.find((kind) => active.has(kind)) ?? null;
}

/** A store-template update's words (11E), the banner's and the menu's. */
export function useStoreUpdateWords(update: StudioStoreUpdate) {
  const t = useT("storeUpdate");
  const { kind } = update;
  return {
    text: t(
      kind === "available"
        ? "studioAvailable"
        : kind === "copy"
          ? "studioCopy"
          : kind === "archived"
            ? "studioArchived"
            : "studioArchivedCopy",
    ),
    link: t(kind === "available" ? "review" : "openUpdate"),
  };
}

/** Priority 5: a store-template update concerns this dashboard (11E). */
export function StoreUpdateBanner({ update }: { update: StudioStoreUpdate }) {
  const words = useStoreUpdateWords(update);
  return (
    <Banner
      tone="info"
      role="status"
      title={words.text}
      action={
        <TextLink size="small" asChild>
          <Link href={update.href}>{words.link}</Link>
        </TextLink>
      }
    />
  );
}

/**
 * The Studio's one banner (spec "One banner slot"), for `StageFrame`'s
 * `banner` (null when none applies, so the frame keeps no room for it): the version conflict, a refused save with what to fix first,
 * a save that could not reach netrics, lists that could not be loaded,
 * a store-template update; by `BANNER_PRIORITY`. The first three answer
 * Save: they take the focus as they appear (their title, as a form's
 * failure does) and are alerts.
 */
export function useStudioBanner(problemsList: ProblemsSlot): ReactNode {
  const t = useT("studio.banner");
  const editor = useT("studio.editor");
  const session = useT("studio.session");
  const bar = useT("studio.bar");
  const common = useT("common");
  const { catalogs } = useStudio();
  const model = useStudio();
  const { session: save, problems, state, catalog, tableCatalog } = model;
  const items = useUnfinishedItems();
  const held = liveUnfinished(items, state.draft.slides);
  const extra = unfinishedIssues(held, session);
  const refusedProblems =
    save.refused?.kind === "problems" &&
    (problems.length > 0 || extra.length > 0);
  const active = new Set<BannerKind>();
  if (save.conflict) active.add("conflict");
  if (refusedProblems || save.refused?.kind === "server") active.add("refused");
  if (save.unreachable) active.add("unreachable");
  const modelsFailed = catalog.status === "failed";
  const tablesFailed = tableCatalog.status === "failed";
  if (modelsFailed || tablesFailed) active.add("lists");
  if (catalogs.storeUpdate) active.add("store-update");
  const kind = pickBanner(active);
  // The lists banner's Try again goes with its banner once the reads
  // start again: the focus to the Studio's heading, not the page.
  const pressedRetry = useFocusAfterRetry(
    modelsFailed || tablesFailed,
    () => model.heading?.current ?? null,
  );

  // The unreachable banner's Try again saves: Save's reasons stop it
  // (offline, a check or a save running), said instead of doing nothing.
  const retryReason = useSaveReason();

  // Priorities 1 to 3 answer Save: the focus goes to them.
  const banner = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (save.attempt > 0) banner.current?.focus();
  }, [save.attempt]);

  if (kind === null) return null;
  if (kind === "store-update" && catalogs.storeUpdate)
    return <StoreUpdateBanner update={catalogs.storeUpdate} />;
  if (kind === "lists")
    return (
      <Banner
        tone="warning"
        role="status"
        title={t("listsTitle")}
        action={
          <Button
            size="small"
            variant="secondary"
            onClick={(event) => {
              pressedRetry(event.currentTarget);
              if (modelsFailed) catalog.retry();
              if (tablesFailed) tableCatalog.retry();
            }}
          >
            {t("tryAgain")}
          </Button>
        }
      >
        {t("listsText")}
      </Banner>
    );
  const busy = save.saving || save.waiting;
  // Why the banner's buttons wait (call 8): a running save or check.
  const reason = save.saving ? common("saving") : bar("waiting");
  const shared = {
    ref: banner,
    tone: "error" as const,
    role: "alert",
    tabIndex: -1,
    [STUDIO_BANNER]: "",
    className: "outline-none focus-visible:focus-ring",
  };
  // What went wrong with one of the conflict banner's own buttons: said
  // inside it, which keeps the slot.
  const ownAction =
    save.failedAction === "copy" || save.failedAction === "reload"
      ? save.failedAction
      : null;
  const ownFailure =
    kind !== "conflict" || !ownAction ? null : save.unreachable ? (
      <p className="m-0 mt-1 font-semibold">
        {t(ownAction === "copy" ? "copyUnreachable" : "reloadUnreachable")}
      </p>
    ) : save.refused?.kind === "server" ? (
      <p className="m-0 mt-1 font-semibold">
        {t(ownAction === "copy" ? "copyRefused" : "reloadRefused", {
          message: save.refused.message,
        })}
      </p>
    ) : save.refused?.kind === "problems" && extra.length > 0 ? (
      <div className="mt-2 flex flex-col gap-2 text-ink">
        {problemsList({
          problems: [],
          extra,
          held,
          title: t("copyFixFirst"),
        })}
      </div>
    ) : null;
  if (kind === "conflict")
    return (
      <Banner
        {...shared}
        title={editor("conflict")}
        action={
          <>
            <Button
              size="small"
              variant="secondary"
              onClick={() => void save.loadTheirs()}
              disabled={busy}
              disabledReason={reason}
            >
              {editor("loadTheirs")}
            </Button>
            <Button
              size="small"
              onClick={() => void save.saveAsCopy()}
              disabled={busy}
              disabledReason={reason}
            >
              {editor("saveCopy")}
            </Button>
          </>
        }
      >
        {t("conflictText")}
        {ownFailure}
      </Banner>
    );
  if (kind === "unreachable")
    return (
      <Banner
        {...shared}
        title={t("unreachableTitle")}
        action={
          <Button
            size="small"
            variant="secondary"
            onClick={() => void save.save()}
            disabled={retryReason !== null}
            disabledReason={retryReason ?? undefined}
          >
            {t("tryAgain")}
          </Button>
        }
      >
        {t("unreachableText")}
      </Banner>
    );
  // Refused: the server's word, or what to fix first. The server's word
  // can be dismissed: it says nothing more until the next save, and a
  // lower banner (lists not loaded, a template update) shows again. The
  // focus, on Dismiss as it goes, goes to the Studio's heading.
  const server = save.refused?.kind === "server";
  return (
    <Banner
      {...shared}
      title={t("refusedTitle")}
      action={
        server ? (
          <IconButton
            icon="close"
            label={t("dismiss")}
            onClick={() => {
              save.dismissRefusal();
              model.heading?.current?.focus();
            }}
          />
        ) : undefined
      }
    >
      {save.refused?.kind === "server" ? (
        save.refused.message
      ) : (
        <div className="mt-2 flex flex-col gap-2 text-ink">
          {problemsList({
            held,
            problems,
            extra,
            title: t("refusedText"),
          })}
        </div>
      )}
    </Banner>
  );
}
