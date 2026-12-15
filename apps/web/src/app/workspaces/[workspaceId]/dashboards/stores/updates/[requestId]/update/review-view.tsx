import type { StoreTemplatePlan } from "@netrics/contracts";

import { StoreUpdateSummary } from "@/components/store-update-summary";
import { useT } from "@/lib/i18n/client";
import {
  groupItems,
  missingDecisions,
  removalGroups,
  type Choice,
  type Decisions,
} from "@/lib/store-updates";

import { RecordReview, isWholeRemoval } from "./record-card";

/** Step 1: the plan, grouped per record, with a choice where one is asked. */
export function ReviewView({
  plan,
  decisions,
  onDecide,
  onApply,
  pending,
  notice,
  error,
  scopeChange = false,
}: {
  plan: StoreTemplatePlan;
  decisions: Decisions;
  /** null takes a choice back (an unticked acknowledgement). */
  onDecide: (ref: string, choice: Choice | null) => void;
  onApply: () => void;
  pending: boolean;
  notice: "reloaded" | null;
  error: string | null;
  /**
   * A change of the install's apps (not a template update): a removed
   * connection's preparation is decided as a whole.
   */
  scopeChange?: boolean;
}) {
  const t = useT("storeUpdate");
  // In a change of apps a removed connection's preparation is one
  // acknowledgement, counted once (RecordRemoval).
  const whole = scopeChange ? plan.records.filter(isWholeRemoval) : [];
  const missingRefs = new Set(missingDecisions(plan, decisions));
  // What the customer decides, once each: a conflicting item, a removal
  // (a slide with its widgets, #783), a removed connection's preparation.
  const removals = plan.records
    .filter((record) => !whole.includes(record))
    .flatMap(removalGroups);
  const units = [
    ...plan.records
      .filter((record) => !whole.includes(record))
      .flatMap((record) => record.items)
      .filter((item) => item.outcome === "choose")
      .map((item) => [item.ref]),
    ...removals.map((group) => group.members.map((item) => item.ref)),
    ...whole.map((record) => record.items.map((item) => item.ref)),
  ];
  const missing = units.filter((refs) =>
    refs.some((ref) => missingRefs.has(ref)),
  );
  const asked = units.length;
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
    <section className="store-update-review" aria-labelledby="review-title">
      <h2 id="review-title">{t("steps.review")}</h2>
      {scopeChange ? null : (
        <p>
          <StoreUpdateSummary summary={plan.summary} />
        </p>
      )}
      <p className="muted">{scopeChange ? t("scopeIntro") : t("intro")}</p>
      {scope > 0 ? (
        <p className="muted">{t("scopeNote", { count: scope })}</p>
      ) : null}
      {notice === "reloaded" ? (
        <p className="notice warning" role="status">
          {t("reloaded")}
        </p>
      ) : null}
      {removals.length > 1 ? (
        <div
          className="actions store-update-bulk"
          role="group"
          aria-label={t("bulk.label", { count: removals.length })}
        >
          <span className="muted">
            {t("bulk.label", { count: removals.length })}
          </span>
          <button
            type="button"
            disabled={pending}
            onClick={() => decideAll("remove")}
          >
            {t("bulk.removeAll")}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => decideAll("keep")}
          >
            {t("bulk.keepAll")}
          </button>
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
        />
      ))}
      <div className="store-update-apply">
        {asked > 0 ? (
          <p className={missing.length ? "muted" : undefined}>
            {t("decided", { done: asked - missing.length, total: asked })}
            {missing.length ? ` · ${t("applyHint")}` : ""}
          </p>
        ) : (
          <p className="muted">{t("nothingToDecide")}</p>
        )}
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : null}
        <button
          type="button"
          className="primary"
          disabled={missing.length > 0 || pending}
          onClick={onApply}
        >
          {pending ? t("applying") : t("apply")}
        </button>
      </div>
    </section>
  );
}
