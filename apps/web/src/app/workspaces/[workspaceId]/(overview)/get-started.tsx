"use client";

import { Button } from "@netrics/ui/components/button";
import { Card, CardLink } from "@netrics/ui/components/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@netrics/ui/components/dropdown-menu";
import { Icon, type IconName } from "@netrics/ui/components/icon";
import { IconButton } from "@netrics/ui/components/icon-button";
import { StatusChip } from "@netrics/ui/components/status-chip";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useRouteRefresh } from "@/components/page/use-route-refresh";
import { addDemoContent, ApiError } from "@/lib/api";
import { dashboardHref } from "@/lib/build-links";
import { useT } from "@/lib/i18n/client";
import { useNotify } from "@/lib/notify/notify-provider";
import type { StartStep } from "@/lib/overview";
import {
  GET_STARTED_COOKIE,
  getStartedHiddenCookie,
  parseGetStartedHidden,
} from "@/lib/preferences";

const ICONS: Record<StartStep["id"], IconName> = {
  source: "plug",
  dashboard: "dashboard",
  screen: "screen",
};

/**
 * Why the demo could not be added, by the server's answer: whether
 * trying again can help (a temporary failure, or no answer at all) or
 * what to do instead (a refusal).
 */
type DemoFailure =
  "temporary" | "unreachable" | "forbidden" | "gone" | "signedOut" | "refused";

function demoFailure(error: unknown): DemoFailure {
  // No answer: the request did not reach the server (fetch's TypeError).
  if (error instanceof TypeError) return "unreachable";
  if (!(error instanceof ApiError)) return "temporary";
  if (error.status === 401) return "signedOut";
  if (error.status === 403) return "forbidden";
  if (error.status === 404) return "gone";
  if (error.status === 408 || error.status === 429 || error.status >= 500)
    return "temporary";
  return "refused";
}

/** This browser's cookie value for the hidden cards, as the server read it. */
function hiddenNow(): ReadonlySet<string> {
  const prefix = `${GET_STARTED_COOKIE}=`;
  const part = document.cookie
    .split("; ")
    .find((cookie) => cookie.startsWith(prefix));
  return parseGetStartedHidden(part?.slice(prefix.length));
}

/**
 * "Get started" (spec "The first run, as one path"): three link cards in
 * reading order (Connect a source, Create a dashboard, Pair a screen),
 * each opening the real thing (Add source's first step, the New dashboard
 * flyout, the pair flyout), and the Overview is where the person comes
 * back to. A step the project has done says "Done"; the first one left
 * that the role may take says "Next step", so one card leads; a step the
 * role may not take is a dimmed card with the reason inside; step 1 with
 * demo data alone says "Demo data added" (getStartedSteps).
 *
 * Its quiet action, "Explore with demo data" (`exploreDemo`, while
 * canExploreDemo), adds the demo source and the sample dashboard with a
 * progress notice and opens the dashboard; a failure is an error notice
 * that says whether trying again can help (demoFailure).
 * Its menu (`hideable`, once the project has a dashboard) hides the card
 * for this workspace in this browser: a preference cookie the server
 * reads, so a hidden card never flashes.
 */
export function GetStarted({
  workspaceId,
  steps,
  projectName,
  exploreDemo,
  hideable,
  focusAfterHide,
}: {
  workspaceId: string;
  steps: StartStep[];
  /** The active project while it has no dashboard; else null. */
  projectName: string | null;
  /** Offer "Explore with demo data". */
  exploreDemo: boolean;
  /** Offer "Hide" in the card's menu. */
  hideable: boolean;
  /**
   * The id of the element that takes the focus when the card is hidden:
   * the first link card, which moves up into the card's place.
   */
  focusAfterHide: string;
}) {
  const t = useT("workspace.home.getStarted");
  const router = useRouter();
  const refreshRoute = useRouteRefresh();
  const notify = useNotify();
  const [exploring, setExploring] = useState(false);
  const [hidden, setHidden] = useState(false);
  const busy = useRef(false);

  // Hidden: the card, its menu and the item that had the focus are gone;
  // the focus goes to the link card now in its place, not to the body.
  useEffect(() => {
    if (hidden) document.getElementById(focusAfterHide)?.focus();
  }, [hidden, focusAfterHide]);

  async function explore() {
    if (busy.current) return;
    busy.current = true;
    setExploring(true);
    const notice = notify({ kind: "progress", title: t("exploring") });
    // A dashboard, or why there is none: a null dashboard is the server
    // saying it could not add the demo this time.
    const outcome = await addDemoContent(workspaceId).then(
      ({ demoDashboardId }) =>
        demoDashboardId ?? { failure: "temporary" as const },
      (error: unknown) => ({ failure: demoFailure(error) }),
    );
    if (typeof outcome !== "string") {
      notice.update({
        kind: "error",
        title: t(`demoFailed.${outcome.failure}`),
      });
      busy.current = false;
      setExploring(false);
      return;
    }
    notice.update({ kind: "success", title: t("demo") });
    // Busy until the page leaves.
    router.push(dashboardHref(workspaceId, outcome));
  }

  function hide() {
    const ids = new Set(hiddenNow());
    // The newest last: the cookie keeps the newest.
    ids.delete(workspaceId);
    ids.add(workspaceId);
    document.cookie = getStartedHiddenCookie(ids);
    setHidden(true);
    // Said politely: where it went, for a reader who did not see it go.
    notify({ kind: "info", title: t("hidden") });
    refreshRoute();
  }

  if (hidden) return null;

  const actions =
    exploreDemo || hideable ? (
      <>
        {exploreDemo ? (
          <Button
            variant="ghost"
            size="small"
            disabled={exploring}
            onClick={() => void explore()}
            data-testid="get-started-explore"
          >
            {t("explore")}
          </Button>
        ) : null}
        {hideable ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <IconButton
                  icon="more"
                  variant="ghost"
                  label={t("menuLabel")}
                  data-testid="get-started-menu"
                />
              }
            />
            <DropdownMenuContent>
              <DropdownMenuItem icon="hide" onClick={hide}>
                {t("hide")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </>
    ) : null;

  return (
    <Card
      title={t("title")}
      headingLevel={2}
      description={
        projectName === null
          ? t("description")
          : t("descriptionInProject", { project: projectName })
      }
      actions={actions}
      data-testid="get-started"
    >
      <ol className="m-0 grid list-none gap-3 p-0 compact:grid-cols-3">
        {steps.map((step) => (
          <li key={step.id} className="flex min-w-0 flex-col">
            <CardLink
              icon={<Icon name={ICONS[step.id]} />}
              title={t(`steps.${step.id}.title`)}
              description={t(`steps.${step.id}.description`)}
              badges={
                step.done || step.next || step.chip ? (
                  <>
                    {step.done ? (
                      <StatusChip tone="ok">{t("done")}</StatusChip>
                    ) : step.next ? (
                      <StatusChip tone="neutral">{t("next")}</StatusChip>
                    ) : null}
                    {step.chip === "demo" ? (
                      <StatusChip tone="neutral">{t("demo")}</StatusChip>
                    ) : null}
                  </>
                ) : null
              }
              render={<Link href={step.href} />}
              {...(step.disabledReason !== null
                ? { disabled: true, disabledReason: step.disabledReason }
                : {})}
              className="flex-1"
            />
          </li>
        ))}
      </ol>
    </Card>
  );
}
