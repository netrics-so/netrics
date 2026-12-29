"use client";

import { Card } from "@netrics/ui/components/card";
import { Heading } from "@netrics/ui/components/heading";
import { IssueList } from "@netrics/ui/components/issue-list";
import { KeyValueList } from "@netrics/ui/components/key-value-list";

import { InstallFailedBanner } from "@/components/build/install-failed-banner";
import { useLocale, useT } from "@/lib/i18n/client";

import type { DeveloperInstall } from "../use-developer-install";
import { NAME_FIELD } from "./sources-step";

/*
 * Step 2, Review: every choice in one list (name, sources, the slides it
 * makes from the chosen sources' projects), what creating it does (the
 * dashboard and its data, what it reads, no screen changes, what can be
 * changed afterwards). "Before you create it" names a missing name, a
 * link to its field. A failed install is said here, every choice kept.
 */
export function ReviewStep({
  workspaceId,
  install,
  onReveal,
  onNewSetup,
}: {
  workspaceId: string;
  install: DeveloperInstall;
  /** Shows Sources before the focus moves to the field. */
  onReveal: (target: string) => void;
  /** A new setup (the wizard from its first step): Install another's. */
  onNewSetup: () => void;
}) {
  const t = useT("developerInstall");
  const connectors = useT("developerTemplate");
  const locale = useLocale();
  const list = (items: string[]) =>
    new Intl.ListFormat(locale, { type: "conjunction" }).format(items);
  const name = install.name.trim();
  const chosen = install.chosenConnections;
  // The projects the chosen sources are in, in the workspace's order:
  // each gets a slide (as many as the dashboard has room for).
  const inProjects = new Set(
    chosen.flatMap((connection) =>
      connection.projectId ? [connection.projectId] : [],
    ),
  );
  const projects = (install.options?.projects ?? []).filter((project) =>
    inProjects.has(project.id),
  );
  const withoutProject = chosen.some(
    (connection) =>
      !connection.projectId ||
      !projects.some((project) => project.id === connection.projectId),
  );
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <Heading>{t("review.title")}</Heading>
      {install.missing.length ? (
        <IssueList
          title={t("review.issues")}
          onReveal={onReveal}
          items={[
            { id: "name", label: t("review.issueName"), target: NAME_FIELD },
          ]}
        />
      ) : null}
      {install.error ? (
        <InstallFailedBanner
          workspaceId={workspaceId}
          title={t("review.failed")}
          text={t("review.failedText", { reason: install.error })}
          reused={install.reusedRequest}
          onNewSetup={onNewSetup}
          labels={{
            openDashboards: t("review.openDashboards"),
            newSetup: t("review.newSetup"),
          }}
        />
      ) : null}
      <KeyValueList
        items={[
          { id: "name", term: t("review.facts.name"), value: name || "–" },
          {
            id: "sources",
            term: t("review.facts.sources"),
            value: (
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {chosen.map((connection) => (
                  <li key={connection.id}>
                    {t("review.source", {
                      name: connection.name,
                      connector: connectors(
                        `connectors.${connection.connectorId}`,
                      ),
                    })}
                  </li>
                ))}
              </ul>
            ),
          },
          {
            id: "slides",
            term: t("review.facts.slides"),
            value: projects.length
              ? t("review.slidesProjects", {
                  projects: list(projects.map((project) => project.name)),
                })
              : t("review.slidesOverview"),
            ...(projects.length && withoutProject
              ? { description: t("review.slidesNoProject") }
              : {}),
          },
        ]}
      />
      <Card title={t("review.creates")} headingLevel={3}>
        <ul className="m-0 flex list-disc flex-col gap-2 pl-5 text-sm leading-5 text-ink">
          <li>{t("review.createsDashboard", { name: name || "–" })}</li>
          <li>{t("review.createsReads")}</li>
          <li>{t("review.createsScreens")}</li>
          <li>{t("review.createsUndo")}</li>
        </ul>
      </Card>
    </div>
  );
}
