"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { flushSync } from "react-dom";

import {
  DEVELOPER_TEMPLATE_CONNECTIONS_MAX,
  type DeveloperTemplateOptions,
} from "@netrics/contracts";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Card } from "@netrics/ui/components/card";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Heading } from "@netrics/ui/components/heading";
import { Input } from "@netrics/ui/components/input";
import { IssueList } from "@netrics/ui/components/issue-list";
import { KeyValueList } from "@netrics/ui/components/key-value-list";
import { PageState } from "@netrics/ui/components/page-state";
import { Skeleton } from "@netrics/ui/components/skeleton";
import { StatusChip } from "@netrics/ui/components/status-chip";
import { Stepper, type StepperStep } from "@netrics/ui/components/stepper";
import { WizardFrame } from "@netrics/ui/components/wizard-frame";

import { ShallowLink } from "@/components/page/shallow-link";
import {
  addSourceHref,
  connectionHref,
  dashboardHref,
  developerPortfolioHref,
  developerProductsHref,
  templatesHref,
} from "@/lib/build-links";
import { useLocale, useT } from "@/lib/i18n/client";
import {
  pushPageState,
  replacePageState,
  useFinishedPageStates,
  useLeaveGuard,
} from "@/lib/leave-guard";
import { deliberate, noRepeat, usePressGate } from "@/lib/press-gate";

import {
  DEVELOPER_INSTALL_STEPS,
  developerStepHref,
  resolveDeveloperStep,
  useDeveloperInstall,
  type DeveloperInstall,
  type DeveloperInstallStep,
} from "./use-developer-install";

/** The ids the wizard focuses (an error, an item of "Before you create it"). */
export const NAME_FIELD = "developer-install-name";
export const SOURCES_FIELD = "developer-install-sources";

export type DeveloperInstallWizardProps = {
  workspaceId: string;
  /** The sources the page read; null: the read failed (read again here). */
  options: DeveloperTemplateOptions | null;
  /** The member's active project (#573). */
  projectId: string | null;
  /** The role may add a source (Add source on the first step). */
  canAddSource: boolean;
  /** The role may finish a source's setup ("Finish setting up"). */
  canFixSources: boolean;
};

/** Focuses `id`, or the first control inside it (a group of boxes). */
function focusControl(id: string) {
  const element = document.getElementById(id);
  if (!element) return;
  const control = element.matches("input, button, a[href], [tabindex]")
    ? element
    : (element.querySelector<HTMLElement>(
        'input:not([type="hidden"]), button, [role="checkbox"], a[href]',
      ) ?? element);
  control.focus({ preventScroll: true });
  control.scrollIntoView?.({ block: "center" });
}

/*
 * Install the Developer Portfolio (stage 3, plan Task 23; spec
 * "Templates"): a WizardFrame with a Stepper and `?step=` (Sources,
 * Review, Done), its back link to Templates.
 *
 * This component holds the wizard's work (useDeveloperInstall) and its
 * leave guard, and stays mounted across every step: steps change the URL
 * in place (pushPageState, ShallowLink), so Back between steps keeps every
 * choice and never asks, and Back or a link out of the wizard asks while
 * anything was changed. The step shown is resolved from the URL and what
 * is filled in (resolveDeveloperStep): never ahead of it, and Done once
 * the dashboard exists. The URL is corrected to the step shown on arrival
 * and whenever it changes, never on other renders, and not before the
 * session's install was looked for.
 *
 * After the install, one Back from Done leaves the wizard past its steps
 * (useFinishedPageStates). A fresh mount (a reload, Back from the new
 * dashboard) finds the session's install, checked with the server, and
 * shows Done. The action of a step that just appeared (Continue to
 * Review, Create) takes a pointer press only once the step has been on
 * screen a moment (usePressGate), as in the App Portfolio's wizard.
 */
export function DeveloperInstallWizard({
  workspaceId,
  options,
  projectId,
  canAddSource,
  canFixSources,
}: DeveloperInstallWizardProps) {
  const t = useT("developerInstall");
  const common = useT("common");
  const router = useRouter();
  const params = useSearchParams();
  const install = useDeveloperInstall({ workspaceId, options, projectId });
  const base = developerPortfolioHref(workspaceId);
  const requested = params.get("step") ?? undefined;
  const installed = install.result !== null;
  const step = resolveDeveloperStep(requested, {
    sources: install.sources,
    installed,
  });
  const index = DEVELOPER_INSTALL_STEPS.indexOf(step);
  const href = (target: DeveloperInstallStep) =>
    developerStepHref(base, target);

  /** To a step: one history entry, none for the step already shown. */
  const go = (target: DeveloperInstallStep) => {
    const next = href(target);
    if (next !== window.location.pathname + window.location.search)
      pushPageState(next);
  };

  // Changed and not installed: leaving asks, browser Back included.
  const leaveDialog = useLeaveGuard(install.dirty, common("leaveUnsaved"), {
    history: true,
    // Leave at a Back with nothing of the app below (a new tab): to
    // Templates, not nowhere.
    onLeaveInPlace: () => router.push(templatesHref(workspaceId)),
  });

  // The URL, on arrival and whenever it changes (never on other renders),
  // once the session's install was looked for: a `?step=` the choices do
  // not reach is written as the step shown. Once installed only on
  // arrival (a reload or link to an earlier step is written as Done):
  // Back from Done is the module's (useFinishedPageStates).
  const known =
    install.checked && (installed || install.optionsState === "ready");
  const url = params.toString();
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!known || handled.current === url) return;
    const arrival = handled.current === null;
    handled.current = url;
    if (installed && !arrival) return;
    // The bare URL (from Templates) is Sources and stays as it is.
    if (requested === undefined ? step !== "sources" : requested !== step)
      replacePageState(href(step));
    // href follows base, which the URL holds.
  }, [known, url, installed, requested, step]);

  // Installed: Done for what it made on every step, and one Back from it
  // leaves the wizard, past its steps (lib/leave-guard).
  useFinishedPageStates(step === "done" && installed);

  // The action of a step that just appeared (Continue to Review, Create)
  // takes a pointer press only once the step has been on screen for a
  // moment: a double click, a slow second click or a double tap that
  // began on the step before never installs. Keyboard presses count at
  // once. The step shows once the session's install was looked for.
  const gate = usePressGate(install.checked ? step : null);

  // The focus after a step change goes to the title (WizardFrame), unless
  // a field is waiting for it: this effect runs after the frame's.
  const [pendingFocus, setPendingFocus] = useState<{
    step: DeveloperInstallStep;
    id: string;
  } | null>(null);
  useEffect(() => {
    if (!pendingFocus || pendingFocus.step !== step) return;
    focusControl(pendingFocus.id);
    setPendingFocus(null);
  }, [pendingFocus, step]);
  const focusOn = (target: DeveloperInstallStep, id: string) => {
    setPendingFocus({ step: target, id });
    if (target !== step) go(target);
  };

  // A source the server refused: to Sources, at the group.
  const fieldError = install.fieldError;
  const shownError = useRef(fieldError);
  useEffect(() => {
    if (!fieldError || shownError.current === fieldError) return;
    shownError.current = fieldError;
    focusOn("sources", SOURCES_FIELD);
    // focusOn reads the step of this render.
  }, [fieldError]);

  const stepLabels = {
    sources: t("stepper.steps.sources"),
    review: t("stepper.steps.review"),
    done: t("stepper.steps.done"),
  };
  const steps: StepperStep[] = DEVELOPER_INSTALL_STEPS.map((id, at) => {
    const state = at < index ? "done" : at === index ? "current" : "upcoming";
    // A done step is a link back while the choices can change.
    const link = state === "done" && !installed;
    return {
      id,
      label: stepLabels[id],
      state,
      ...(link ? { render: <ShallowLink href={href(id)} /> } : {}),
    };
  });
  const stepper = (
    <Stepper
      label={t("stepper.label")}
      compactText={t("stepper.compact", {
        current: index + 1,
        total: DEVELOPER_INSTALL_STEPS.length,
      })}
      stateLabels={{
        done: t("stepper.completed"),
        upcoming: t("stepper.upcoming"),
      }}
      steps={steps}
    />
  );

  // One install (the hook sends once; a second call gets the same
  // answer), and one move to Done for it.
  const toDone = useRef(false);
  const create = async (event: MouseEvent<HTMLButtonElement>) => {
    if (!gate.accept(event) || install.missing.length || install.submitting)
      return;
    if ((await install.install()) && !toDone.current) {
      toDone.current = true;
      go("done");
    }
  };

  const busy = install.submitting;
  const noSources =
    install.options !== null && install.options.connections.length === 0;
  const continueBlocked =
    install.chosen.size === 0
      ? install.options?.connections.some((entry) => !entry.setupPending)
        ? t("sources.none")
        : t("sources.noneReady")
      : install.limitError;
  // Keyed footer buttons keep each its own node; every press is checked
  // (the gate, or deliberate and noRepeat for Back).
  const footer =
    step === "sources" ? (
      noSources || install.options === null ? null : (
        <Button
          key="continue"
          icon="chevron-right"
          disabled={continueBlocked !== null}
          {...(continueBlocked ? { disabledReason: continueBlocked } : {})}
          {...gate.buttonProps}
          onClick={(event) => {
            if (!gate.accept(event)) return;
            // Confirmed before the URL moves on, so Review never renders
            // on choices that do not reach it yet.
            if (flushSync(() => install.confirmSources())) go("review");
          }}
        >
          {t("footer.continue")}
        </Button>
      )
    ) : step === "review" ? (
      <>
        <Button
          key="back"
          variant="secondary"
          icon="chevron-left"
          disabled={busy}
          onKeyDown={noRepeat}
          onClick={(event) => {
            if (deliberate(event)) go("sources");
          }}
        >
          {t("footer.back")}
        </Button>
        <Button
          key="create"
          icon="check"
          loading={busy}
          disabled={install.missing.length > 0}
          {...(install.missing.length
            ? {
                disabledReason: t("review.blocked", {
                  count: install.missing.length,
                }),
              }
            : {})}
          {...gate.buttonProps}
          onClick={(event) => void create(event)}
        >
          {busy ? t("footer.creating") : t("footer.create")}
        </Button>
      </>
    ) : null;

  return (
    <WizardFrame
      title={t("title")}
      description={t("description")}
      back={
        <Button variant="ghost" icon="chevron-left" asChild>
          <Link href={templatesHref(workspaceId)}>{t("back")}</Link>
        </Button>
      }
      // Until the session's install was looked for (a moment after
      // hydration): the frame without a step, so neither the screen nor
      // the URL shows a step that is not the one to show.
      stepper={install.checked ? stepper : null}
      step={step}
      footer={install.checked ? footer : null}
      data-testid="developer-install"
      {...(install.checked ? { "data-step": step } : {})}
    >
      {leaveDialog}
      {!install.checked ? (
        <div className="flex min-w-0 flex-col gap-4" aria-busy="true">
          <Skeleton className="h-5 w-1/2" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
        </div>
      ) : step === "sources" ? (
        <SourcesStep
          install={install}
          workspaceId={workspaceId}
          canAddSource={canAddSource}
          canFixSources={canFixSources}
        />
      ) : step === "review" ? (
        <ReviewStep
          install={install}
          onReveal={(target) => focusOn("sources", target)}
        />
      ) : install.result ? (
        <DoneStep
          workspaceId={workspaceId}
          name={install.name.trim()}
          result={install.result}
          onInstallAnother={() => {
            // A new wizard from Sources, as the App Portfolio's.
            flushSync(() => install.startOver());
            toDone.current = false;
            go("sources");
          }}
        />
      ) : null}
    </WizardFrame>
  );
}

/*
 * Step 1, Sources: the dashboard's name and the sources it reads, a
 * checkbox row each (connector, resources, project). A source being set
 * up is listed but cannot be chosen (the install endpoint refuses it),
 * with "Finish setting up" for a role that may. More than the limit is
 * the group's error. Without any source the step is an EmptyState that
 * leads to Add source (for a role that may add one) and says how to come
 * back here.
 */
function SourcesStep({
  install,
  workspaceId,
  canAddSource,
  canFixSources,
}: {
  install: DeveloperInstall;
  workspaceId: string;
  canAddSource: boolean;
  canFixSources: boolean;
}) {
  const t = useT("developerInstall");
  const connectors = useT("developerTemplate");
  const { options, optionsState } = install;
  const heading = <Heading>{t("sources.title")}</Heading>;

  if (!options)
    return optionsState === "failed" ? (
      <div className="flex min-w-0 flex-col gap-6">
        {heading}
        <Banner
          tone="error"
          role="alert"
          title={t("sources.loadFailed")}
          action={
            <Button
              variant="secondary"
              size="small"
              icon="refresh"
              onClick={() => void install.reloadOptions()}
            >
              {t("sources.retry")}
            </Button>
          }
        />
      </div>
    ) : (
      <div className="flex min-w-0 flex-col gap-6" aria-busy="true">
        {heading}
        <p role="status" className="m-0 text-[13px] leading-5 text-ink-muted">
          {t("sources.loading")}
        </p>
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-2/3" />
      </div>
    );

  if (!options.connections.length)
    return (
      <EmptyState
        icon="plug"
        title={t("sources.emptyTitle")}
        description={
          canAddSource ? t("sources.emptyText") : t("sources.emptyNoRole")
        }
        action={
          canAddSource ? (
            <Button icon="plus" asChild>
              <Link href={addSourceHref(workspaceId)}>
                {t("sources.addSource")}
              </Link>
            </Button>
          ) : null
        }
      />
    );

  const projectName = new Map(
    options.projects.map((project) => [project.id, project.name]),
  );
  const nameMissing = !install.name.trim();
  const groupError = install.limitError ?? install.fieldError;
  return (
    <div className="flex min-w-0 flex-col gap-6">
      {heading}
      <Field
        label={t("sources.name")}
        description={t("sources.nameHelp")}
        {...(nameMissing ? { error: t("sources.nameMissing") } : {})}
      >
        <Input
          id={NAME_FIELD}
          value={install.name}
          required
          maxLength={100}
          autoComplete="off"
          onChange={(event) => install.setName(event.target.value)}
        />
      </Field>
      <FieldGroup
        id={SOURCES_FIELD}
        label={t("sources.label")}
        description={t("sources.help", {
          count: install.chosen.size,
          max: DEVELOPER_TEMPLATE_CONNECTIONS_MAX,
        })}
        {...(groupError ? { error: groupError } : {})}
      >
        <div className="flex min-w-0 flex-col gap-1">
          {options.connections.map((connection) => {
            const project =
              connection.projectId && projectName.has(connection.projectId)
                ? t("sources.inProject", {
                    name: projectName.get(connection.projectId)!,
                  })
                : t("sources.noProject");
            return (
              <div key={connection.id} className="flex min-w-0 flex-col">
                <Checkbox
                  label={connection.name}
                  description={t("sources.row", {
                    connector: connectors(
                      `connectors.${connection.connectorId}`,
                    ),
                    count: connection.resources.length,
                    project,
                  })}
                  checked={install.chosen.has(connection.id)}
                  onCheckedChange={() => install.toggle(connection.id)}
                  {...(connection.setupPending
                    ? {
                        disabled: true,
                        disabledReason: t("sources.pendingReason"),
                        badges: (
                          <StatusChip tone="warning">
                            {t("sources.pending")}
                          </StatusChip>
                        ),
                      }
                    : {})}
                />
                {connection.setupPending && canFixSources ? (
                  <div className="flex pb-2 pl-8">
                    <Button variant="secondary" size="small" asChild>
                      <Link href={connectionHref(workspaceId, connection.id)}>
                        {t("sources.finishSetup", { name: connection.name })}
                      </Link>
                    </Button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </FieldGroup>
    </div>
  );
}

/*
 * Step 2, Review: every choice in one list (name, sources, the slides it
 * makes from the chosen sources' projects), what creating it does (the
 * dashboard and its data, what it reads, no screen changes, what can be
 * changed afterwards). "Before you create it" names a missing name, a
 * link to its field. A failed install is said here, every choice kept.
 */
function ReviewStep({
  install,
  onReveal,
}: {
  install: DeveloperInstall;
  /** Shows Sources before the focus moves to the field. */
  onReveal: (target: string) => void;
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
        <Banner tone="error" role="alert" title={t("review.failed")}>
          {t("review.failedText", { reason: install.error })}
        </Banner>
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

/*
 * Step 3, Done: the dashboard is made. The projects past the dashboard's
 * room (overview only) first, then what was done, "Open dashboard" (the
 * one primary way on), "Add products" (the install's products page) and
 * "Install another", which starts a new wizard on purpose. Shown in place
 * of every other step once installed.
 */
function DoneStep({
  workspaceId,
  name,
  result,
  onInstallAnother,
}: {
  workspaceId: string;
  name: string;
  result: { requestId: string; dashboardId: string; omittedProjects: string[] };
  onInstallAnother: () => void;
}) {
  const t = useT("developerInstall");
  const locale = useLocale();
  return (
    <div className="flex min-w-0 flex-col gap-6">
      {result.omittedProjects.length ? (
        <Banner
          tone="info"
          title={t("done.omitted", {
            projects: new Intl.ListFormat(locale, {
              type: "conjunction",
            }).format(result.omittedProjects),
          })}
        />
      ) : null}
      <PageState
        kind="success"
        headingLevel={2}
        title={t("done.title", { name })}
        description={t("done.text")}
        action={
          <Button icon="dashboard" asChild>
            <Link href={dashboardHref(workspaceId, result.dashboardId)}>
              {t("done.open")}
            </Link>
          </Button>
        }
        secondaryAction={
          <>
            <Button variant="secondary" asChild>
              <Link href={developerProductsHref(workspaceId, result.requestId)}>
                {t("done.products")}
              </Link>
            </Button>
            <Button variant="ghost" onClick={onInstallAnother}>
              {t("done.another")}
            </Button>
          </>
        }
      />
    </div>
  );
}
