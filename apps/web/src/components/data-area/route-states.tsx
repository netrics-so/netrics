"use client";

import { WORKSPACE_ROLES, type WorkspaceRole } from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import { PageState } from "@netrics/ui/components/page-state";
import Link from "next/link";
import { useId, useLayoutEffect } from "react";

import { useT } from "@/lib/i18n/client";

/*
 * The whole-page states of the Data routes (spec "Whole-page states"):
 * error.tsx renders DataRouteError, not-found.tsx DataRouteNotFound, and
 * a page whose role may not open it DataRouteNoAccess. Each is the page's
 * one <h1> when it replaces the whole page; a route under a PageHeader's
 * <h1> (a tab of a detail page) passes `headingLevel={2}`.
 */

type HeadingLevel = 1 | 2 | 3 | 4;

/**
 * Set by "Try again" until the next error state mounts: a retry that
 * fails swaps a new state in, so the button that had the focus is gone,
 * and the new state's title takes it (PageState's README: focusable by
 * script, no ring), not the page's body. Cleared when the state that set
 * it unmounts and no new one took it (the retry worked), so a later error
 * never takes the focus on first show.
 */
let retrying = false;

/**
 * What failed, "Try again" and the error's digest. Pass Next's `retry`
 * from error.tsx: it fetches the route's server components again, where
 * `reset` would only re-render the failed result.
 */
export function DataRouteError({
  retry,
  digest,
  headingLevel = 1,
}: {
  retry: () => void;
  digest?: string;
  headingLevel?: HeadingLevel;
}) {
  const t = useT("workspace.routeStates");
  const id = useId();
  // In the commit that mounts it: before the cleanup's timer of the state
  // it replaces.
  useLayoutEffect(() => {
    if (retrying) {
      retrying = false;
      document
        .getElementById(id)
        ?.querySelector<HTMLElement>('[data-slot="page-state-title"]')
        ?.focus();
    }
    return () => {
      setTimeout(() => {
        retrying = false;
      }, 0);
    };
  }, [id]);
  return (
    <PageState
      id={id}
      kind="error"
      title={t("errorTitle")}
      description={t("errorDescription")}
      headingLevel={headingLevel}
      action={
        <Button
          icon="refresh"
          onClick={() => {
            retrying = true;
            retry();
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
export function DataRouteNotFound({
  backHref,
  headingLevel = 1,
}: {
  backHref: string;
  headingLevel?: HeadingLevel;
}) {
  const t = useT("workspace.routeStates");
  return (
    <PageState
      kind="not-found"
      title={t("notFoundTitle")}
      description={t("notFoundDescription")}
      headingLevel={headingLevel}
      action={
        <Button icon="chevron-left" asChild>
          <Link href={backHref}>{t("back")}</Link>
        </Button>
      }
    />
  );
}

const isRole = (role: string): role is WorkspaceRole =>
  (WORKSPACE_ROLES as readonly string[]).includes(role);

/** The member's role may not open this page; who can change that. */
export function DataRouteNoAccess({
  backHref,
  role,
  headingLevel = 1,
}: {
  backHref: string;
  role: WorkspaceRole | string;
  headingLevel?: HeadingLevel;
}) {
  const t = useT("workspace.routeStates");
  const roles = useT("common.roles");
  return (
    <PageState
      kind="no-access"
      title={t("noAccessTitle")}
      description={t("noAccessDescription", {
        role: isRole(role) ? roles(role) : role,
      })}
      headingLevel={headingLevel}
      action={
        <Button icon="chevron-left" asChild>
          <Link href={backHref}>{t("back")}</Link>
        </Button>
      }
    />
  );
}
