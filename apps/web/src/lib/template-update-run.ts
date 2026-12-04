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
 * read, create the updated copy, and put it on the screens when the owner
 * may. The only removals it decides are the slides the owner's change
 * removed (`removeSlides`: a product unlinked, apps merged into one
 * product), with their widgets. Anything else (a choice to make, a step
 * refused) stops the run where it is, for the update page to finish.
 */
export type UpdateRun =
  /** The template's records already match: nothing to do. */
  | { kind: "upToDate" }
  /**
   * Applied, published and copied; `swapped` when the copy is on the
   * screens now (else the update page swaps it).
   */
  | { kind: "done"; swapped: boolean }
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

/** The removal decisions for the slides `keys` and their widgets. */
export function slideRemovals(
  plan: StoreTemplatePlan,
  keys: ReadonlySet<string>,
): Decisions {
  const decisions: Record<string, "remove"> = {};
  for (const item of plan.records.flatMap((record) => record.items)) {
    if (item.outcome !== "propose_removal") continue;
    const { kind, id } = refParts(item.ref);
    const slide =
      kind === "slide" ? id : kind === "widget" ? id.split(":")[0]! : null;
    if (slide !== null && keys.has(slide)) decisions[item.ref] = "remove";
  }
  return decisions;
}

export async function runTemplateUpdate(
  api: UpdateRunApi,
  options: { canSwap: boolean; removeSlides?: ReadonlySet<string> },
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
  const decisions = slideRemovals(plan, options.removeSlides ?? new Set());
  if (missingDecisions(plan, decisions).length)
    return { kind: "review", reason: "decisions" };
  try {
    let update = await api.apply(applyRequest(plan, decisions));
    if (update.drafts.some((draft) => !draft.published)) {
      const { versions } = await api.impact(update.id);
      const published = await api.publish(update.id, versions);
      if (published.failed)
        return { kind: "review", reason: published.failed.error };
      update = published.update;
    }
    let swapped = options.canSwap;
    for (const entry of update.dashboards.filter((e) => e.ready)) {
      const copied = await api.copy(update.id, entry.key);
      const made = copied.dashboards.find((e) => e.key === entry.key);
      if (!made?.copyId) {
        swapped = false;
        continue;
      }
      if (options.canSwap) await api.swap(update.id, entry.key);
    }
    return { kind: "done", swapped };
  } catch (error) {
    return stop(error);
  }
}
