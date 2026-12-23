import { useEffect, useRef, useState } from "react";

import type { StoreTemplatePlan } from "@netrics/contracts";

import { useConfirmation } from "@/components/confirm-dialog";
import { usePublishImpact } from "@/components/page/publish-impact";
import { useRouteRefresh } from "@/components/page/use-route-refresh";
import {
  ApiError,
  apiErrorMessage,
  applyStoreTemplateUpdate,
  closeStoreTemplateUpdate,
  createStoreTemplateCopy,
  getStoreTemplatePlan,
  publishStoreTemplateDrafts,
  readStoreTemplateDraftsImpact,
  readStoreTemplateInstalls,
  swapBackStoreTemplateDashboard,
  swapStoreTemplateDashboard,
  type TemplateKind,
} from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";
import {
  applyReviewed,
  stageOf,
  widgetNames,
  type Decisions,
  type StoreInstall,
} from "@/lib/store-updates";

import type {
  DashboardActions,
  Problem,
  PublishFailure,
} from "./dashboard-steps";
import type { Announcement } from "./progress-view";

export type Screen = {
  id: string;
  name: string;
  dashboardId: string | null;
  revokedAt: string | null;
};

/** What the update review is given by its route page. */
export type StoreUpdateReviewProps = {
  workspaceId: string;
  install: StoreInstall;
  /** Whose update: the App Portfolio's or the Developer Portfolio's (#876). */
  template?: TemplateKind;
  /** The workspace's screens, or null when the role cannot see them. */
  screens: Screen[] | null;
  /** Dashboard names by id, archived ones included. */
  dashboardNames: Record<string, string>;
  /** dashboards:create */
  canCopy: boolean;
  /** dashboards:update and devices:manage */
  canSwap: boolean;
  /** data:publish: the drafts can be published from here in one step. */
  canPublish?: boolean;
  /**
   * "Change apps" (an App Portfolio the role may edit): the install's
   * scope page, offered beside the review. Read by the frame only.
   */
  changeAppsHref?: string | null;
};

/**
 * The state of a store-template update and every request it makes: the
 * install, its plan and decisions, the stage, each step's pending and
 * error state, the publish, copy and swap. StoreUpdateReview renders it.
 */
export function useStoreUpdate({
  workspaceId,
  install: initialInstall,
  screens,
  dashboardNames,
  canCopy,
  canSwap,
  canPublish = false,
  template = "stores",
}: StoreUpdateReviewProps) {
  const t = useT("storeUpdate"),
    locale = useLocale(),
    refreshRoute = useRouteRefresh();
  const [install, setInstall] = useState(initialInstall);
  const [plan, setPlan] = useState<StoreTemplatePlan | null>(null),
    [planError, setPlanError] = useState<string | null>(null),
    [decisions, setDecisions] = useState<Decisions>({}),
    [notice, setNotice] = useState<"reloaded" | null>(null),
    [error, setError] = useState<string | null>(null),
    [pending, setPending] = useState<string | null>(null),
    [problem, setProblem] = useState<Problem | null>(null),
    [publishFailure, setPublishFailure] = useState<PublishFailure | null>(null),
    [announcement, setAnnouncement] = useState<Announcement | null>(null);
  // After a step succeeds, focus moves to the progress, which announces it.
  const focusTarget = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (announcement) focusTarget.current?.focus();
  }, [announcement]);
  const stage = stageOf(install);
  const requestId = install.requestId;
  const confirmation = useConfirmation();
  const unpublishedDrafts = (
    install.openUpdate ?? install.lastUpdate
  )?.drafts.filter((draft) => !draft.published);
  const impactConfirmation = usePublishImpact(
    t("progress.publishAllName", { count: unpublishedDrafts?.length ?? 0 }),
    { requireImpact: true },
  );

  async function reloadInstall() {
    const { installs } = await readStoreTemplateInstalls(workspaceId, template);
    const next = installs.find(
      (candidate) => candidate.requestId === requestId,
    );
    if (next) setInstall(next);
    refreshRoute();
  }

  async function loadPlan() {
    setPlanError(null);
    try {
      setPlan(await getStoreTemplatePlan(workspaceId, requestId, template));
    } catch (failure) {
      setPlanError(apiErrorMessage(failure, locale));
    }
  }
  useEffect(() => {
    // Only when the stage asks for a plan.
    if (stage === "review" && !plan) void loadPlan();
  }, [stage]);

  async function apply() {
    if (!plan) return;
    setPending("apply");
    setError(null);
    setNotice(null);
    setAnnouncement(null);
    try {
      const result = await applyReviewed(plan, decisions, {
        apply: (body) =>
          applyStoreTemplateUpdate(workspaceId, requestId, body, template),
        reload: () => getStoreTemplatePlan(workspaceId, requestId, template),
      });
      if (result.kind === "reloaded") {
        setPlan(result.plan);
        setDecisions(result.decisions);
        setNotice("reloaded");
      } else {
        setInstall((current) => ({
          ...current,
          openUpdate: result.update,
          lastUpdate: result.update,
        }));
        setPlan(null);
        await reloadInstall().catch(() => {});
        setAnnouncement("applied");
        // Nothing to publish (an update for linked apps changes the
        // dashboard only): the updated copy is made right away (#783).
        const applied = result.update;
        if (canCopy)
          for (const entry of applied.dashboards.filter((e) => e.ready))
            await act(entry.key, "copy", () =>
              createStoreTemplateCopy(
                workspaceId,
                applied.id,
                entry.key,
                {},
                template,
              ),
            );
      }
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === "store_update_open")
        await reloadInstall().catch(() => {});
      setError(applyErrorMessage(failure, plan));
    } finally {
      setPending(null);
    }
  }
  function applyErrorMessage(failure: unknown, current: StoreTemplatePlan) {
    if (
      failure instanceof ApiError &&
      failure.code === "store_update_unmergeable" &&
      failure.details.key
    ) {
      const record = current.records.find(
        (candidate) => candidate.key === failure.details.key,
      );
      const list = new Intl.ListFormat(locale, { type: "conjunction" });
      return t("progress.unmergeableData", {
        name: record?.name ?? failure.details.key,
        names: list.format(widgetNames(failure.details.refs ?? [], current)),
      });
    }
    return apiErrorMessage(failure, locale);
  }

  /** A copy, swap, swap back or close; the install is read again after. */
  async function act(
    key: string,
    action: Problem["action"],
    run: () => Promise<unknown>,
  ) {
    setPending(`${action}:${key}`);
    setProblem(null);
    setError(null);
    setPublishFailure(null);
    setAnnouncement(null);
    try {
      await run();
      await reloadInstall();
      if (action !== "refresh") setAnnouncement(action);
    } catch (failure) {
      if (failure instanceof ApiError) {
        let names: string[] = [];
        if (failure.code === "store_update_unmergeable") {
          const known = await getStoreTemplatePlan(
            workspaceId,
            requestId,
            template,
          ).catch(() => null);
          names = widgetNames(failure.details.refs ?? [], known);
        }
        setProblem({ key, action, error: failure, names });
      } else setError(apiErrorMessage(failure, locale));
    } finally {
      setPending(null);
    }
  }
  /**
   * "Publish all in order" (#783): one look at what depends on the drafts,
   * then every draft published in order on the server, stopping at the
   * first that fails; once all are published, the updated copies are made.
   */
  async function publishAll() {
    const open = install.openUpdate;
    if (!open) return;
    // One read on the server, against one graph, for all the drafts, with
    // the versions it was read for: only those are published.
    let versions: { recordId: string; version: number }[] | null = null;
    // Publish is enabled only once the impact and its versions have loaded
    // (requireImpact): what is published is what was shown.
    const confirmed = await impactConfirmation.ask(async () => {
      const read = await readStoreTemplateDraftsImpact(
        workspaceId,
        requestId,
        open.id,
        template,
      );
      versions = read.versions;
      return { impact: read.impact };
    });
    if (!confirmed || versions === null) return;
    setPending("publishAll");
    setProblem(null);
    setError(null);
    setPublishFailure(null);
    setAnnouncement(null);
    let result;
    try {
      result = await publishStoreTemplateDrafts(
        workspaceId,
        requestId,
        open.id,
        { versions },
        template,
      );
    } catch (failure) {
      setError(apiErrorMessage(failure, locale));
      setPending(null);
      return;
    }
    setPending(null);
    // What was published shows at once, whatever follows (a copy refused).
    setInstall((current) => ({
      ...current,
      openUpdate: result.update,
      lastUpdate: result.update,
    }));
    if (result.failed) {
      setPublishFailure(result.failed);
      await reloadInstall().catch(() => {});
      return;
    }
    const ready = canCopy
      ? result.update.dashboards.filter((entry) => entry.ready)
      : [];
    if (!ready.length) {
      await reloadInstall().catch(() => {});
      setAnnouncement("published");
      return;
    }
    for (const entry of ready)
      await act(entry.key, "copy", () =>
        createStoreTemplateCopy(workspaceId, open.id, entry.key, {}, template),
      );
  }
  const update = install.openUpdate ?? install.lastUpdate;
  const actions: DashboardActions = {
    publishAll: () => void publishAll(),
    copy: (key, options) =>
      void act(key, "copy", () =>
        createStoreTemplateCopy(
          workspaceId,
          update!.id,
          key,
          options,
          template,
        ),
      ),
    swap: (key) =>
      void act(key, "swap", () =>
        swapStoreTemplateDashboard(workspaceId, update!.id, key, template),
      ),
    swapBack: (key) =>
      void act(key, "swapBack", () =>
        swapBackStoreTemplateDashboard(workspaceId, update!.id, key, template),
      ),
    close: () => {
      if (!update) return;
      void confirmation
        .ask({
          title: t("confirm.closeTitle"),
          text: t("progress.closeConfirm"),
          confirm: t("progress.close"),
          cancel: t("confirm.cancel"),
        })
        .then((confirmed) => {
          if (confirmed)
            void act("", "close", () =>
              closeStoreTemplateUpdate(
                workspaceId,
                requestId,
                update.id,
                template,
              ),
            );
        });
    },
    refresh: () => void act("", "refresh", async () => {}),
    ask: confirmation.ask,
  };
  return {
    t,
    workspaceId,
    screens,
    dashboardNames,
    canCopy,
    canSwap,
    canPublish,
    install,
    stage,
    update,
    plan,
    planError,
    loadPlan,
    decisions,
    setDecisions,
    notice,
    error,
    pending,
    problem,
    publishFailure,
    announcement,
    focusTarget,
    apply,
    actions,
    confirmation,
    impactConfirmation,
  };
}

/** What useStoreUpdate gives the review to render. */
export type StoreUpdateController = ReturnType<typeof useStoreUpdate>;
