import { useId } from "react";

import type { StoreTemplatePlan } from "@netrics/contracts";
import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { IssueList } from "@netrics/ui/components/issue-list";

import { StoreUpdateSummary } from "@/components/store-update-summary";
import { useT } from "@/lib/i18n/client";
import {
  groupItems,
  itemSubject,
  itemValue,
  missingDecisions,
  removalGroups,
  type Choice,
  type Decisions,
  type PlanItem,
  type PlanRecord,
} from "@/lib/store-updates";

import { RecordReview, isWholeRemoval } from "./record-card";
import { useDescribe } from "./wording";

/** One thing the customer decides, once: its items and what names it. */
export type ReviewUnit = {
  /** The ref that names it: an item's, a slide's, or a record's key. */
  lead: string;
  /** The items the one answer applies to. */
  refs: string[];
  record: PlanRecord;
  /** The item it is named by; none for a whole preparation to detach. */
  item: PlanItem | null;
};

/**
 * What the review asks, in the order the page shows it (record by
 * record: the conflicts, then the removals; in a change of apps a removed
 * connection's preparation once, as a whole), and what is still open.
 * Pure.
 */
export function reviewProgress(
  plan: StoreTemplatePlan,
  decisions: Decisions,
  scopeChange = false,
): {
  units: ReviewUnit[];
  missing: ReviewUnit[];
  removals: { lead: PlanItem; members: PlanItem[] }[];
} {
  const missingRefs = new Set(missingDecisions(plan, decisions));
  const units: ReviewUnit[] = [];
  const removals: { lead: PlanItem; members: PlanItem[] }[] = [];
  for (const record of plan.records) {
    if (scopeChange && isWholeRemoval(record)) {
      units.push({
        lead: record.key,
        refs: record.items.map((item) => item.ref),
        record,
        item: null,
      });
      continue;
    }
    for (const item of groupItems(record).choose)
      units.push({ lead: item.ref, refs: [item.ref], record, item });
    for (const group of removalGroups(record)) {
      removals.push(group);
      units.push({
        lead: group.lead.ref,
        refs: group.members.map((member) => member.ref),
        record,
        item: group.lead,
      });
    }
  }
  return {
    units,
    missing: units.filter((unit) =>
      unit.refs.some((ref) => missingRefs.has(ref)),
    ),
    removals,
  };
}

type ReviewProps = {
  plan: StoreTemplatePlan;
  decisions: Decisions;
  /** null takes a choice back (an unticked acknowledgement). */
  onDecide: (ref: string, choice: Choice | null) => void;
  pending: boolean;
  notice: "reloaded" | null;
  /**
   * A change of the install's apps (not a template update): a removed
   * connection's preparation is decided as a whole.
   */
  scopeChange?: boolean;
};

/**
 * The Review step's content (spec "A template update", Review): the
 * summary line and what applying does, "Remove all suggested" and "Keep
 * all", one Card per record, and "Before you continue" naming every item
 * without a decision, each a link to its choice. The update's frame puts
 * "Apply as drafts" in its footer; ReviewView adds its own.
 */
export function ReviewContent({
  plan,
  decisions,
  onDecide,
  pending,
  notice,
  scopeChange = false,
}: ReviewProps) {
  const t = useT("storeUpdate");
  const describe = useDescribe();
  const base = useId();
  const { units, missing, removals } = reviewProgress(
    plan,
    decisions,
    scopeChange,
  );
  // A decision's id, the target of its line in "Before you continue".
  const ids = new Map(
    units.map((unit, index) => [unit.lead, `${base}decision-${index}`]),
  );
  const idOf = (lead: string) => ids.get(lead) ?? `${base}${lead}`;
  /** "Remove all suggested" / "Keep all" (#783). */
  const decideAll = (choice: "remove" | "keep") => {
    for (const group of removals)
      for (const item of group.members) onDecide(item.ref, choice);
  };
  const scope = plan.records.reduce(
    (count, record) => count + groupItems(record).scope,
    0,
  );
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <div className="flex min-w-0 flex-col gap-2">
        {scopeChange ? null : (
          <p className="m-0 text-sm leading-5 font-semibold break-words text-ink">
            <StoreUpdateSummary summary={plan.summary} />
          </p>
        )}
        <p className="m-0 max-w-prose text-[13px] leading-5 break-words text-ink-muted">
          {scopeChange ? t("scopeIntro") : t("intro")}
        </p>
        {scope > 0 ? (
          <p className="m-0 max-w-prose text-[13px] leading-5 break-words text-ink-muted">
            {t("scopeNote", { count: scope })}
          </p>
        ) : null}
      </div>
      {notice === "reloaded" ? (
        <Banner tone="warning" role="status" title={t("reloaded")} />
      ) : null}
      {removals.length > 1 ? (
        <div
          role="group"
          aria-label={t("bulk.label", { count: removals.length })}
          className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2"
        >
          <p className="m-0 text-[13px] leading-5 text-ink-muted">
            {t("bulk.label", { count: removals.length })}
          </p>
          <Actions>
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() => decideAll("remove")}
            >
              {t("bulk.removeAll")}
            </Button>
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() => decideAll("keep")}
            >
              {t("bulk.keepAll")}
            </Button>
          </Actions>
        </div>
      ) : null}
      {plan.records.map((record) => (
        <RecordReview
          key={record.key}
          record={record}
          plan={plan}
          decisions={decisions}
          onDecide={onDecide}
          scope={scopeChange}
          idOf={idOf}
        />
      ))}
      <IssueList
        title={t("issues.title")}
        items={missing.map((unit) => ({
          id: unit.lead,
          label: unit.item
            ? t("issues.decide", {
                item: describe(
                  itemSubject(unit.item.ref, itemValue(unit.item)),
                ),
                record: unit.record.name,
              })
            : t("issues.detach", { record: unit.record.name }),
          target: idOf(unit.lead),
        }))}
      />
    </div>
  );
}

/** "2 of 3 decided", or that nothing needs a choice. */
export function useDecidedText(
  progress: Pick<ReturnType<typeof reviewProgress>, "units" | "missing">,
): string {
  const t = useT("storeUpdate");
  const asked = progress.units.length;
  return asked > 0
    ? t("decided", { done: asked - progress.missing.length, total: asked })
    : t("nothingToDecide");
}

/**
 * Step 1: the plan, grouped per record, with a choice where one is asked,
 * and its own "Apply as drafts" (the install form's scope review renders
 * it without a frame footer). Apply waits for every decision, disabled
 * with the reason meanwhile.
 */
export function ReviewView({
  plan,
  decisions,
  onDecide,
  onApply,
  pending,
  notice,
  error,
  scopeChange = false,
}: ReviewProps & {
  onApply: () => void;
  error: string | null;
}) {
  const progress = reviewProgress(plan, decisions, scopeChange);
  const decided = useDecidedText(progress);
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <ReviewContent
        plan={plan}
        decisions={decisions}
        onDecide={onDecide}
        pending={pending}
        notice={notice}
        scopeChange={scopeChange}
      />
      {error ? <Banner tone="error" role="alert" title={error} /> : null}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="m-0 text-[13px] leading-5 text-ink-muted tabular-nums">
          {decided}
        </p>
        <ApplyButton
          missing={progress.missing.length}
          pending={pending}
          onApply={onApply}
        />
      </div>
    </div>
  );
}

/**
 * "Apply as drafts": disabled with its reason while a decision is
 * missing, busy while applying (a second click sends nothing).
 */
export function ApplyButton({
  missing,
  pending,
  onApply,
  unavailableReason = null,
}: {
  missing: number;
  pending: boolean;
  onApply: () => void;
  /** Why there is nothing to apply yet (the plan is loading). */
  unavailableReason?: string | null;
}) {
  const t = useT("storeUpdate");
  const reason =
    unavailableReason ??
    (missing > 0 ? t("applyReason", { count: missing }) : null);
  return (
    <Button
      loading={pending}
      disabled={reason !== null}
      {...(reason !== null ? { disabledReason: reason } : {})}
      onClick={() => {
        if (!pending && reason === null) onApply();
      }}
    >
      {pending ? t("applying") : t("apply")}
    </Button>
  );
}
