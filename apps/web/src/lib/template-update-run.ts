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
 * A template's dashboard update after a product change (#879), in two
 * steps, so nothing goes live that the owner has not seen:
 *
 * 1. prepareTemplateUpdate, on its own: plan, apply as drafts, and read
 *    what depends on the drafts (the update page's combined impact, at
 *    the versions this apply made). It stops for the update page when
 *    the plan asks a decision, or the update drafted over a draft of the
 *    customer's (a record of the plan's, or one only redrafted for its
 *    inputs).
 * 2. finishTemplateUpdate, once the owner confirmed what was prepared
 *    (the impact on live dashboards and screens): publish exactly those
 *    versions, create the updated copy, and put it on the screens.
 *
 * "Not now" runs nothing more: the drafts wait on the update page. The
 * only removals it decides are the slides the owner's change removed
 * (`removeSlides`), with their widgets.
 */
export type UpdateRun =
  /** The template's records already match: nothing to do. */
  | { kind: "upToDate" }
  /**
   * Applied as drafts, nothing published: `publish` is what the owner
   * confirms (the versions and their impact), null when the update made
   * no data drafts.
   */
  | {
      kind: "ready";
      update: StoreTemplateUpdate;
      publish: {
        versions: StoreTemplateDraftsImpact["versions"];
        impact: StoreTemplateDraftsImpact["impact"];
      } | null;
    }
  /**
   * Stopped for the update page: `decisions` when the plan asks the owner
   * something, `drafts` when a customer's draft is involved, else the error
   * code of the step that was refused.
   */
  | { kind: "review"; reason: string };

/** What finishing a prepared update did. */
export type UpdateFinish =
  { kind: "done"; swapped: boolean } | { kind: "review"; reason: string };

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
 * Whether the versions the impact was read for are exactly the drafts this
 * run's apply made (none edited since, none that is not the update's).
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

const reviewOf = (error: unknown): { kind: "review"; reason: string } => {
  if (error instanceof ApiError) return { kind: "review", reason: error.code };
  throw error;
};

/** Step 1: plan, apply as drafts and read their impact; publishes nothing. */
export async function prepareTemplateUpdate(
  api: UpdateRunApi,
  options: { removeSlides?: ReadonlySet<string> } = {},
): Promise<UpdateRun> {
  let plan: StoreTemplatePlan;
  try {
    plan = await api.plan();
  } catch (error) {
    if (error instanceof ApiError && error.code === "store_template_up_to_date")
      return { kind: "upToDate" };
    return reviewOf(error);
  }
  // A record with a draft of the customer's: theirs to review.
  if (plan.records.some((record) => record.hasUnpublishedDraft))
    return { kind: "review", reason: "drafts" };
  const decisions = slideRemovals(plan, options.removeSlides ?? new Set());
  if (missingDecisions(plan, decisions).length)
    return { kind: "review", reason: "decisions" };
  try {
    const update = await api.apply(applyRequest(plan, decisions));
    // A record only redrafted for its inputs can carry a customer's draft
    // the plan never showed.
    if (update.drafts.some((draft) => draft.overDraft))
      return { kind: "review", reason: "drafts" };
    if (!update.drafts.some((draft) => !draft.published))
      return { kind: "ready", update, publish: null };
    const { versions, impact } = await api.impact(update.id);
    if (!onlyOwnDrafts(update, versions))
      return { kind: "review", reason: "store_update_draft_changed" };
    return { kind: "ready", update, publish: { versions, impact } };
  } catch (error) {
    return reviewOf(error);
  }
}

/**
 * Step 2, after the owner confirmed `ready`: publishes exactly the
 * confirmed versions (a draft edited since stops it), creates the updated
 * copies and, when the owner may, puts them on the screens.
 */
export async function finishTemplateUpdate(
  api: UpdateRunApi,
  ready: Extract<UpdateRun, { kind: "ready" }>,
  options: { canSwap: boolean },
): Promise<UpdateFinish> {
  try {
    let update = ready.update;
    if (ready.publish) {
      const published = await api.publish(update.id, ready.publish.versions);
      if (published.failed)
        return { kind: "review", reason: published.failed.error };
      update = published.update;
    }
    let swapped = options.canSwap;
    for (const entry of update.dashboards.filter((e) => e.ready)) {
      const copied = await api.copy(update.id, entry.key);
      if (!copied.dashboards.find((e) => e.key === entry.key)?.copyId) {
        swapped = false;
        continue;
      }
      if (options.canSwap) await api.swap(update.id, entry.key);
    }
    return { kind: "done", swapped };
  } catch (error) {
    return reviewOf(error);
  }
}
