"use client";
import type { ReactNode } from "react";
import { Button } from "@netrics/ui/components/button";
import { PageAction } from "@netrics/ui/components/page-header";
import { StatusChip } from "@netrics/ui/components/status-chip";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import type { EditorBusy } from "./use-draft-record";

/**
 * A draft's release state as EditorFrame shows it: a chip after the name
 * (unpublished changes, published with its version, or draft) and, while
 * the draft differs from the release, the live version under the name.
 */
export function releaseStatus({
  t,
  changed,
  publishedVersion,
}: {
  t: WebTranslator<"data">;
  /** The draft differs from the live release (useDraftRecord). */
  changed: boolean;
  publishedVersion: number | null | undefined;
}): { status: ReactNode; description: string | undefined } {
  const status = changed ? (
    <StatusChip tone="warning">{t("changed")}</StatusChip>
  ) : publishedVersion ? (
    <StatusChip tone="ok">
      {t("published", { version: publishedVersion })}
    </StatusChip>
  ) : (
    <StatusChip tone="neutral">{t("draft")}</StatusChip>
  );
  return {
    status,
    // The release the dashboards read, while the draft differs from it.
    description:
      changed && publishedVersion
        ? t("published", { version: publishedVersion })
        : undefined,
  };
}

/**
 * A draft editor's header, as EditorFrame's props: the name as the title,
 * its release state, Publish as the one primary action, Save beside it,
 * and History with the host's actions (Move to project, Delete) in the
 * overflow menu. While the input versions load (or failed to), nothing
 * can run, and each action says so; a running action shows on its own
 * button. Otherwise a disabled Save or Publish gives the editor's reason.
 * An error of the last action (in the banner) never blocks Publish:
 * Publish retries it (#1213).
 */
export function draftHeader({
  t,
  title,
  changed,
  publishedVersion,
  busy,
  waiting,
  saveBlocked,
  publishBlocked,
  republish = false,
  onSave,
  onPublish,
  history,
  menuActions,
  moreLabel,
}: {
  t: WebTranslator<"data">;
  title: string;
  changed: boolean;
  publishedVersion: number | null | undefined;
  busy: EditorBusy | null;
  /** The input versions are loading or failed to load. */
  waiting: boolean;
  /** Why Save cannot run now, in words. */
  saveBlocked: string | undefined;
  /** Why Publish cannot run now, in words. */
  publishBlocked: string | undefined;
  /** Publish says "Publish updated inputs". */
  republish?: boolean;
  onSave: () => void;
  onPublish: () => void;
  history: {
    label: string;
    /** History is there once the draft was saved. */
    available: boolean;
    /** Why it is not there yet. */
    needsSave: string;
    onOpen: () => void;
  };
  /** The host's PageActions after History. */
  menuActions?: ReactNode;
  moreLabel: string;
}) {
  const locked = !!busy || waiting;
  const reason = (because: string | undefined) =>
    busy ? undefined : waiting ? t("inputsWaiting") : because;
  return {
    title,
    ...releaseStatus({ t, changed, publishedVersion }),
    primaryAction: (
      <Button
        icon="check"
        loading={busy === "publish"}
        disabled={locked || !!publishBlocked}
        disabledReason={reason(publishBlocked)}
        onClick={onPublish}
      >
        {t(
          busy === "publish"
            ? "publishing"
            : republish
              ? "republish"
              : "publish",
        )}
      </Button>
    ),
    actions: (
      <PageAction
        disabled={locked || !!saveBlocked}
        disabledReason={reason(saveBlocked)}
        onClick={onSave}
      >
        {t(busy === "save" ? "saving" : "save")}
      </PageAction>
    ),
    menuActions: (
      <>
        <PageAction
          disabled={!history.available}
          disabledReason={history.available ? undefined : history.needsSave}
          onClick={history.onOpen}
        >
          {history.label}
        </PageAction>
        {menuActions}
      </>
    ),
    moreLabel,
  };
}
