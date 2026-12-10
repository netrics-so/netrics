"use client";

import type { WorkspaceRole } from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import { PageState } from "@netrics/ui/components/page-state";
import Link from "next/link";
import { useEffect, useId } from "react";

import { useT } from "@/lib/i18n/client";

/*
 * The whole-page states of the Data routes (spec "Whole-page states"),
 * each the page's one <h1>: error.tsx renders DataRouteError,
 * not-found.tsx DataRouteNotFound, and a page whose role may not open it
 * DataRouteNoAccess.
 */

/**
 * Set by "Try again" until an error state shows again: a retry that fails
 * re-renders the segment and swaps a new state in, so the button that
 * had the focus is gone. The new state's title takes it (PageState's
 * README: focusable by script, no ring), not the page's body. After a
 * retry that worked the flag waits for the next error state, which
 * replaces a page just as well.
 */
let retrying = false;

/** What failed, "Try again" (Next's `reset`) and the error's digest. */
export function DataRouteError({
  reset,
  digest,
}: {
  reset: () => void;
  digest?: string;
}) {
  const t = useT("workspace.routeStates");
  const id = useId();
  useEffect(() => {
    if (!retrying) return;
    retrying = false;
    document
      .getElementById(id)
      ?.querySelector<HTMLElement>('[data-slot="page-state-title"]')
      ?.focus();
  }, [id]);
  return (
    <PageState
      id={id}
      kind="error"
      title={t("errorTitle")}
      description={t("errorDescription")}
      action={
        <Button
          icon="refresh"
          onClick={() => {
            retrying = true;
            reset();
          }}
        >
          {t("retry")}
        </Button>
      }
      detailLabel={digest ? t("errorDetailLabel") : undefined}
      detail={digest}
    />
  );
}

/** Nothing at this URL (a deleted item, an id typed by hand). */
export function DataRouteNotFound({ backHref }: { backHref: string }) {
  const t = useT("workspace.routeStates");
  return (
    <PageState
      kind="not-found"
      title={t("notFoundTitle")}
      description={t("notFoundDescription")}
      action={
        <Button icon="chevron-left" asChild>
          <Link href={backHref}>{t("back")}</Link>
        </Button>
      }
    />
  );
}

/** The member's role may not open this page; who can change that. */
export function DataRouteNoAccess({
  backHref,
  role,
}: {
  backHref: string;
  role: WorkspaceRole | string;
}) {
  const t = useT("workspace.routeStates");
  const roles = useT("common.roles");
  const known = ["owner", "admin", "editor", "viewer"].includes(role);
  return (
    <PageState
      kind="no-access"
      title={t("noAccessTitle")}
      description={t("noAccessDescription", {
        role: known ? roles(role as WorkspaceRole) : role,
      })}
      action={
        <Button icon="chevron-left" asChild>
          <Link href={backHref}>{t("back")}</Link>
        </Button>
      }
    />
  );
}
