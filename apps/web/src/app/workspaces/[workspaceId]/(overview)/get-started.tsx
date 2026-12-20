"use client";

import { Card, CardLink } from "@netrics/ui/components/card";
import { Icon, type IconName } from "@netrics/ui/components/icon";
import { StatusChip } from "@netrics/ui/components/status-chip";
import Link from "next/link";

import { useT } from "@/lib/i18n/client";
import type { StartStep } from "@/lib/overview";

const ICONS: Record<StartStep["id"], IconName> = {
  source: "plug",
  dashboard: "dashboard",
  screen: "screen",
};

/**
 * "Get started" (spec "Overview"), in place of the recent dashboards and
 * the screens while the project has no dashboard: three link cards in
 * reading order (Add a source, Create a dashboard, Pair a screen), each
 * opening the real thing (Add source's first step, the create flyout,
 * the pair flyout). A step the project has done says "Done"; the first
 * one left that the role may take says "Next step", so one card leads;
 * a step the role may not take is a dimmed card with the reason inside
 * (getStartedSteps).
 */
export function GetStarted({
  steps,
  projectName,
}: {
  steps: StartStep[];
  /** The active project; null under "All projects". */
  projectName: string | null;
}) {
  const t = useT("workspace.home.getStarted");
  const next = steps.find((step) => !step.done && step.disabledReason === null);
  return (
    <Card
      title={t("title")}
      headingLevel={2}
      description={
        projectName === null
          ? t("description")
          : t("descriptionInProject", { project: projectName })
      }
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
                step.done ? (
                  <StatusChip tone="ok">{t("done")}</StatusChip>
                ) : step === next ? (
                  <StatusChip tone="neutral">{t("next")}</StatusChip>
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
