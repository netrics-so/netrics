"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import type {
  StoreTemplateOptions,
  StoreTemplateScope,
} from "@netrics/contracts";
import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Heading } from "@netrics/ui/components/heading";
import { KeyValueList } from "@netrics/ui/components/key-value-list";
import { RadioGroup } from "@netrics/ui/components/radio-group";
import { TextLink } from "@netrics/ui/components/text-link";

import { sourcesHref } from "@/lib/build-links";
import { useLocale, useT } from "@/lib/i18n/client";
import { useLeaveGuard } from "@/lib/leave-guard";
import { storeUpdatePath } from "@/lib/store-updates";

import { AppPicker } from "../steps/app-picker";
import { StoreSourceList } from "../steps/store-source-list";
import { ReviewView } from "../updates/[requestId]/update/review-view";
import { BannerSlot, type PageNote } from "./banner-slot";
import { useInstallScope } from "./use-install-scope";

/** The ids the tab focuses for a review that read nothing. */
export const SOURCES_FIELD = "installed-apps-sources";
export const APP_FIELD = "installed-apps-app";

/*
 * The Apps tab (plan Task 24; spec "An installed App Portfolio"): the
 * store sources the install reads, with "Refresh apps", and what the
 * dashboard shows (every app, or one app in the wizard's app picker).
 * "Review changes" reads the scope plan; the review is the update page's
 * (ReviewView with `scopeChange`: a removed source's preparations are
 * detached as a whole) and "Apply as drafts" applies it and opens the
 * update, where the drafts are published and the copy is made.
 *
 * The form holds its own draft and leave guard: a tab link, the palette,
 * a link out or browser Back asks while a choice is unsaved, and Leave
 * drops it. `locked` (an update comes first, or the install cannot be
 * changed: the page's Banner says why) keeps every choice as it is.
 */
export function AppsTab({
  workspaceId,
  requestId,
  scope,
  options,
  locked,
  note,
  canFixSources,
}: {
  workspaceId: string;
  requestId: string;
  scope: StoreTemplateScope;
  options: StoreTemplateOptions;
  /** Why the apps cannot change now (the page's Banner); null: they can. */
  locked: string | null;
  /** The Apps tab's own note (its lock), for its Banner slot. */
  note: PageNote;
  /** The role may finish a source's setup. */
  canFixSources: boolean;
}) {
  const t = useT("installedPortfolio");
  const i = useT("storeInstall");
  const u = useT("storeUpdate");
  const common = useT("storeTemplate");
  const locale = useLocale();
  const router = useRouter();
  const form = useInstallScope({ workspaceId, requestId, scope, options });
  // While a save is on its way the work is being saved, not dropped:
  // leaving does not ask to leave without saving (the save lands).
  const leaveDialog = useLeaveGuard(form.dirty && !form.saving, t("unsaved"), {
    history: true,
  });
  // Left (Leave, another tab): an apply that answers afterwards does not
  // take the reader to the update page.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // A review that read nothing: to the field it names.
  const problemField = form.problemField;
  useEffect(() => {
    if (!problemField) return;
    const id = problemField === "noSources" ? SOURCES_FIELD : APP_FIELD;
    const element = document.getElementById(id);
    const control = element?.matches("button, input")
      ? element
      : element?.querySelector<HTMLElement>("input, button");
    control?.focus({ preventScroll: true });
    control?.scrollIntoView?.({ block: "center" });
  }, [problemField]);

  // The review's heading takes the focus when it shows, the choices'
  // first box when Edit goes back.
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const shownStep = useRef(form.step);
  useEffect(() => {
    if (shownStep.current === form.step) return;
    shownStep.current = form.step;
    if (form.step === "review") reviewHeading.current?.focus();
    else
      document
        .getElementById(SOURCES_FIELD)
        ?.querySelector<HTMLElement>("input, button")
        ?.focus();
  }, [form.step]);

  const busy = form.planning || form.saving || locked !== null;
  const names = new Intl.ListFormat(locale, { type: "conjunction" });

  async function apply() {
    if ((await form.save()) && alive.current)
      // Clean now: the update page publishes the drafts and makes the copy.
      router.push(storeUpdatePath(workspaceId, requestId));
  }

  // The Page holds its direct children full width: each return's
  // readable column is the box inside its root.
  if (form.step === "review" && form.plan) {
    const changes = form.plan.records.some((record) => record.items.length);
    // The review's own Banners go to the page's one slot: an apply that
    // failed, else the plan read again (ReviewView shows neither here).
    // The reloaded Banner says what became of the decisions, so both are
    // announced together.
    const urgent = form.error ? (
      <Banner tone="error" role="alert" title={form.error} />
    ) : form.reloaded ? (
      <Banner tone="warning" role="status" title={u("reloaded")}>
        {form.dropped.length
          ? t("apps.reloadedDropped", {
              count: form.dropped.length,
              records: names.format(form.dropped),
            })
          : t("apps.reloadedKept")}
      </Banner>
    ) : null;
    return (
      <div className="min-w-0">
        <div className="flex max-w-180 min-w-0 flex-col gap-6">
          {leaveDialog}
          <BannerSlot note={note} urgent={urgent} />
          <Heading ref={reviewHeading} tabIndex={-1}>
            {t("apps.reviewTitle")}
          </Heading>
          <KeyValueList
            items={[
              {
                id: "sources",
                term: t("apps.facts.sources"),
                value: names.format(form.chosen.map((source) => source.name)),
              },
              {
                id: "shows",
                term: t("apps.facts.shows"),
                value:
                  form.mode === "app"
                    ? (form.scopeApp?.name ?? form.scope)
                    : i("scope.portfolio"),
              },
            ]}
          />
          <Actions>
            <Button
              variant="secondary"
              icon="chevron-left"
              disabled={form.saving}
              onClick={form.edit}
            >
              {t("apps.edit")}
            </Button>
          </Actions>
          {changes ? (
            <ReviewView
              scopeChange
              plan={form.plan}
              decisions={form.decisions}
              onDecide={form.decide}
              onApply={() => void apply()}
              pending={form.saving}
              notice={null}
              error={null}
            />
          ) : (
            <p className="m-0 text-sm leading-5 text-ink-muted">
              {t("apps.unchanged")}
            </p>
          )}
        </div>
      </div>
    );
  }

  const reviewReason =
    locked ?? (form.reviewable ? null : t("apps.unchangedReason"));
  return (
    <div className="min-w-0">
      <div className="flex max-w-180 min-w-0 flex-col gap-6">
        {leaveDialog}
        <BannerSlot note={note} />
        <FieldGroup
          id={SOURCES_FIELD}
          label={i("sources.label")}
          description={t("apps.sourcesHelp")}
          {...(form.problemField === "noSources" && form.problem
            ? { error: form.problem }
            : {})}
        >
          <StoreSourceList
            workspaceId={workspaceId}
            connections={form.options.connections}
            checked={(connection) => form.selected.includes(connection.id)}
            onToggle={form.toggleSource}
            canFixSources={canFixSources}
            // While the apps are held, every choice says why, as Review does.
            held={busy ? (locked ?? "") : null}
          />
          {/* One line for the group, aligned with it: each source's page
              (its apps, sync and settings) is a row of the Connected list. */}
          <p className="m-0 text-sm leading-5">
            <TextLink asChild>
              <Link href={sourcesHref(workspaceId)}>
                {t("apps.openSources")}
              </Link>
            </TextLink>
          </p>
        </FieldGroup>
        <div className="flex min-w-0 flex-col items-start gap-2">
          <Button
            variant="secondary"
            icon="refresh"
            loading={form.refreshing}
            disabled={form.chosen.length === 0 || locked !== null}
            onClick={() => void form.refreshApps()}
          >
            {i("sources.refresh")}
          </Button>
          <p role="status" className="m-0 text-[13px] leading-5 text-ink-muted">
            {form.refreshFailed
              ? common("cachedFallback")
              : form.refreshed
                ? i("sources.refreshed")
                : i("sources.refreshHelp")}
          </p>
        </div>
        <RadioGroup
          label={i("scope.title")}
          value={form.mode}
          disabled={busy}
          onValueChange={(value) =>
            form.setMode(value === "app" ? "app" : "portfolio")
          }
          options={[
            {
              value: "portfolio",
              label: i("scope.portfolio"),
              description: i("scope.portfolioHelp"),
            },
            {
              value: "app",
              label: i("scope.single"),
              description: i("scope.singleHelp"),
            },
          ]}
        />
        {form.mode === "app" ? (
          <Field
            label={i("scope.app")}
            description={t("apps.appHelp")}
            {...(form.problemField === "appMissing" && form.problem
              ? { error: form.problem }
              : {})}
          >
            <AppPicker
              id={APP_FIELD}
              apps={form.apps}
              value={form.scope || null}
              onValueChange={(value) => form.setScope(value)}
              refreshing={form.refreshing}
              refreshFailed={form.refreshFailed}
              onRetry={() => void form.refreshApps()}
              disabled={busy}
              emptyLabel={t("apps.noApps")}
            />
          </Field>
        ) : null}
        {form.error ? (
          <p role="alert" className="m-0 text-sm leading-5 text-bad">
            {form.error}
          </p>
        ) : null}
        <Actions>
          <Button
            icon="chevron-right"
            loading={form.planning}
            disabled={reviewReason !== null}
            {...(reviewReason !== null ? { disabledReason: reviewReason } : {})}
            onClick={() => void form.review()}
          >
            {form.planning ? t("apps.reviewing") : t("apps.review")}
          </Button>
        </Actions>
      </div>
    </div>
  );
}
