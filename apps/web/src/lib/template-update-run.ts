import type {
  StoreTemplateApplyRequest,
  StoreTemplateDraftsImpact,
  StoreTemplatePlan,
  StoreTemplatePublishResult,
  StoreTemplateUpdate,
} from "@netrics/contracts";

import { ApiError } from "./api";
import {
  applyRequest,
  missingDecisions,
  refParts,
  type Decisions,
} from "./store-updates";

/**
 * A template's dashboard update run in one go (#879): after a product is
 * added, changed, renamed or unlinked, the slides follow without the
 * owner reviewing an update by hand, as long as nothing in it needs a
 * decision. The same steps the update page offers, in its order: apply
 * the plan as drafts, publish the drafts at the versions whose impact was
 * read, and create the updated copy; the owner confirms once before the
 * copies go on the screens (swapCopies). It publishes only the drafts its
 * own apply made, at those versions. The only removals it decides are the slides the owner's change
 * removed (`removeSlides`: a product unlinked, apps merged into one
 * product), with their widgets. Anything else (a choice to make, a step
 * refused) stops the run where it is, for the update page to finish.
 */
export type UpdateRun =
  /** The template's records already match: nothing to do. */
  | { kind: "upToDate" }
  /**
   * Applied, published and copied: `copies` are ready to go on the
   * screens, which the owner confirms once (swapCopies), else the update
   * page swaps them. `complete` is false when a copy was not made.
   */
  | {
      kind: "done";
      copies: { updateId: string; key: string }[];
      complete: boolean;
    }
  /**
   * Stopped for the update page: `decisions` when the plan asks the owner
   * something, else the error code of the step that was refused.
   */
  | { kind: "review"; reason: "decisions" | string };

export interface UpdateRunApi {
  plan: () => Promise<StoreTemplatePlan>;
  apply: (body: StoreTemplateApplyRequest) => Promise<StoreTemplateUpdate>;
  impact: (updateId: string) => Promise<StoreTemplateDraftsImpact>;
  publish: (
    updateId: string,
    versions: StoreTemplateDraftsImpact["versions"],
  ) => Promise<StoreTemplatePublishResult>;
  copy: (updateId: string, key: string) => Promise<StoreTemplateUpdate>;
  swap: (updateId: string, key: string) => Promise<StoreTemplateUpdate>;
}

/**
 * A slide's key in a template's dashboard, as the server builds it: the
 * prefix and the first 16 hex digits of the SHA-256 of the product id
 * (`project-` for the Developer Portfolio's projects, `app-` for the App
 * Portfolio's products).
 */
export async function productSlideKey(
  prefix: "project-" | "app-",
  productId: string,
): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(productId),
  );
  return (
    prefix +
    [...new Uint8Array(digest)]
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("")
      .slice(0, 16)
  );
}

/**
 * The removal decisions for the slides `keys` (the products this change
 * removed) and the widgets on them: only a slide the plan itself proposes
 * to remove, so a template removal on a slide that stays is still the
 * owner's to decide.
 */
export function slideRemovals(
  plan: StoreTemplatePlan,
  keys: ReadonlySet<string>,
): Decisions {
  const items = plan.records.flatMap((record) =>
    record.items.filter((item) => item.outcome === "propose_removal"),
  );
  const removed = new Set(
    items.flatMap((item) => {
      const { kind, id } = refParts(item.ref);
      return kind === "slide" && keys.has(id) ? [id] : [];
    }),
  );
  const decisions: Record<string, "remove"> = {};
  for (const item of items) {
    const { kind, id } = refParts(item.ref);
    const slide =
      kind === "slide" ? id : kind === "widget" ? id.split(":")[0]! : null;
    if (slide !== null && removed.has(slide)) decisions[item.ref] = "remove";
  }
  return decisions;
}

/**
 * Whether every draft to publish is exactly the version this run's apply
 * made: the impact was read for those, nothing else (a draft edited since
 * the apply, or one that is not the update's).
 */
function onlyOwnDrafts(
  update: StoreTemplateUpdate,
  versions: StoreTemplateDraftsImpact["versions"],
): boolean {
  const made = new Map(
    update.drafts
      .filter((draft) => !draft.published)
      .map((draft) => [draft.recordId, draft.version]),
  );
  return (
    versions.length === made.size &&
    versions.every((entry) => made.get(entry.recordId) === entry.version)
  );
}

export async function runTemplateUpdate(
  api: UpdateRunApi,
  options: { removeSlides?: ReadonlySet<string> } = {},
): Promise<UpdateRun> {
  const stop = (error: unknown): UpdateRun => {
    if (error instanceof ApiError)
      return { kind: "review", reason: error.code };
    throw error;
  };
  let plan: StoreTemplatePlan;
  try {
    plan = await api.plan();
  } catch (error) {
    if (error instanceof ApiError && error.code === "store_template_up_to_date")
      return { kind: "upToDate" };
    return stop(error);
  }
  // A record with a draft of the customer's: applying would build on it,
  // and publishing would publish it. Theirs to review.
  if (plan.records.some((record) => record.hasUnpublishedDraft))
    return { kind: "review", reason: "drafts" };
  const decisions = slideRemovals(plan, options.removeSlides ?? new Set());
  if (missingDecisions(plan, decisions).length)
    return { kind: "review", reason: "decisions" };
  try {
    let update = await api.apply(applyRequest(plan, decisions));
    if (update.drafts.some((draft) => !draft.published)) {
      const { versions } = await api.impact(update.id);
      if (!onlyOwnDrafts(update, versions))
        return { kind: "review", reason: "store_update_draft_changed" };
      const published = await api.publish(update.id, versions);
      if (published.failed)
        return { kind: "review", reason: published.failed.error };
      update = published.update;
    }
    const copies: { updateId: string; key: string }[] = [];
    let complete = true;
    for (const entry of update.dashboards.filter((e) => e.ready)) {
      const copied = await api.copy(update.id, entry.key);
      const made = copied.dashboards.find((e) => e.key === entry.key);
      if (made?.copyId) copies.push({ updateId: update.id, key: entry.key });
      else complete = false;
    }
    return { kind: "done", copies, complete };
  } catch (error) {
    return stop(error);
  }
}

/**
 * Puts the updated copies on the screens (#879), once the owner confirmed
 * it: each swap as the update page makes it. Answers the copies swapped;
 * the first refused stops (its code), the rest stay for the update page.
 */
export async function swapCopies(
  swap: UpdateRunApi["swap"],
  copies: readonly { updateId: string; key: string }[],
): Promise<{ swapped: number; error: string | null }> {
  let swapped = 0;
  for (const copy of copies) {
    try {
      await swap(copy.updateId, copy.key);
      swapped += 1;
    } catch (error) {
      if (error instanceof ApiError) return { swapped, error: error.code };
      throw error;
    }
  }
  return { swapped, error: null };
}
