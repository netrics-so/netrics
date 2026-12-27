import { createHash } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { ConnectorRegistry } from "@netrics/connector-runtime";
import {
  preparationGraphSchema,
  semanticModelDefinitionSchema,
  storeTemplateResultSchema,
  type CreateDashboardRequest,
  type StoreTemplateApplyRequest,
  type StoreTemplateInstallList,
  type StoreTemplatePlan,
  type StoreTemplateScope,
  type StoreTemplateScopeRequest,
  type StoreTemplateDraftsImpact,
  type StoreTemplatePublishRequest,
  type StoreTemplatePublishResult,
  type StoreTemplateUpdate,
} from "@netrics/contracts";
import {
  DatasetStoreError,
  deleteDashboard,
  findDashboard,
  hasSqlstate,
  insertAuditEvent,
  retryOnSerializationFailure,
  schema,
  withWorkspace,
  type Database,
  type TableLocks,
  type Transaction,
  notDraftConnection,
  rethrowWorkspaceGone,
  resolveDataPolicy,
} from "@netrics/database";
import {
  DataProcessingError,
  DEFAULT_DATA_POLICY,
  type DataPolicy,
  type WorkspaceRole,
  type Locale,
  type PreparationGraph,
  type SemanticModelDefinition,
} from "@netrics/domain";
import {
  createDataService,
  DataServiceError,
  datasetStoreStatus,
  isDataConflict,
  isRetryableDataConflict,
} from "../data/service.js";
import { createUpdatedDashboardCopy, DashboardCopyUnfit } from "./service.js";
import { archivedDashboardName, baseDashboardName } from "./store-portfolio.js";
import { storedScope, validateScope } from "../devices/service.js";
import {
  deriveInstallCompletion,
  ensureInstallCompleted,
  type LegacyDashboardSnapshot,
} from "./store-template-legacy.js";
import {
  canonical,
  dashboardFromItems,
  dashboardItems,
  itemKindOf,
  withSlideKeys,
  modelFromItems,
  modelItems,
  normalizeDashboard,
  normalizeLegacyDashboard,
  normalizeTemplateDashboard,
  preparationFromItems,
  preparationItems,
  itemRefOfPath,
  recordKeyOf,
  UnmergeableRecord,
  type ItemRef,
  type Items,
  type NormalizedDashboard,
} from "./store-template-items.js";
import {
  classify,
  merge,
  MergeDecisionMissing,
  summarize,
  type ClassifyOptions,
  type Decision,
  type PlanItem,
  type UpdateSummary,
} from "./store-template-merge.js";
import {
  STORE_TEMPLATE_ID,
  storeTemplate,
  storeTemplateV1,
  type StoreTemplateDefinition,
  type StoreTemplateIds,
  type StoreTemplateInputs,
  type StoreTemplateRecord,
  storeTemplateInputsSchema,
} from "./store-template.js";
import {
  readStoreApps,
  STORE_SOURCE_DATASETS,
  storeSourceDatasets,
  storeTemplateSources,
  unmappedProductRow,
  type StoreIconFetcher,
} from "./store-template-service.js";
import {
  missingIconSources,
  readManualTable,
  readStoreProducts,
} from "./store-template-products.js";

/**
 * "Update available" for store-template installs (template updates, 11E):
 * the list of installs with a summary of what a newer template version
 * changes, and per install the three-way plan (original template, the
 * customer's current records, the new template) the customer reviews before
 * applying it. Status and plan are read-only: an install made before
 * versions is completed in memory. Applying an update writes the completion
 * (ensureInstallCompleted), then the data changes as drafts through the
 * data service; nothing goes live before the customer publishes them.
 */
type Actor = { workspaceId: string; callerId: string; locale: Locale };
type RecordRow = typeof schema.dataTemplateRecords.$inferSelect;
type InstallRow = typeof schema.dataTemplateInstalls.$inferSelect;
type UpdateRow = typeof schema.dataTemplateUpdates.$inferSelect;
type PreparationRow = typeof schema.dataPreparations.$inferSelect;
type ModelRow = typeof schema.dataModels.$inferSelect;
type Kind = "preparation" | "model" | "dashboard";
/** Where a plan's version 4 apps come from (withApps). */
type Identity = "fresh" | "stored" | "lenient";

function reject(code: string, status: 400 | 404 | 409): never {
  throw new DataServiceError(code, status);
}

/** Applying with conflicts or removals still undecided; lists their refs. */
export class StoreUpdateDecisionMissing extends DataServiceError {
  constructor(readonly refs: string[]) {
    super("store_update_decision_missing", 400);
  }
}

/**
 * The merged content of a record cannot be written: a reference resolves
 * to nothing, or the result is not a valid definition. Names the record and
 * the items (when known); nothing of the update is written.
 */
export class StoreUpdateUnmergeable extends DataServiceError {
  constructor(
    readonly key: string,
    readonly refs: string[],
    /** Validation issue paths in the merged record, when it failed one. */
    readonly paths: string[] = [],
  ) {
    super("store_update_unmergeable", 409);
  }
}

/**
 * The customer's dashboard changed since the update was reviewed: an item
 * it asks about has no fitting decision. Carries the fresh plan records of
 * that dashboard, to review again.
 */
export class StoreUpdateReviewChanged extends DataServiceError {
  constructor(
    readonly records: StoreTemplatePlan["records"],
    /** The decided items whose current value changed since the apply. */
    readonly refs: string[] = [],
  ) {
    super("store_update_review_changed", 409);
  }
}

/**
 * A stored decision; dashboard decisions carry a hash of the customer's
 * value they were made on (`current`), so a later edit asks again.
 */
type StoredDecision = Decision & { current?: string };
/**
 * A hash of an item's value in one state; absent items hash alike. A
 * widget's value includes its slide and position, so moving a widget the
 * customer decided on asks for review again: by design, as the decision
 * was made on the widget where it was.
 */
const valueHash = (value: unknown) =>
  createHash("sha256")
    .update(value === undefined ? "absent" : JSON.stringify(canonical(value)))
    .digest("hex");

/**
 * Screens whose fixed scope the dashboard they would move to cannot apply
 * (its shared filters changed): nothing moves. Names each screen and why.
 */
export class StoreUpdateScopeNotApplicable extends DataServiceError {
  constructor(readonly devices: { id: string; name: string; code: string }[]) {
    super("device_scope_not_applicable", 409);
  }
}

/** The data drafts an update wrote (data_template_updates.drafts). */
const storedDraftsSchema = z.array(
  z.object({
    key: z.string(),
    kind: z.enum(["preparation", "model"]),
    recordId: z.uuid(),
    version: z.number().int(),
    /**
     * The record had an unpublished draft of the customer's when the
     * update drafted over it (#879): absent in updates stored before.
     */
    overDraft: z.boolean().optional(),
  }),
);
type StoredDraft = z.infer<typeof storedDraftsSchema>[number];
/** The dashboards an update changes (data_template_updates.dashboards). */
const storedDashboardsSchema = z.array(
  z.object({
    key: z.string(),
    originalId: z.uuid(),
    copyId: z.uuid().nullable(),
    swappedAt: z.iso.datetime().nullable(),
    swappedBackAt: z.iso.datetime().nullable(),
    /** The copy's widget and slide ids → template keys (once made). */
    copyWidgetKeys: z.record(z.string(), z.string()).optional(),
    /** The new template's dashboard in comparison form (once made). */
    templateOriginal: z.unknown().optional(),
    /** The apps the copy was built from (version 4), its record's baseline. */
    templateApps: z.array(z.unknown()).optional(),
    /** The record as it was before the swap, for swapping back. */
    previousOriginal: z.unknown().optional(),
    previousWidgetKeys: z.record(z.string(), z.string()).nullable().optional(),
    previousTemplateVersion: z.number().int().optional(),
    /** The original's version the copy was made from. */
    originalVersion: z.number().int().optional(),
    /** The copy's version when it was made (edited in Studio since if not). */
    copyVersion: z.number().int().optional(),
    /** A newer update of the install replaced this one: no more swaps. */
    superseded: z.boolean().optional(),
    /** Full names before archiving, by dashboard id (#783). */
    names: z.record(z.string(), z.string()).optional(),
  }),
);
type StoredDashboard = z.infer<typeof storedDashboardsSchema>[number];
/**
 * Whether an update row's stored drafts and dashboards read (#1306): the
 * jsonb columns have no check, so a shape changed without a data migration
 * is possible. Only the list of installs asks; it leaves such an update
 * out instead of failing every install, and never shows its content.
 */
function readableUpdate(row: { drafts: unknown; dashboards: unknown }) {
  return (
    storedDraftsSchema.safeParse(row.drafts).success &&
    storedDashboardsSchema.safeParse(row.dashboards).success
  );
}
/**
 * Applies and app scope changes run one at a time, across workspaces
 * (#1322). Each is one serializable transaction of hundreds of statements
 * (a second or more on a busy database), and those of different workspaces
 * read and write the same small relations, so SSI cancelled all but one
 * of those that ran together, round after round, until a request's retry
 * budget (8 s) ran out: an apply with no concurrent change of its own
 * answered 409 version_conflict. Measured locally: four applies at once,
 * retries off, all four cancelled; 32 in rounds of four took 383 s with
 * only a longer retry budget, 274 s with this lock.
 *
 * The lock is SHARE UPDATE EXCLUSIVE on data_template_updates, taken
 * before the snapshot (a lock taken after it leaves the waiter's snapshot
 * older than the holder's commit). It conflicts with itself (and
 * VACUUM/ANALYZE of that table), not with reads or writes, and not with
 * the install lock (INSTALL_LOCK): a running install never stalls another
 * workspace's apply (#604), and installs never queue behind applies.
 * Taken first, before any other lock, so it adds no deadlock. A wait past
 * its timeout answers 409 version_conflict, as an install's does.
 *
 * It is one lock for every workspace, so it is never held across a wait
 * that another workspace's work could not end (applyUnderLock): an apply
 * first waits for its own install's lock outside it, and holding it, takes
 * the install's lock only if it is free and waits for any other lock at
 * most APPLY_INNER_LOCK_TIMEOUT_MS, else gives the lock back and queues
 * again. Lock order: (install lock, waited for and let go), APPLY_LOCK,
 * the install's lock (tried), then rows. Capacity is global, a deliberate
 * choice: applies run one at a time across workspaces, so a burst of
 * applies longer than the 60 s timeout in total (about seven of 8.5 s
 * each on a busy database) answers 409 for the last of them.
 */
const APPLY_LOCK = {
  tables: [schema.dataTemplateUpdates],
  mode: "share update exclusive",
  timeoutMs: 60_000,
} satisfies TableLocks;
/**
 * The retries of an apply or a scope change: an install of another
 * workspace still runs beside it and SSI may cancel either. Longer than a
 * request's default budget, since one attempt takes seconds under load.
 * The budget only stops new attempts: one that starts near its end may
 * still wait up to APPLY_LOCK's 60 s and then run, so the worst case for
 * a request is about 30 s + 60 s + one attempt before it answers.
 */
const APPLY_RETRY = { attempts: 30, budgetMs: 30_000 } as const;
/**
 * The longest an apply holding APPLY_LOCK waits for any lock of its own
 * workspace (a row another request holds) before it gives APPLY_LOCK back
 * and queues again.
 */
const APPLY_INNER_LOCK_TIMEOUT_MS = 5_000;
/**
 * An apply holding APPLY_LOCK found its install's lock taken, or waited
 * past APPLY_INNER_LOCK_TIMEOUT_MS for a lock: retried (APPLY_RETRY), and
 * 409 version_conflict once the retries run out.
 */
class InstallBusy extends Error {
  constructor() {
    super("store_template_install_busy");
  }
}
/** Told by the list of installs when an update row does not read. */
type OnUnreadable = () => void;

/**
 * A publish-all step refused after its publish (#783): thrown inside the
 * step's transaction so it rolls back, and answered as the step's result
 * outside it.
 */
class StepRefused<T> extends Error {
  constructor(readonly step: T) {
    super("store_update_step_refused");
  }
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

/** `value` with each image id of `replaced` swapped for its replacement. */
function withIcons(
  value: unknown,
  replaced: ReadonlyMap<string, string | null>,
): unknown {
  if (!replaced.size) return value;
  if (typeof value === "string")
    return replaced.has(value) ? replaced.get(value) : value;
  if (Array.isArray(value))
    return value.map((entry) => withIcons(entry, replaced));
  if (value !== null && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        key,
        withIcons(entry, replaced),
      ]),
    );
  return value;
}

/** A record's original in any of its stored shapes. */
type Original =
  | { graph: PreparationGraph }
  | { definition: SemanticModelDefinition }
  /** New installs; `widgetKeys` (reading order) since template updates. */
  | {
      request: CreateDashboardRequest;
      widgetKeys?: string[];
      /** Version 4: the slides' keys in position order. */
      slideKeys?: string[];
      /** Version 4: the apps the slides were built from (builtApps). */
      apps?: unknown[];
    }
  /** Installs made before versions: the dashboard rows at migration time. */
  | { legacySnapshot: LegacyDashboardSnapshot }
  /** Already in comparison form (symbolic references). */
  | { normalized: NormalizedDashboard };

class BaselineUnavailable extends Error {}

/** An app scope the customer chose for an install (scope change). */
interface ScopeChoice {
  connections: string[];
  appScope?: { connectionId: string; appId: string } | null;
}
const appKeyOf = (app: { connectionId: string; appId: string }) =>
  app.connectionId + ":" + app.appId;

interface RecordPlan {
  key: string;
  kind: Kind;
  recordId: string | null;
  name: string;
  version: number | null;
  hasUnpublishedDraft: boolean;
  items: PlanItem[];
}
interface ComputedPlan {
  install: InstallRow;
  records: RecordPlan[];
  summary: UpdateSummary;
  basis: string;
  /** What applying the plan builds from. */
  inputs: StoreTemplateInputs;
  /** Every key the install knows → its record id (detached ones too). */
  ids: StoreTemplateIds;
  rows: RecordRow[];
  next: Map<string, StoreTemplateRecord>;
  original: Items;
  current: Items;
  upcoming: Items;
  preparations: Map<string, PreparationRow>;
  models: Map<string, ModelRow>;
  /** Template record and dataset ids → keys (new records as `new:<key>`). */
  idsToKeys: Map<string, string>;
  /** Per dashboard key: the widget and slide keys its current state used. */
  dashboardKeys: Map<string, Record<string, string>>;
  classifyOptions: ClassifyOptions;
  /** Scope change: detached keys the new scope builds again, by state. */
  reattached: string[];
  /**
   * Preparation and model keys whose record was deleted since (#671), live
   * or detached: dropped from the install, and built anew where the
   * template builds them.
   */
  replaced: string[];
}

const isUpdateAvailable = (
  install: InstallRow,
  records: RecordRow[],
  latest: number,
) =>
  install.templateVersion < latest ||
  records.some(
    (record) =>
      record.detachedAt === null &&
      record.kind !== "dataset" &&
      record.templateVersion < latest,
  );

/**
 * The template version an update starts from (#783): the oldest version
 * among the records the plan changes. Applying an update raises the
 * install's own version at once, while its dashboard follows only when the
 * updated copy is swapped in, so the install's version alone would read
 * "5 → 5" during and after an update that is not on the screens yet. A
 * record the plan leaves alone (a dashboard a data-only update never
 * touched) keeps its older version without being part of the update.
 */
const builtFrom = (
  install: Pick<InstallRow, "templateVersion">,
  rows: readonly Pick<RecordRow, "key" | "detachedAt" | "templateVersion">[],
  records: readonly RecordPlan[],
) => {
  const changed = new Set(
    records
      .filter((record) => changesAnything([record]))
      .map((record) => record.key),
  );
  // Versions start at 1 (data_template_updates_versions); a record marked
  // older than that is read as version 1.
  return Math.max(
    1,
    Math.min(
      install.templateVersion,
      ...rows
        .filter((row) => row.detachedAt === null && changed.has(row.key))
        .map((row) => row.templateVersion),
    ),
  );
};

/**
 * Whether applying a plan changes anything. classify never lists unchanged
 * items, but it lists the customer's own changes, which an apply keeps as
 * they are: a plan of only those (a record left at an older version because
 * the update did not touch it) is nothing to offer.
 */
const changesAnything = (records: readonly RecordPlan[]) =>
  records.some((record) =>
    record.items.some((item) => item.outcome !== "customer"),
  );

/** Plan records as the API shows them (classify never lists unchanged items). */
const planRecords = (records: RecordPlan[]): StoreTemplatePlan["records"] =>
  records.map(({ version: _version, items, ...record }) => ({
    ...record,
    items: items as StoreTemplatePlan["records"][number]["items"],
  }));

/** The item reference of a dashboard widget key (`widget:<name>`, `custom:<id>`). */
const dashboardWidgetRef = (key: string, widgetKey: string) =>
  `${key}#widget:${widgetKey.startsWith("widget:") ? widgetKey.slice("widget:".length) : widgetKey}`;

/**
 * Another template the update engine plans, merges and applies like the
 * App Portfolio (the Developer Portfolio, #876): its id, how its stored
 * inputs parse, the source datasets a newer version reads and the items
 * its per-item slides are built from (`inputs.apps`, from version 1), read
 * with whatever else it reads fresh for a plan (readItems). It
 * has no app scope, no icons and no installs made before versions.
 */
export interface TemplateFamily {
  id: string;
  parseInputs(value: unknown): StoreTemplateInputs;
  /** Reads an install's stored result (throws a ZodError when it does not). */
  parseResult(value: unknown): unknown;
  withSourceDatasets(
    tx: Transaction,
    workspaceId: string,
    inputs: StoreTemplateInputs,
    register: boolean,
  ): Promise<StoreTemplateInputs>;
  readItems(
    tx: Transaction,
    workspaceId: string,
    install: InstallRow,
    inputs: StoreTemplateInputs,
  ): Promise<StoreTemplateInputs>;
}

export function createStoreTemplateUpdateService(deps: {
  db: Database;
  registry: ConnectorRegistry;
  now?: () => Date;
  policy?: DataPolicy;
  /** The newest template; tests pass other versions. */
  template?: StoreTemplateDefinition;
  /** Fetches missing app icons before a plan or an apply (version 4). */
  fetchIcons?: StoreIconFetcher;
  /** Another template than the App Portfolio (with its `template`). */
  family?: TemplateFamily;
}) {
  const template = deps.template ?? storeTemplate,
    now = deps.now ?? (() => new Date()),
    policy = deps.policy ?? DEFAULT_DATA_POLICY,
    family = deps.family,
    templateId = family?.id ?? STORE_TEMPLATE_ID,
    // The version from which slides are built from `inputs.apps`.
    itemsSince = family ? 1 : 4,
    parseInputs = (value: unknown) =>
      family
        ? family.parseInputs(value)
        : (storeTemplateInputsSchema.parse(value) as StoreTemplateInputs);
  /**
   * Whether an install's own stored inputs and result read (#1495): the
   * jsonb columns have no check. Only the list of installs asks, as it
   * does of update rows (readableUpdate).
   */
  function readableInstall(install: {
    inputs: unknown;
    result: unknown;
  }): boolean {
    try {
      if (install.inputs !== null) parseInputs(install.inputs);
      if (family) family.parseResult(install.result);
      else storeTemplateResultSchema.parse(install.result);
      return true;
    } catch (error) {
      rethrowWorkspaceGone(error);
      if (error instanceof z.ZodError) return false;
      throw error;
    }
  }

  async function installRow(
    tx: Transaction,
    workspaceId: string,
    requestId: string,
  ): Promise<InstallRow | undefined> {
    const [install] = await tx
      .select()
      .from(schema.dataTemplateInstalls)
      .where(
        and(
          eq(schema.dataTemplateInstalls.workspaceId, workspaceId),
          eq(schema.dataTemplateInstalls.requestId, requestId),
          eq(schema.dataTemplateInstalls.templateId, templateId),
        ),
      );
    return install;
  }
  function recordRows(tx: Transaction, workspaceId: string, requestId: string) {
    return tx
      .select()
      .from(schema.dataTemplateRecords)
      .where(
        and(
          eq(schema.dataTemplateRecords.workspaceId, workspaceId),
          eq(schema.dataTemplateRecords.requestId, requestId),
        ),
      )
      .orderBy(asc(schema.dataTemplateRecords.key));
  }

  /**
   * The inputs with the apps version 4 builds its slides from: read now
   * from the product identity ("fresh"; "lenient" keeps the given apps when
   * the identity cannot be read), or as stored ("stored": what an applied
   * update was reviewed with). Templates before version 4 have no apps.
   */
  async function withApps(
    tx: Transaction,
    workspaceId: string,
    requestId: string,
    inputs: StoreTemplateInputs,
    identity: Identity,
  ): Promise<StoreTemplateInputs> {
    if (template.version < itemsSince) return inputs;
    if (identity === "stored")
      return family
        ? inputs
        : withCurrentIcons(tx, workspaceId, requestId, inputs);
    const install = await installRow(tx, workspaceId, requestId);
    if (!install) return inputs;
    try {
      if (family)
        return await family.readItems(tx, workspaceId, install, inputs);
      const apps = await readStoreApps(
        tx,
        workspaceId,
        requestId,
        {
          result: storeTemplateResultSchema.parse(install.result),
          connections: inputs.connections,
          fixedProduct: inputs.fixedProduct,
        },
        now(),
        policy,
      );
      return { ...inputs, apps };
    } catch (error) {
      if (identity === "lenient" && error instanceof DataServiceError)
        return inputs;
      throw error;
    }
  }

  /**
   * Whether an install may have an update to offer: a newer version than
   * some of its records, or (version 4) apps whose identity changed since
   * it was built (an app added or removed, paid or free, icon, website,
   * name). Whether the plan changes anything decides.
   */
  async function updateCandidate(
    tx: Transaction,
    workspaceId: string,
    requestId: string,
    install: InstallRow,
    rows: RecordRow[],
    /**
     * "fresh": a plan or an apply the customer asked for fails when the
     * items cannot be read (over the row limit: 413 `data_source_row_limit`,
     * #913), never "up to date"; "lenient": the list of installs keeps the
     * stored items then.
     */
    identity: "fresh" | "lenient",
  ): Promise<boolean> {
    if (isUpdateAvailable(install, rows, template.version)) return true;
    if (template.version < itemsSince) return false;
    let inputs: StoreTemplateInputs;
    try {
      inputs = parseInputs(install.inputs);
    } catch (error) {
      rethrowWorkspaceGone(error);
      return false;
    }
    const fresh = await withApps(tx, workspaceId, requestId, inputs, identity);
    if (!same(builtApps(rows) ?? inputs.apps ?? [], fresh.apps ?? []))
      return true;
    // Another template's other fresh inputs (the Developer Portfolio's
    // default links): a change rebuilds its records, which the plan shows.
    const { apps: _stored, ...stored } = inputs,
      { apps: _fresh, ...current } = fresh;
    return family !== undefined && !same(stored, current);
  }

  /**
   * The apps the active dashboard's slides were built from (its record's
   * original), not the install's inputs: an applied update stores its apps
   * in the inputs at once, but the dashboard on screens keeps the old
   * slides until its copy is swapped in, and again after a swap back or
   * when the update is closed unswapped. Undefined before version 4.
   */
  function builtApps(rows: RecordRow[]): unknown[] | undefined {
    const dashboard = rows.find(
      (row) => row.kind === "dashboard" && row.detachedAt === null,
    );
    const apps = (dashboard?.original as { apps?: unknown } | null)?.apps;
    return Array.isArray(apps) ? apps : undefined;
  }

  /**
   * The stored apps with icons that still exist: the daily icon refresh
   * replaces a changed icon with a new image (and removes the old one)
   * wherever dashboards show it, not in the stored inputs. An icon gone
   * since is the product's current one (none if it has none now).
   */
  async function withCurrentIcons(
    tx: Transaction,
    workspaceId: string,
    requestId: string,
    inputs: StoreTemplateInputs,
  ): Promise<StoreTemplateInputs> {
    const replaced = await iconReplacements(
      tx,
      workspaceId,
      requestId,
      inputs.apps,
      inputs,
    );
    if (!replaced.size) return inputs;
    return {
      ...inputs,
      apps: inputs.apps!.map((app) =>
        app.icon && replaced.has(app.icon)
          ? { ...app, icon: replaced.get(app.icon)! }
          : app,
      ),
    };
  }

  /**
   * The icons of `apps` gone from the workspace's images since → the
   * product's current icon (null: none now). Applied to the apps an update
   * builds from (withCurrentIcons) and to the active dashboard's baseline
   * alike, so a refreshed logo is never a change of either side. The daily
   * refresh moves a baseline to its icon's successor of the same resource
   * itself (replaceImageReferences, #734); here only baselines whose icon
   * was replaced before that are read as the product's current icon.
   */
  async function iconReplacements(
    tx: Transaction,
    workspaceId: string,
    requestId: string,
    apps: readonly { productId: string; icon: string | null }[] | undefined,
    inputs: StoreTemplateInputs,
  ): Promise<Map<string, string | null>> {
    const ids = [
      ...new Set((apps ?? []).flatMap((app) => (app.icon ? [app.icon] : []))),
    ];
    if (!ids.length) return new Map();
    const existing = new Set(
      (
        await tx
          .select({ id: schema.workspaceImages.id })
          .from(schema.workspaceImages)
          .where(
            and(
              eq(schema.workspaceImages.workspaceId, workspaceId),
              inArray(schema.workspaceImages.id, ids),
            ),
          )
      ).map((row) => row.id),
    );
    if (ids.every((id) => existing.has(id))) return new Map();
    const current = new Map(
      (
        (await withApps(tx, workspaceId, requestId, inputs, "lenient")).apps ??
        []
      ).map((app) => [app.productId, app.icon]),
    );
    return new Map(
      (apps ?? []).flatMap((app) =>
        app.icon && !existing.has(app.icon)
          ? [[app.icon, current.get(app.productId) ?? null] as const]
          : [],
      ),
    );
  }

  /**
   * Fetches the icons the install's apps lack (version 4), before a plan
   * or an apply reads them: app slides get their logo without "Use app
   * icon". Best effort; outside the plan's transaction.
   */
  async function prefetchIcons(
    actor: Actor,
    requestId: string,
    /** A scope change: the apps of the chosen scope, not the stored one. */
    choice?: ScopeChoice,
  ) {
    if (!deps.fetchIcons || family || template.version < 4) return;
    try {
      const sources = await withWorkspace(
        deps.db,
        { workspaceId: actor.workspaceId, userId: actor.callerId },
        async (tx) => {
          const install = await installRow(tx, actor.workspaceId, requestId);
          if (!install) return [];
          // What the plan builds from: the chosen connections and app
          // scope (read-only, nothing registered), else the stored ones.
          const inputs = choice
            ? await scopeInputs(tx, actor.workspaceId, requestId, choice, false)
            : (install.inputs as StoreTemplateInputs | null);
          if (!inputs || inputs.fixedProduct) return [];
          return missingIconSources(
            (
              await readStoreProducts(
                tx,
                actor.workspaceId,
                requestId,
                now(),
                policy,
                {
                  result: storeTemplateResultSchema.parse(install.result),
                  connections: inputs.connections,
                },
              )
            ).products,
          );
        },
      );
      if (sources.length) await deps.fetchIcons(actor, sources);
    } catch (caught) {
      rethrowWorkspaceGone(caught);
      // No icon: the slide has no logo.
    }
  }

  /**
   * The install's inputs with every source dataset the template reads: a
   * newer version can read datasets an install made before did not (version
   * 2: Google Play rating reports and report availability). Missing ones are
   * registered with `register`, otherwise their id or a `pending:`
   * placeholder; a connection that no longer exists is left as it is.
   */
  async function withSourceDatasets(
    tx: Transaction,
    workspaceId: string,
    inputs: StoreTemplateInputs,
    register: boolean,
  ): Promise<StoreTemplateInputs> {
    if (family)
      return family.withSourceDatasets(tx, workspaceId, inputs, register);
    const lacking = inputs.connections.filter((connection) =>
      STORE_SOURCE_DATASETS[connection.connectorId].some(
        (key) => connection.datasets[key] === undefined,
      ),
    );
    if (!lacking.length) return inputs;
    const existing = new Set(
      (
        await tx
          .select({ id: schema.connections.id })
          .from(schema.connections)
          .where(
            and(
              eq(schema.connections.workspaceId, workspaceId),
              notDraftConnection(),
              inArray(
                schema.connections.id,
                lacking.map((connection) => connection.id),
              ),
            ),
          )
      ).map((row) => row.id),
    );
    const connections = [];
    for (const connection of inputs.connections) {
      const missing = STORE_SOURCE_DATASETS[connection.connectorId].filter(
        (key) => connection.datasets[key] === undefined,
      );
      connections.push(
        missing.length && existing.has(connection.id)
          ? {
              ...connection,
              datasets: {
                ...connection.datasets,
                ...(await storeSourceDatasets(
                  tx,
                  {
                    registry: deps.registry,
                    policy: deps.policy ?? DEFAULT_DATA_POLICY,
                  },
                  workspaceId,
                  connection,
                  { register },
                  missing,
                )),
              },
            }
          : connection,
      );
    }
    return { ...inputs, connections };
  }

  /**
   * The three-way plan of one install against `template`; null when its
   * baseline cannot be read (store_template_baseline_unavailable).
   */
  async function computePlan(
    tx: Transaction,
    workspaceId: string,
    requestId: string,
    /**
     * A change of the install's app scope: the plan builds the same version
     * from these inputs instead of the stored ones (scopeInputs).
     */
    scope?: { inputs: StoreTemplateInputs },
    /** Register source datasets the stored inputs lack (applying). */
    register = false,
    /** Which apps the plan builds version 4's slides from (withApps). */
    identity: Identity = "fresh",
  ): Promise<ComputedPlan | null> {
    // Read-only: an install made before versions is completed in memory
    // (keys renamed, inputs derived); applying an update writes it.
    const completion = await deriveInstallCompletion(
      tx,
      workspaceId,
      requestId,
      family ? { parse: parseInputs } : {},
    );
    if (!completion.ok) return null;
    const install = (await installRow(tx, workspaceId, requestId))!;
    const inputs = await withApps(
      tx,
      workspaceId,
      requestId,
      scope?.inputs ??
        (await withSourceDatasets(
          tx,
          workspaceId,
          completion.inputs,
          register,
        )),
      // A scope change always builds from the chosen connections' apps,
      // and still works when their identity cannot be read (over the row
      // limit, say): the apps then stay as they were built.
      scope ? "lenient" : identity,
    );
    let rows = (await recordRows(tx, workspaceId, requestId)).map((row) => {
      if (!completion.pending) return row;
      const key = completion.keys[row.key] ?? row.key;
      return {
        ...row,
        key,
        widgetKeys:
          key === "dashboard:portfolio"
            ? completion.widgetKeys
            : row.widgetKeys,
      };
    });
    const reattached: string[] = [],
      replaced: string[] = [];
    // Preparations and models deleted since (#671), tracked or detached:
    // their keys are built anew where the template builds them, so nothing
    // the update writes reads a record that no longer exists.
    const exists = new Set<string>();
    for (const [table, kind] of [
      [schema.dataPreparations, "preparation"],
      [schema.dataModels, "model"],
    ] as const) {
      const ids = rows
        .filter((row) => row.kind === kind)
        .map((row) => row.recordId);
      if (ids.length)
        for (const found of await tx
          .select({ id: table.id })
          .from(table)
          .where(
            and(eq(table.workspaceId, workspaceId), inArray(table.id, ids)),
          ))
          exists.add(found.id);
    }
    const deleted = (row: RecordRow) =>
      (row.kind === "preparation" || row.kind === "model") &&
      !exists.has(row.recordId);
    if (scope) {
      // A connection added back: the records detached when it was removed
      // are the install's again, as the customer left them.
      const keys = new Set(template.keys(inputs));
      for (const row of rows)
        if (
          row.detachedAt !== null &&
          keys.has(row.key) &&
          (row.kind === "preparation" || row.kind === "model") &&
          !deleted(row)
        )
          reattached.push(row.key);
      rows = rows.map((row) =>
        reattached.includes(row.key) ? { ...row, detachedAt: null } : row,
      );
    }
    for (const row of rows) if (deleted(row)) replaced.push(row.key);
    rows = rows.filter((row) => !deleted(row));
    // Icons of the active dashboard's baseline the refresh replaced since:
    // read as the current ones, like the apps the update builds from.
    const baselineIcons = await iconReplacements(
      tx,
      workspaceId,
      requestId,
      builtApps(rows) as StoreTemplateInputs["apps"],
      inputs,
    );
    const live = rows.filter(
      (row) => row.detachedAt === null && row.kind !== "dataset",
    );

    // Every id the install knows, plus a placeholder for each record the new
    // version adds, so dependants of new records can be built.
    const ids = Object.fromEntries(
      rows.map((row) => [row.key, row.recordId]),
    ) as StoreTemplateIds;
    const nextIds = { ...ids } as StoreTemplateIds;
    const next = new Map<string, StoreTemplateRecord>();
    for (const key of template.keys(inputs)) {
      if (!nextIds[key]) nextIds[key] = `new:${key}`;
      next.set(key, template.build(key, inputs, nextIds));
    }
    const idsToKeys = new Map<string, string>(
      Object.entries(nextIds).map(([key, id]) => [id, key]),
    );

    // The customer's current rows (the draft where one exists).
    const recordIds = (kind: Kind) =>
      live.filter((row) => row.kind === kind).map((row) => row.recordId);
    const preparations = new Map(
      (recordIds("preparation").length
        ? await tx
            .select()
            .from(schema.dataPreparations)
            .where(
              and(
                eq(schema.dataPreparations.workspaceId, workspaceId),
                inArray(schema.dataPreparations.id, recordIds("preparation")),
              ),
            )
        : []
      ).map((row) => [row.id, row]),
    );
    const models = new Map(
      (recordIds("model").length
        ? await tx
            .select()
            .from(schema.dataModels)
            .where(
              and(
                eq(schema.dataModels.workspaceId, workspaceId),
                inArray(schema.dataModels.id, recordIds("model")),
              ),
            )
        : []
      ).map((row) => [row.id, row]),
    );

    const nextItems = (record: StoreTemplateRecord): Items =>
      record.kind === "preparation"
        ? preparationItems(record.key, record.graph, idsToKeys)
        : record.kind === "model"
          ? modelItems(record.key, record.definition, idsToKeys)
          : dashboardItems(
              record.key,
              normalizeTemplateDashboard(
                record.request,
                record.widgetKeys,
                idsToKeys,
                record.slideKeys,
              ),
            );
    /** The dashboard version 1 builds for these inputs, as items. */
    const v1Dashboard = (key: string): Items => {
      const record = storeTemplateV1.build(key, inputs, ids);
      if (record.kind !== "dashboard") throw new BaselineUnavailable();
      return nextItems(record);
    };
    /**
     * A dashboard's widget and slide keys; installs keyed before slides were
     * get the first slides by position, as many as its original has.
     */
    const templateKeys = (
      row: RecordRow,
      slides: readonly object[],
      originals: Items,
    ) =>
      withSlideKeys(
        (row.widgetKeys ?? {}) as Record<string, string>,
        slides,
        [...originals.keys()].filter(
          (ref) =>
            itemKindOf(ref) === "slide" && !ref.includes("#slide:custom:"),
        ).length,
      );
    const originalItems = (row: RecordRow): Items => {
      const original = (
        row.kind === "dashboard"
          ? withIcons(row.original, baselineIcons)
          : row.original
      ) as Original | null;
      if (original && "graph" in original && row.kind === "preparation")
        return preparationItems(row.key, original.graph, idsToKeys);
      if (original && "definition" in original && row.kind === "model")
        return modelItems(row.key, original.definition, idsToKeys);
      if (row.kind !== "dashboard" || !original)
        throw new BaselineUnavailable();
      if ("normalized" in original)
        return dashboardItems(row.key, original.normalized);
      if ("request" in original) {
        let keys = original.widgetKeys;
        if (!Array.isArray(keys)) {
          // Installs between template versions and template updates stored
          // no key order; they were all made by version 1.
          if (row.templateVersion !== 1) throw new BaselineUnavailable();
          const built = storeTemplateV1.build(row.key, inputs, ids);
          if (built.kind !== "dashboard") throw new BaselineUnavailable();
          keys = built.widgetKeys;
        }
        return dashboardItems(
          row.key,
          normalizeTemplateDashboard(
            original.request,
            keys,
            idsToKeys,
            original.slideKeys,
          ),
        );
      }
      if ("legacySnapshot" in original) {
        // The dashboard at migration time is the original of every template
        // part still on it. A template part the customer had already
        // deleted keeps version 1's content (a customer deletion, not a
        // template addition); what the customer had added is theirs, not
        // the template's.
        const v1 = v1Dashboard(row.key);
        const snapshot = dashboardItems(
          row.key,
          normalizeLegacyDashboard(
            original.legacySnapshot,
            templateKeys(row, original.legacySnapshot.slides, v1),
            idsToKeys,
          ),
        );
        const items: Items = new Map();
        for (const [ref, value] of v1)
          items.set(ref, snapshot.has(ref) ? snapshot.get(ref) : value);
        return items;
      }
      throw new BaselineUnavailable();
    };

    const original: Items = new Map(),
      current: Items = new Map(),
      upcoming: Items = new Map();
    const add = (target: Items, items: Items) => {
      for (const [ref, value] of items) target.set(ref, value);
    };
    const plans: RecordPlan[] = [];
    const seen = new Set<string>();
    const dashboardKeys = new Map<string, Record<string, string>>();
    for (const row of live) {
      const kind = row.kind as Kind;
      let name: string,
        version: number,
        draft = false,
        currentItems: Items,
        recordOriginal: Items | undefined;
      if (kind === "preparation") {
        const prep = preparations.get(row.recordId);
        if (!prep) continue;
        name = prep.name;
        version = prep.version;
        draft =
          prep.publishedVersion === null ||
          prep.version > prep.publishedVersion;
        currentItems = preparationItems(
          row.key,
          prep.graph as PreparationGraph,
          idsToKeys,
        );
      } else if (kind === "model") {
        const model = models.get(row.recordId);
        if (!model) continue;
        name = model.name;
        version = model.version;
        draft =
          model.publishedVersion === null ||
          model.version > model.publishedVersion;
        currentItems = modelItems(
          row.key,
          model.definition as SemanticModelDefinition,
          idsToKeys,
        );
      } else {
        const dashboard = await findDashboard(tx, workspaceId, row.recordId);
        if (!dashboard) continue;
        name = dashboard.name;
        version = dashboard.version;
        recordOriginal = originalItems(row);
        const keys = templateKeys(row, dashboard.slides, recordOriginal);
        dashboardKeys.set(row.key, keys);
        currentItems = dashboardItems(
          row.key,
          normalizeDashboard(dashboard, keys, idsToKeys),
        );
      }
      seen.add(row.key);
      add(original, recordOriginal ?? originalItems(row));
      add(current, currentItems);
      const built = next.get(row.key);
      if (built) add(upcoming, nextItems(built));
      plans.push({
        key: row.key,
        kind,
        recordId: row.recordId,
        name,
        version,
        hasUnpublishedDraft: draft,
        items: [],
      });
    }
    for (const [key, record] of next) {
      if (seen.has(key) || ids[key]) continue;
      add(upcoming, nextItems(record));
      plans.push({
        key,
        kind: record.kind,
        recordId: null,
        name: record.name,
        version: null,
        hasUnpublishedDraft: false,
        items: [],
      });
    }

    // By key, whatever keys the rows were stored under (baseline renames).
    plans.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    const classifyOptions = { proposeRemovedConnections: scope !== undefined };
    const plan = classify(original, current, upcoming, classifyOptions);
    const byRecord = new Map<string, PlanItem[]>();
    for (const item of plan) {
      const key = recordKeyOf(item.ref);
      byRecord.set(key, [...(byRecord.get(key) ?? []), item]);
    }
    for (const record of plans) record.items = byRecord.get(record.key) ?? [];
    // The install's newest update: an apply that changes no record (a
    // dashboard-only update of the same version) still changes the basis,
    // so the same plan applied twice is stale.
    const [newest] = await tx
      .select({ id: schema.dataTemplateUpdates.id })
      .from(schema.dataTemplateUpdates)
      .where(
        and(
          eq(schema.dataTemplateUpdates.workspaceId, workspaceId),
          eq(schema.dataTemplateUpdates.requestId, requestId),
        ),
      )
      .orderBy(desc(schema.dataTemplateUpdates.createdAt))
      .limit(1);
    const basis = createHash("sha256")
      .update(
        JSON.stringify([
          // A scope plan is never the basis of an update, nor the reverse.
          scope ? "scope" : "update",
          newest?.id ?? null,
          template.version,
          install.templateVersion,
          // The inputs the next version is built from (apps, scope, name).
          createHash("sha256")
            .update(JSON.stringify(canonical(inputs)))
            .digest("hex"),
          ...plans
            .map((record) => [record.key, record.recordId, record.version])
            .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
        ]),
      )
      .digest("hex");
    return {
      install,
      records: plans,
      summary: summarize(original, upcoming, plan),
      basis,
      inputs,
      ids,
      rows,
      next,
      original,
      current,
      upcoming,
      preparations,
      models,
      idsToKeys,
      dashboardKeys,
      classifyOptions,
      reattached,
      replaced,
    };
  }

  async function planOrUnavailable(
    tx: Transaction,
    workspaceId: string,
    requestId: string,
    scope?: { inputs: StoreTemplateInputs },
    register = false,
    identity: Identity = "fresh",
  ) {
    try {
      return await computePlan(
        tx,
        workspaceId,
        requestId,
        scope,
        register,
        identity,
      );
    } catch (error) {
      if (error instanceof BaselineUnavailable) return null;
      throw error;
    }
  }

  /**
   * Whether an install has a template update to offer: a newer version
   * than some of its records, whose plan changes something (or cannot be
   * read, which the install then reports).
   */
  async function updateToOffer(
    tx: Transaction,
    workspaceId: string,
    requestId: string,
    install: InstallRow,
    rows: RecordRow[],
  ): Promise<boolean> {
    // A newer version only: a scope change builds from the apps' current
    // identity itself, so changed app identity never holds it up.
    if (!isUpdateAvailable(install, rows, template.version)) return false;
    const computed = await planOrUnavailable(tx, workspaceId, requestId);
    return computed === null || changesAnything(computed.records);
  }

  /**
   * The install's open update (none closed it yet), as the API shows it. An
   * update without dashboards is done once its drafts are published (a swap
   * closes one with dashboards): it is closed then (#626), so it is the
   * install's last update, the next version's review is not hidden behind
   * it, and a later publish of its inputs never reopens it.
   */
  async function openUpdateOf(
    tx: Transaction,
    workspaceId: string,
    requestId: string,
    /** The list of installs: an unreadable update is told, not thrown. */
    onUnreadable?: OnUnreadable,
  ): Promise<StoreTemplateUpdate | null> {
    const [row] = await tx
      .select()
      .from(schema.dataTemplateUpdates)
      .where(
        and(
          eq(schema.dataTemplateUpdates.workspaceId, workspaceId),
          eq(schema.dataTemplateUpdates.requestId, requestId),
          isNull(schema.dataTemplateUpdates.closedAt),
        ),
      );
    if (!row) return null;
    if (onUnreadable && !readableUpdate(row)) {
      onUnreadable();
      return null;
    }
    const view = await updateView(tx, workspaceId, row);
    if (
      view.dashboards.length > 0 ||
      !view.drafts.every((draft) => draft.published)
    )
      return view;
    await tx
      .update(schema.dataTemplateUpdates)
      .set({ closedAt: now() })
      .where(
        and(
          eq(schema.dataTemplateUpdates.workspaceId, workspaceId),
          eq(schema.dataTemplateUpdates.id, row.id),
          isNull(schema.dataTemplateUpdates.closedAt),
        ),
      );
    return null;
  }
  /**
   * The install's newest update, open or closed: what a swap back (or a
   * swap again after one) acts on once the update closed.
   */
  async function lastUpdateOf(
    tx: Transaction,
    workspaceId: string,
    requestId: string,
    /** The list of installs: an unreadable update is told, not thrown. */
    onUnreadable?: OnUnreadable,
  ): Promise<StoreTemplateUpdate | null> {
    const [row] = await tx
      .select()
      .from(schema.dataTemplateUpdates)
      .where(
        and(
          eq(schema.dataTemplateUpdates.workspaceId, workspaceId),
          eq(schema.dataTemplateUpdates.requestId, requestId),
        ),
      )
      .orderBy(
        sql`${schema.dataTemplateUpdates.closedAt} is not null`,
        desc(schema.dataTemplateUpdates.createdAt),
        desc(schema.dataTemplateUpdates.closedAt),
      )
      .limit(1);
    if (!row) return null;
    if (onUnreadable && !readableUpdate(row)) {
      onUnreadable();
      return null;
    }
    return updateView(tx, workspaceId, row);
  }
  /**
   * Whether a published preparation version or model release reads, for
   * every preparation this update drafted that it pins (directly or through
   * the preparations it reads), the update's version or a later one. Only
   * the update's own versions count: publishing an input again later, for
   * whatever reason, leaves what was published after the update's version
   * of it done (#626).
   */
  async function readsUpdateInputs(
    tx: Transaction,
    workspaceId: string,
    kind: "preparation" | "model",
    id: string,
    version: number,
    /** The update's preparation drafts: id → the version it drafted. */
    drafted: ReadonlyMap<string, number>,
  ): Promise<boolean> {
    const [publication] =
      kind === "preparation"
        ? await tx
            .select({
              dependencies: schema.dataPreparationVersions.dependencies,
            })
            .from(schema.dataPreparationVersions)
            .where(
              and(
                eq(schema.dataPreparationVersions.workspaceId, workspaceId),
                eq(schema.dataPreparationVersions.preparationId, id),
                eq(schema.dataPreparationVersions.version, version),
              ),
            )
        : await tx
            .select({ dependencies: schema.dataModelReleases.dependencies })
            .from(schema.dataModelReleases)
            .where(
              and(
                eq(schema.dataModelReleases.workspaceId, workspaceId),
                eq(schema.dataModelReleases.modelId, id),
                eq(schema.dataModelReleases.version, version),
              ),
            );
    return Object.entries(
      (
        publication?.dependencies as
          { prepared?: Record<string, number> } | undefined
      )?.prepared ?? {},
    ).every(
      ([prepared, pinned]) =>
        prepared === id ||
        !drafted.has(prepared) ||
        pinned >= drafted.get(prepared)!,
    );
  }
  async function updateView(
    tx: Transaction,
    workspaceId: string,
    row: UpdateRow,
  ): Promise<StoreTemplateUpdate> {
    const drafts = storedDraftsSchema.parse(row.drafts),
      dashboards = storedDashboardsSchema.parse(row.dashboards);
    const ids = (kind: StoredDraft["kind"]) =>
      drafts.filter((d) => d.kind === kind).map((d) => d.recordId);
    const current = new Map<
      string,
      { name: string; publishedVersion: number | null }
    >();
    for (const [table, kind] of [
      [schema.dataPreparations, "preparation"],
      [schema.dataModels, "model"],
    ] as const)
      if (ids(kind).length)
        for (const record of await tx
          .select({
            id: table.id,
            name: table.name,
            publishedVersion: table.publishedVersion,
          })
          .from(table)
          .where(
            and(
              eq(table.workspaceId, workspaceId),
              inArray(table.id, ids(kind)),
            ),
          ))
          current.set(record.id, record);
    const drafted = new Map(
      drafts
        .filter((draft) => draft.kind === "preparation")
        .map((draft) => [draft.recordId, draft.version]),
    );
    const views = [];
    for (const draft of drafts) {
      const record = current.get(draft.recordId);
      if (!record) continue;
      const released =
        record.publishedVersion !== null &&
        record.publishedVersion >= draft.version;
      // Published before the update's version of an input of it was (out
      // of order): it pins that input's earlier version until it is
      // published again.
      const stale =
        released &&
        !(await readsUpdateInputs(
          tx,
          workspaceId,
          draft.kind,
          draft.recordId,
          record.publishedVersion!,
          drafted,
        ));
      views.push({
        key: draft.key,
        kind: draft.kind,
        recordId: draft.recordId,
        version: draft.version,
        overDraft: draft.overDraft ?? false,
        name: record.name,
        published: released && !stale,
        stale,
      });
    }
    const published = views.every((draft) => draft.published);
    return {
      id: row.id,
      requestId: row.requestId,
      fromVersion: row.fromVersion,
      toVersion: row.toVersion,
      createdAt: row.createdAt.toISOString(),
      drafts: views,
      dashboards: dashboards.map((dashboard) => ({
        key: dashboard.key,
        originalId: dashboard.originalId,
        copyId: dashboard.copyId,
        swappedAt: dashboard.swappedAt,
        swappedBackAt: dashboard.swappedBackAt,
        // The updated copy is made once the data it shows is published.
        ready: published && dashboard.copyId === null,
      })),
    };
  }

  /**
   * The inputs an install is built from with `choice` as its app scope:
   * the stored inputs (name, locale, project, groups) with the chosen
   * connections (kept ones as stored, new ones resolved and, with
   * `register`, their sources registered) and the app filter's fixed value
   * derived as at install (the app's install-time group, else the app).
   */
  async function scopeInputs(
    tx: Transaction,
    workspaceId: string,
    requestId: string,
    choice: ScopeChoice,
    register: boolean,
  ): Promise<StoreTemplateInputs> {
    const completion = await deriveInstallCompletion(
      tx,
      workspaceId,
      requestId,
    );
    if (!completion.ok) reject("store_template_baseline_unavailable", 409);
    const base = completion.inputs;
    const ids = [...new Set(choice.connections)].sort();
    if (!ids.length) reject("store_scope_invalid", 400);
    const appScope = choice.appScope ?? null;
    if (appScope && !ids.includes(appScope.connectionId))
      reject("store_scope_invalid", 400);
    const kept = base.connections.filter((c) => ids.includes(c.id));
    const added = await storeTemplateSources(
      tx,
      {
        registry: deps.registry,
        policy: deps.policy ?? DEFAULT_DATA_POLICY,
      },
      workspaceId,
      ids.filter((id) => !kept.some((c) => c.id === id)),
      { register },
    );
    // The app's product as the preparations resolve it now (#783): its
    // mapping row's product, else its own key. The install-time groups
    // are only where the mapping started; links change since.
    const mapping = appScope
      ? await currentMapping(tx, workspaceId, requestId)
      : new Map<string, string>();
    const fixedProduct = appScope
      ? (mapping.get(appKeyOf(appScope)) ?? appKeyOf(appScope))
      : null;
    // An empty product id is valid in the tables, but a filter on it shows
    // every app (#783): the app's product needs an id first.
    if (fixedProduct === "") reject("store_product_id_empty", 400);
    return {
      ...base,
      connections: [...kept, ...added].sort((a, b) =>
        a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
      ),
      fixedProduct,
    };
  }

  /**
   * The install's mapping table as the preparations read it: app key → its
   * product id, the first row of a key winning; empty for an install
   * without tables. Read under the workspace's resolved data policy.
   */
  async function currentMapping(
    tx: Transaction,
    workspaceId: string,
    requestId: string,
  ): Promise<Map<string, string>> {
    const [install] = await tx
      .select({ result: schema.dataTemplateInstalls.result })
      .from(schema.dataTemplateInstalls)
      .where(
        and(
          eq(schema.dataTemplateInstalls.workspaceId, workspaceId),
          eq(schema.dataTemplateInstalls.requestId, requestId),
        ),
      );
    const result = storeTemplateResultSchema.safeParse(install?.result);
    if (!result.success) return new Map();
    // The mapping table only, read as the preparations read it, under the
    // workspace's own policy.
    const { rows: mapping } = await readManualTable(
      tx,
      workspaceId,
      result.data.mappingDatasetId,
      now(),
      (await resolveDataPolicy(tx, workspaceId, policy)).policy,
      true,
    );
    const products = new Map<string, string>();
    for (const row of mapping)
      if (
        typeof row.app_key === "string" &&
        typeof row.product_id === "string" &&
        !products.has(row.app_key)
      )
        products.set(row.app_key, row.product_id);
    return products;
  }

  /**
   * Adds the unallocated product row of each of `sources` to the install's
   * products table where its product id is absent; a new snapshot of the
   * table with every existing row as it is.
   */
  async function addProductRows(
    data: ReturnType<typeof createDataService>,
    actor: Actor,
    datasetId: string | undefined,
    sources: { id: string; name: string }[],
    locale: Locale,
  ) {
    if (!datasetId || !sources.length) return;
    const first = await data.readManual(actor, datasetId, {
      offset: 0,
      limit: 1000,
    });
    const records = [...first.records];
    while (records.length < first.total) {
      const page = await data.readManual(actor, datasetId, {
        generationId: first.generationId ?? undefined,
        offset: records.length,
        limit: 1000,
      });
      if (!page.records.length) break;
      records.push(...page.records);
    }
    const known = new Set(records.map((record) => record.values.product_id));
    const added = sources
      .map((source) => unmappedProductRow(source, locale))
      .filter((row) => !known.has(row.values.product_id));
    if (!added.length) return;
    await data.saveManual(
      actor,
      {
        definition: first.definition,
        records: [...records, ...added],
        generationId: first.generationId,
      },
      datasetId,
    );
  }

  /** The app scope an install's inputs describe (scopeInputs reversed). */
  function scopeOf(
    inputs: StoreTemplateInputs,
    /** The current mapping (currentMapping): app key → product id. */
    mapping: ReadonlyMap<string, string> = new Map(),
  ): ScopeChoice {
    const fixed = inputs.fixedProduct;
    let appScope: ScopeChoice["appScope"] = null;
    // An app the mapping assigns to the fixed product now, of a connection
    // the install still reads (#783).
    const mapped = fixed
      ? [...mapping]
          .filter(([, product]) => product === fixed)
          .map(([key]) => {
            const cut = key.indexOf(":");
            return {
              connectionId: key.slice(0, cut),
              appId: key.slice(cut + 1),
            };
          })
          .find((app) =>
            inputs.connections.some((c) => c.id === app.connectionId),
          )
      : undefined;
    if (mapped) appScope = mapped;
    else if (fixed?.startsWith("product:")) {
      const group = inputs.groups?.find(
        (candidate) => "product:" + candidate.id === fixed,
      );
      // An app of the group the install still reads, so the scope applies.
      appScope =
        group?.apps.find((app) =>
          inputs.connections.some((c) => c.id === app.connectionId),
        ) ?? null;
    } else if (fixed) {
      // An app key of a connection the install reads; any other id (a
      // product the mapping no longer names) is no app (#783).
      const cut = fixed.indexOf(":");
      const connectionId = fixed.slice(0, cut),
        appId = fixed.slice(cut + 1);
      if (
        cut > 0 &&
        appId !== "" &&
        inputs.connections.some((c) => c.id === connectionId)
      )
        appScope = { connectionId, appId };
    }
    return {
      connections: inputs.connections.map((connection) => connection.id).sort(),
      appScope,
    };
  }

  /**
   * Writes the update's data drafts in tx: each preparation and model the
   * merge changes is saved as a draft of its record (its published version
   * stays live), records the new version adds are created unpublished, and
   * records it no longer builds are detached and kept. Dashboards are not
   * written: the updated copy is made after the drafts are published.
   */
  async function writeUpdate(
    tx: Transaction,
    actor: Actor,
    requestId: string,
    body: StoreTemplateApplyRequest,
    /** A change of the install's app scope instead of a template update. */
    scope?: ScopeChoice,
  ): Promise<StoreTemplateUpdate> {
    const at = now();
    const install = await installRow(tx, actor.workspaceId, requestId);
    if (!install) reject("store_template_not_found", 404);
    // Under the install's lock: an install made before versions gets its
    // inputs and keys written, so the plan below reads stored state only.
    const completed = await ensureInstallCompleted(
      tx,
      actor.workspaceId,
      requestId,
      family ? parseInputs : undefined,
    );
    if (!completed.ok) reject("store_template_baseline_unavailable", 409);
    const rows = await recordRows(tx, actor.workspaceId, requestId);
    let plan: ComputedPlan | null;
    if (scope) {
      if (await updateToOffer(tx, actor.workspaceId, requestId, install, rows))
        reject("store_template_update_available", 409);
      // The plan the customer reviewed: new connections' sources as they
      // were then (not registered yet), so the basis compares.
      const reviewed = await planOrUnavailable(
        tx,
        actor.workspaceId,
        requestId,
        {
          inputs: await scopeInputs(
            tx,
            actor.workspaceId,
            requestId,
            scope,
            false,
          ),
        },
      );
      if (!reviewed) reject("store_template_baseline_unavailable", 409);
      if (reviewed.basis !== body.basis) reject("store_update_stale", 409);
      if (!reviewed.records.some((record) => record.items.length > 0))
        reject("store_scope_unchanged", 409);
      plan = await planOrUnavailable(tx, actor.workspaceId, requestId, {
        inputs: await scopeInputs(
          tx,
          actor.workspaceId,
          requestId,
          scope,
          true,
        ),
      });
    } else {
      if (
        !(await updateCandidate(
          tx,
          actor.workspaceId,
          requestId,
          install,
          rows,
          "fresh",
        ))
      )
        reject("store_template_up_to_date", 409);
      // The plan the customer reviewed: source datasets the new version
      // reads as they were then (perhaps not registered yet).
      const reviewed = await planOrUnavailable(
        tx,
        actor.workspaceId,
        requestId,
      );
      if (!reviewed) reject("store_template_baseline_unavailable", 409);
      if (!changesAnything(reviewed.records))
        reject("store_template_up_to_date", 409);
      // The same plan applied twice (double click, two tabs) is stale first.
      if (reviewed.basis !== body.basis) reject("store_update_stale", 409);
      plan = await planOrUnavailable(
        tx,
        actor.workspaceId,
        requestId,
        undefined,
        true,
      );
    }
    if (!plan) reject("store_template_baseline_unavailable", 409);
    // An earlier update's drafts are the customer's to publish, or they
    // close that update (closeUpdate) to leave them as ordinary drafts:
    // a new apply would build on them and lose track of them.
    const open = await openUpdateOf(tx, actor.workspaceId, requestId);
    if (open && open.drafts.some((draft) => !draft.published))
      reject("store_update_open", 409);
    let merged: Items;
    try {
      merged = merge(
        plan.original,
        plan.current,
        plan.upcoming,
        body.decisions as Decision[],
        plan.classifyOptions,
      );
    } catch (error) {
      if (error instanceof MergeDecisionMissing)
        throw new StoreUpdateDecisionMissing(error.refs);
      throw error;
    }

    const data = createDataService(tx, now, deps.policy ?? DEFAULT_DATA_POLICY);
    const ids: Record<string, string> = { ...plan.ids };
    const live = new Map(
      plan.rows
        .filter((row) => row.detachedAt === null)
        .map((row) => [row.key, row]),
    );
    const keys = template.keys(plan.inputs);
    const drafts: StoredDraft[] = [];
    const created: (typeof schema.dataTemplateRecords.$inferInsert)[] = [];
    const recordItems = (key: string): Items =>
      new Map([...merged].filter(([itemRef]) => recordKeyOf(itemRef) === key));
    // Whether merge took an item's value from the new template.
    const planned = new Map(
      plan.records.flatMap((record) => record.items).map((i) => [i.ref, i]),
    );
    const choices = new Map(body.decisions.map((d) => [d.ref, d.choice]));
    const fromNext = (itemRef: string) => {
      const planItem = planned.get(itemRef as ItemRef);
      return (
        planItem?.outcome === "template" ||
        planItem?.outcome === "scope" ||
        (planItem?.outcome === "choose" && choices.get(itemRef) === "template")
      );
    };
    const datasetsOf = (items: Items, key: string) =>
      (items.get(`${key}#settings:datasets`) as unknown[] | undefined) ?? [];
    /**
     * A merged record that resolves and validates, or 409
     * store_update_unmergeable naming the record and its items.
     */
    const checked = <T extends PreparationGraph | SemanticModelDefinition>(
      key: string,
      build: () => T,
      valid: z.ZodType,
    ): T => {
      let built: T;
      try {
        built = build();
      } catch (error) {
        if (error instanceof UnmergeableRecord)
          throw new StoreUpdateUnmergeable(key, error.refs);
        throw error;
      }
      const parsed = valid.safeParse(built);
      if (!parsed.success)
        // The items the issues point at, so the review can show them.
        throw new StoreUpdateUnmergeable(
          key,
          [
            ...new Set(
              parsed.error.issues.map((issue) =>
                itemRefOfPath(key, built, issue.path),
              ),
            ),
          ],
          // A root-level issue's path is the record key, never "".
          parsed.error.issues.map((issue) =>
            issue.path.length ? issue.path.map(String).join(".") : key,
          ),
        );
      return built;
    };
    /**
     * Preparations this update drafts or creates. A published preparation or
     * model keeps the input versions it was published with, so one that
     * reads them gets a draft too, even with unchanged content: publishing
     * it (after its inputs, the order drafts are listed in) reads their new
     * versions. Keys come in dependency order (sources, appends, models).
     */
    const drafted = new Set<string>();
    const readsDrafted = (datasetIds: string[]) =>
      datasetIds.some(
        (id) => id.startsWith("prepared:") && drafted.has(id.split(":")[1]!),
      );
    const sourcesOf = (graph: PreparationGraph) =>
      graph.nodes.flatMap((node) =>
        node.type === "source" ? [node.datasetId] : [],
      );
    for (const key of keys) {
      const next = plan.next.get(key)!;
      if (next.kind === "dashboard") continue;
      const row = live.get(key);
      if (!row) {
        // Detached keys keep their record (the template no longer tracks
        // it); only a key the install never had is new.
        if (plan.ids[key]) continue;
        const record = template.build(
          key,
          plan.inputs,
          ids as StoreTemplateIds,
        );
        const saved =
          record.kind === "preparation"
            ? (
                await data.savePreparation(actor, {
                  name: record.name,
                  graph: record.graph,
                  projectId: plan.inputs.projectId,
                })
              ).preparation
            : record.kind === "model"
              ? (
                  await data.saveModel(actor, {
                    name: record.name,
                    definition: record.definition,
                    projectId: plan.inputs.projectId,
                  })
                ).model
              : null;
        if (!saved || record.kind === "dashboard") continue;
        ids[key] = saved.id;
        if (record.kind === "preparation") drafted.add(saved.id);
        drafts.push({
          key,
          kind: record.kind,
          recordId: saved.id,
          version: saved.version,
        });
        created.push({
          workspaceId: actor.workspaceId,
          requestId,
          key,
          kind: record.kind,
          recordId: saved.id,
          templateVersion: template.version,
          original:
            record.kind === "preparation"
              ? { graph: record.graph }
              : { definition: record.definition },
          widgetKeys: null,
        });
        continue;
      }
      if (next.kind === "preparation") {
        const current = plan.preparations.get(row.recordId);
        if (!current) continue;
        const graph = checked(
          key,
          () =>
            preparationFromItems(
              key,
              recordItems(key),
              { current: current.graph as PreparationGraph, next: next.graph },
              ids,
            ),
          preparationGraphSchema,
        );
        if (same(graph, current.graph) && !readsDrafted(sourcesOf(graph)))
          continue;
        const { preparation } = await data.savePreparation(
          actor,
          { name: current.name, graph, version: current.version },
          current.id,
        );
        drafted.add(preparation.id);
        drafts.push({
          key,
          kind: "preparation",
          recordId: preparation.id,
          version: preparation.version,
          // Drafted over the customer's own unpublished draft (#879).
          overDraft:
            current.publishedVersion === null ||
            current.version > current.publishedVersion,
        });
      } else {
        const current = plan.models.get(row.recordId);
        if (!current) continue;
        const definition = checked(
          key,
          () =>
            modelFromItems(
              key,
              recordItems(key),
              {
                current: current.definition as SemanticModelDefinition,
                next: next.definition,
              },
              ids,
              {
                datasets: {
                  original: datasetsOf(plan.original, key),
                  current: datasetsOf(plan.current, key),
                  next: datasetsOf(plan.upcoming, key),
                },
                fromNext,
              },
            ),
          semanticModelDefinitionSchema,
        );
        if (
          same(definition, current.definition) &&
          !readsDrafted(definition.datasets)
        )
          continue;
        const { model } = await data.saveModel(
          actor,
          { name: current.name, definition, version: current.version },
          current.id,
        );
        drafts.push({
          key,
          kind: "model",
          recordId: model.id,
          version: model.version,
          overDraft:
            current.publishedVersion === null ||
            current.version > current.publishedVersion,
        });
      }
    }

    // Records the new version no longer builds: detached, never deleted
    // (whether the customer chose remove or keep, or app scope dropped
    // them); their content stays as the customer left it.
    const built = new Set(keys);
    const gone = [...live.values()]
      .filter(
        (row) =>
          (row.kind === "preparation" || row.kind === "model") &&
          !built.has(row.key),
      )
      .map((row) => row.key);
    if (gone.length)
      await tx
        .update(schema.dataTemplateRecords)
        .set({ detachedAt: at })
        .where(
          and(
            eq(schema.dataTemplateRecords.workspaceId, actor.workspaceId),
            eq(schema.dataTemplateRecords.requestId, requestId),
            inArray(schema.dataTemplateRecords.key, gone),
          ),
        );
    // The new template content is the original of every data record from
    // now on; the dashboards keep theirs until their updated copy exists.
    for (const row of live.values()) {
      if (!built.has(row.key) && row.kind !== "dataset") continue;
      if (row.kind === "dashboard") continue;
      const record =
        row.kind === "dataset"
          ? null
          : template.build(row.key, plan.inputs, ids as StoreTemplateIds);
      await tx
        .update(schema.dataTemplateRecords)
        .set({
          templateVersion: template.version,
          ...(record?.kind === "preparation"
            ? { original: { graph: record.graph } }
            : record?.kind === "model"
              ? { original: { definition: record.definition } }
              : {}),
        })
        .where(
          and(
            eq(schema.dataTemplateRecords.workspaceId, actor.workspaceId),
            eq(schema.dataTemplateRecords.requestId, requestId),
            eq(schema.dataTemplateRecords.key, row.key),
          ),
        );
    }
    // A connection added back: its kept records are tracked again; a key
    // whose record was deleted since points at the one just created.
    if (plan.reattached.length)
      await tx
        .update(schema.dataTemplateRecords)
        .set({ detachedAt: null })
        .where(
          and(
            eq(schema.dataTemplateRecords.workspaceId, actor.workspaceId),
            eq(schema.dataTemplateRecords.requestId, requestId),
            inArray(schema.dataTemplateRecords.key, plan.reattached),
          ),
        );
    if (plan.replaced.length)
      await tx
        .delete(schema.dataTemplateRecords)
        .where(
          and(
            eq(schema.dataTemplateRecords.workspaceId, actor.workspaceId),
            eq(schema.dataTemplateRecords.requestId, requestId),
            inArray(schema.dataTemplateRecords.key, plan.replaced),
          ),
        );
    if (created.length)
      await tx.insert(schema.dataTemplateRecords).values(created);
    // An added connection's unallocated product row, as install writes it;
    // the customer's rows stay. Inert until its preparations are published.
    if (scope && completed.ok)
      await addProductRows(
        data,
        actor,
        plan.ids["dataset:products"],
        plan.inputs.connections.filter(
          (connection) =>
            !completed.inputs.connections.some((c) => c.id === connection.id),
        ),
        plan.inputs.locale,
      );
    await tx
      .update(schema.dataTemplateInstalls)
      .set({
        templateVersion: template.version,
        updatedAt: at,
        // What the install is built from from now on: a scope change, or
        // source datasets a newer version reads.
        inputs: parseInputs(plan.inputs),
      })
      .where(
        and(
          eq(schema.dataTemplateInstalls.workspaceId, actor.workspaceId),
          eq(schema.dataTemplateInstalls.requestId, requestId),
        ),
      );

    const dashboards: StoredDashboard[] = plan.records
      .filter(
        (record) =>
          record.kind === "dashboard" &&
          record.recordId !== null &&
          changesAnything([record]),
      )
      .map((record) => ({
        key: record.key,
        originalId: record.recordId!,
        copyId: null,
        swappedAt: null,
        swappedBackAt: null,
      }));
    // Older updates of the install can no longer swap: their copies were
    // built from what this update replaces.
    for (const older of await tx
      .select({
        id: schema.dataTemplateUpdates.id,
        dashboards: schema.dataTemplateUpdates.dashboards,
      })
      .from(schema.dataTemplateUpdates)
      .where(
        and(
          eq(schema.dataTemplateUpdates.workspaceId, actor.workspaceId),
          eq(schema.dataTemplateUpdates.requestId, requestId),
        ),
      ))
      await saveEntries(
        tx,
        actor.workspaceId,
        older.id,
        storedDashboardsSchema
          .parse(older.dashboards)
          .map((entry) => ({ ...entry, superseded: true })),
      );
    // One open update per install (data_template_updates_one_open).
    await tx
      .update(schema.dataTemplateUpdates)
      .set({ closedAt: at })
      .where(
        and(
          eq(schema.dataTemplateUpdates.workspaceId, actor.workspaceId),
          eq(schema.dataTemplateUpdates.requestId, requestId),
          isNull(schema.dataTemplateUpdates.closedAt),
        ),
      );
    const [update] = await tx
      .insert(schema.dataTemplateUpdates)
      .values({
        workspaceId: actor.workspaceId,
        requestId,
        fromVersion: builtFrom(plan.install, plan.rows, plan.records),
        toVersion: template.version,
        decisions: body.decisions.map((decision): StoredDecision =>
          recordKeyOf(decision.ref).startsWith("dashboard:")
            ? {
                ...(decision as Decision),
                current: valueHash(plan.current.get(decision.ref as ItemRef)),
              }
            : (decision as Decision),
        ),
        drafts,
        dashboards,
        createdBy: actor.callerId,
        createdAt: at,
      })
      .returning();
    await insertAuditEvent(tx, {
      workspaceId: actor.workspaceId,
      actorUserId: actor.callerId,
      action: scope
        ? "data.store_template_scope_changed"
        : "data.store_template_update_applied",
      target: requestId,
      metadata: {
        requestId,
        fromVersion: builtFrom(plan.install, plan.rows, plan.records),
        toVersion: template.version,
        ...(scope
          ? {
              connections: plan.inputs.connections.map((c) => c.id),
              appScope: scope.appScope ?? null,
            }
          : {}),
      },
    });
    return updateView(tx, actor.workspaceId, update!);
  }

  /**
   * The install's lock: orders the update operations on one install. The
   * install itself takes a SHARE UPDATE EXCLUSIVE table lock instead
   * (INSTALL_LOCK in store-template-service.ts), which never blocks these
   * operations' reads or writes.
   */
  async function lockInstall(
    tx: Transaction,
    workspaceId: string,
    requestId: string,
  ) {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext('netrics.store_template'),hashtext(${workspaceId + ":" + requestId}))`,
    );
  }

  /**
   * Runs `write` in one serializable transaction under APPLY_LOCK and the
   * install's lock, without holding APPLY_LOCK across an unbounded wait
   * (see APPLY_LOCK): an apply's and a scope change's transaction.
   */
  async function applyUnderLock(
    actor: Actor,
    requestId: string,
    write: (tx: Transaction) => Promise<StoreTemplateUpdate>,
  ): Promise<StoreTemplateUpdate> {
    const session = {
      workspaceId: actor.workspaceId,
      userId: actor.callerId,
    };
    try {
      return await retryOnSerializationFailure(
        async () => {
          // Wait for the install outside APPLY_LOCK: let go at once.
          await withWorkspace(deps.db, session, (tx) =>
            lockInstall(tx, actor.workspaceId, requestId),
          );
          return withWorkspace(
            deps.db,
            session,
            async (tx) => {
              try {
                await tx.execute(
                  sql.raw(
                    `set local lock_timeout = '${APPLY_INNER_LOCK_TIMEOUT_MS}ms'`,
                  ),
                );
                const [row] = await tx.execute<{ locked: boolean }>(
                  sql`select pg_try_advisory_xact_lock(hashtext('netrics.store_template'),hashtext(${actor.workspaceId + ":" + requestId})) as locked`,
                );
                if (!row?.locked) throw new InstallBusy();
                return await write(tx);
              } catch (error) {
                rethrowWorkspaceGone(error);
                // A lock of this workspace not granted in time.
                if (hasSqlstate(error, "55P03")) throw new InstallBusy();
                throw error;
              }
            },
            { isolationLevel: "serializable", lockTables: APPLY_LOCK },
          );
        },
        {
          ...APPLY_RETRY,
          retryable: (error, index) =>
            error instanceof InstallBusy ||
            isRetryableDataConflict(error, index),
        },
      );
    } catch (error) {
      // APPLY_LOCK's own wait past its timeout is a 55P03 too: busy.
      if (
        error instanceof InstallBusy ||
        isDataConflict(error) ||
        hasSqlstate(error, "55P03")
      )
        reject("version_conflict", 409);
      if (error instanceof DatasetStoreError)
        throw new DataServiceError(error.code, datasetStoreStatus(error.code));
      throw error;
    }
  }

  /**
   * The update and its dashboard entry under the install's lock, or 404
   * store_template_update_not_found (another workspace's id included).
   */
  async function lockedEntry(
    tx: Transaction,
    workspaceId: string,
    updateId: string,
    key: string,
  ) {
    const read = async () =>
      (
        await tx
          .select()
          .from(schema.dataTemplateUpdates)
          .where(
            and(
              eq(schema.dataTemplateUpdates.workspaceId, workspaceId),
              eq(schema.dataTemplateUpdates.id, updateId),
            ),
          )
      )[0];
    const found = await read();
    if (!found) reject("store_template_update_not_found", 404);
    // An update of another template's install (#876): not this route's.
    if (!(await installRow(tx, workspaceId, found.requestId)))
      reject("store_template_update_not_found", 404);
    await lockInstall(tx, workspaceId, found.requestId);
    // Read again under the lock: a concurrent copy or swap went first.
    const row = (await read())!;
    const entries = storedDashboardsSchema.parse(row.dashboards);
    const entry = entries.find((dashboard) => dashboard.key === key);
    if (!entry) reject("store_template_update_not_found", 404);
    return { row, entries, entry };
  }

  async function saveEntries(
    tx: Transaction,
    workspaceId: string,
    updateId: string,
    entries: StoredDashboard[],
    closedAt?: Date,
  ) {
    await tx
      .update(schema.dataTemplateUpdates)
      .set({ dashboards: entries, ...(closedAt ? { closedAt } : {}) })
      .where(
        and(
          eq(schema.dataTemplateUpdates.workspaceId, workspaceId),
          eq(schema.dataTemplateUpdates.id, updateId),
        ),
      );
  }

  /** Creates the updated copy of one dashboard of an update (createCopy). */
  async function writeCopy(
    tx: Transaction,
    actor: Actor,
    updateId: string,
    key: string,
    options: { replace?: boolean; discardCopyEdits?: boolean },
  ): Promise<StoreTemplateUpdate> {
    const { row, entries, entry } = await lockedEntry(
      tx,
      actor.workspaceId,
      updateId,
      key,
    );
    // A copy deleted since counts as none.
    const existing =
      entry.copyId === null
        ? null
        : await findDashboard(tx, actor.workspaceId, entry.copyId);
    if (existing && !options.replace) reject("store_update_copy_exists", 409);
    if (row.closedAt !== null) reject("store_update_closed", 409);
    if (existing) {
      // Replacing (the original changed since): only a copy no screen
      // shows and that is not swapped in. Its row stays locked until it is
      // deleted, so a screen assigned to it meanwhile (lockDashboardArchive
      // takes a share lock) waits, then finds it gone.
      await tx.execute(
        sql`select id from dashboards where workspace_id = ${actor.workspaceId} and id = ${existing.id} for update`,
      );
      const onScreens = await tx
        .select({ id: schema.devices.id })
        .from(schema.devices)
        .where(
          and(
            eq(schema.devices.workspaceId, actor.workspaceId),
            eq(schema.devices.dashboardId, existing.id),
            isNull(schema.devices.revokedAt),
          ),
        )
        .limit(1);
      if (
        onScreens.length > 0 ||
        (entry.swappedAt !== null && entry.swappedBackAt === null)
      )
        reject("store_update_copy_in_use", 409);
      // Edits made in the copy are the customer's: dropped only on request.
      if (
        entry.copyVersion !== undefined &&
        existing.version !== entry.copyVersion &&
        !options.discardCopyEdits
      )
        reject("store_update_copy_edited", 409);
    }
    // The copy shows published definitions only, never drafts.
    const view = await updateView(tx, actor.workspaceId, row);
    if (view.drafts.some((draft) => !draft.published))
      reject("store_update_drafts_unpublished", 409);
    if (row.toVersion !== template.version) reject("store_update_stale", 409);
    // The apps as the apply stored them: what the customer reviewed.
    const plan = await planOrUnavailable(
      tx,
      actor.workspaceId,
      row.requestId,
      undefined,
      false,
      "stored",
    );
    if (!plan) reject("store_template_baseline_unavailable", 409);
    const record = plan.records.find(
      (candidate) =>
        candidate.key === key && candidate.recordId === entry.originalId,
    );
    const next = plan.next.get(key);
    if (!record || next?.kind !== "dashboard")
      reject("store_update_stale", 409);
    const only = (items: Items): Items =>
      new Map([...items].filter(([ref]) => recordKeyOf(ref) === key));
    // The decisions the customer made when applying, against the dashboard
    // as it is now: an item they did not decide on, or decided on a value
    // they changed since, is theirs to review again (never overwritten).
    const changed = (row.decisions as StoredDecision[])
      .filter(
        (decision) =>
          recordKeyOf(decision.ref) === key &&
          decision.current !== undefined &&
          decision.current !== valueHash(plan.current.get(decision.ref)),
      )
      .map((decision) => decision.ref);
    if (changed.length)
      throw new StoreUpdateReviewChanged(planRecords([record]), changed);
    let merged: Items;
    try {
      merged = merge(
        only(plan.original),
        only(plan.current),
        only(plan.upcoming),
        row.decisions as Decision[],
      );
    } catch (error) {
      if (error instanceof MergeDecisionMissing)
        throw new StoreUpdateReviewChanged(planRecords([record]));
      throw error;
    }
    let normalized: NormalizedDashboard;
    try {
      normalized = dashboardFromItems(
        key,
        merged,
        { current: only(plan.current), next: only(plan.upcoming) },
        plan.ids,
      );
    } catch (error) {
      if (error instanceof UnmergeableRecord)
        throw new StoreUpdateUnmergeable(key, error.refs);
      throw error;
    }
    let result: Awaited<ReturnType<typeof createUpdatedDashboardCopy>>;
    try {
      result = await createUpdatedDashboardCopy(
        tx,
        actor,
        {
          sourceId: entry.originalId,
          // The original's name (#783): the copy takes its place on the
          // screens, and the original is archived under a dated name.
          name: baseDashboardName(record.name),
          merged: normalized,
          widgetKeys: plan.dashboardKeys.get(key) ?? {},
        },
        { policy: deps.policy, now: deps.now },
      );
    } catch (error) {
      if (error instanceof DashboardCopyUnfit)
        throw new StoreUpdateUnmergeable(
          key,
          error.widgetKeys.map((widgetKey) =>
            dashboardWidgetRef(key, widgetKey),
          ),
          [error.problem],
        );
      throw error;
    }
    if (!result.ok) throw new DataServiceError(result.error, result.status);
    const copy = result.value.dashboard;
    if (existing) await deleteDashboard(tx, actor.workspaceId, existing.id);
    await saveEntries(
      tx,
      actor.workspaceId,
      updateId,
      entries.map((candidate) =>
        candidate.key === key
          ? {
              ...candidate,
              copyId: copy.id,
              copyWidgetKeys: result.value.widgetKeys,
              originalVersion: record.version ?? undefined,
              copyVersion: copy.version,
              // A fresh copy starts unswapped.
              swappedAt: null,
              swappedBackAt: null,
              templateOriginal: normalizeTemplateDashboard(
                next.request,
                next.widgetKeys,
                plan.idsToKeys,
                next.slideKeys,
              ),
              ...(plan.inputs.apps ? { templateApps: plan.inputs.apps } : {}),
            }
          : candidate,
      ),
    );
    await insertAuditEvent(tx, {
      workspaceId: actor.workspaceId,
      actorUserId: actor.callerId,
      action: "dashboard.template_copy_created",
      target: copy.id,
      metadata: {
        requestId: row.requestId,
        updateId,
        key,
        sourceId: entry.originalId,
        name: copy.name,
        ...(existing ? { replacedId: existing.id } : {}),
      },
    });
    return openUpdateView(tx, actor.workspaceId, updateId);
  }

  async function openUpdateView(
    tx: Transaction,
    workspaceId: string,
    updateId: string,
  ) {
    const [row] = await tx
      .select()
      .from(schema.dataTemplateUpdates)
      .where(
        and(
          eq(schema.dataTemplateUpdates.workspaceId, workspaceId),
          eq(schema.dataTemplateUpdates.id, updateId),
        ),
      );
    return updateView(tx, workspaceId, row!);
  }

  /**
   * Moves every screen (not revoked) on `from` to `to` in tx, fixed scopes
   * included, after checking each scope against `to`; any that does not
   * apply refuses the whole move (StoreUpdateScopeNotApplicable). `from`
   * is locked first, so a concurrent assignment to it either lands before
   * (and moves) or sees it archived. Returns the moved device ids.
   */
  async function moveScreens(
    tx: Transaction,
    workspaceId: string,
    from: string,
    to: string,
  ): Promise<string[]> {
    await tx.execute(
      sql`select id from dashboards where workspace_id = ${workspaceId} and id = ${from} for update`,
    );
    const target = await findDashboard(tx, workspaceId, to);
    if (!target) reject("store_update_stale", 409);
    const devices = await tx
      .select()
      .from(schema.devices)
      .where(
        and(
          eq(schema.devices.workspaceId, workspaceId),
          eq(schema.devices.dashboardId, from),
          isNull(schema.devices.revokedAt),
        ),
      )
      .orderBy(asc(schema.devices.id))
      .for("update");
    const problems: { id: string; name: string; code: string }[] = [];
    for (const device of devices) {
      if (device.scope === null) continue;
      let code: string | null;
      try {
        code = validateScope(target, storedScope(device));
      } catch (caught) {
        rethrowWorkspaceGone(caught);
        code = "device_scope_not_applicable";
      }
      if (code) problems.push({ id: device.id, name: device.name, code });
    }
    if (problems.length) throw new StoreUpdateScopeNotApplicable(problems);
    const ids = devices.map((device) => device.id);
    if (ids.length)
      await tx
        .update(schema.devices)
        .set({
          dashboardId: to,
          scope: sql`case when ${schema.devices.scope} is null then null
            else jsonb_set(${schema.devices.scope}, '{dashboardId}', to_jsonb(${to}::text)) end`,
        })
        .where(
          and(
            eq(schema.devices.workspaceId, workspaceId),
            inArray(schema.devices.id, ids),
          ),
        );
    return ids;
  }

  async function setArchived(
    tx: Transaction,
    workspaceId: string,
    dashboardId: string,
    archivedAt: Date | null,
  ) {
    await tx
      .update(schema.dashboards)
      .set({ archivedAt })
      .where(
        and(
          eq(schema.dashboards.workspaceId, workspaceId),
          eq(schema.dashboards.id, dashboardId),
        ),
      );
  }

  /**
   * Names after a swap or a swap back (#783): the dashboard going on the
   * screens has its name without update suffixes (an updated copy is named
   * like its original), the one leaving them is archived under its name and
   * the day. The full name it had is kept in the update (`names`), so it
   * comes back whole when it returns, even when the dated suffix had to
   * shorten it. Versions stay: a rename is no edit of the dashboard, and
   * swapping again compares versions. Answers the names to store.
   */
  async function renameForSwap(
    tx: Transaction,
    actor: Actor,
    from: string,
    to: string,
    at: Date,
    names: Readonly<Record<string, string>>,
  ): Promise<Record<string, string>> {
    const rows = await tx
      .select({ id: schema.dashboards.id, name: schema.dashboards.name })
      .from(schema.dashboards)
      .where(
        and(
          eq(schema.dashboards.workspaceId, actor.workspaceId),
          inArray(schema.dashboards.id, [from, to]),
        ),
      );
    const nameOf = (id: string) => rows.find((row) => row.id === id)?.name;
    const leaving = nameOf(from),
      arriving = nameOf(to);
    const kept = names[to],
      base = arriving === undefined ? undefined : baseDashboardName(arriving);
    // The full name it had before it was archived; one renamed since (no
    // longer the start of that name) keeps its own.
    const restored =
      base !== undefined && kept !== undefined && kept.startsWith(base)
        ? kept
        : base;
    const next: Record<string, string> = { ...names };
    delete next[to];
    if (leaving !== undefined) next[from] = baseDashboardName(leaving);
    for (const [id, name] of [
      [from, leaving && archivedDashboardName(leaving, at, actor.locale)],
      [to, restored],
    ] as const)
      if (name && name !== nameOf(id))
        await tx
          .update(schema.dashboards)
          .set({ name })
          .where(
            and(
              eq(schema.dashboards.workspaceId, actor.workspaceId),
              eq(schema.dashboards.id, id),
            ),
          );
    return next;
  }

  async function dashboardRecord(
    tx: Transaction,
    workspaceId: string,
    requestId: string,
    key: string,
  ) {
    const [record] = await tx
      .select()
      .from(schema.dataTemplateRecords)
      .where(
        and(
          eq(schema.dataTemplateRecords.workspaceId, workspaceId),
          eq(schema.dataTemplateRecords.requestId, requestId),
          eq(schema.dataTemplateRecords.key, key),
        ),
      );
    return record;
  }
  async function setRecord(
    tx: Transaction,
    workspaceId: string,
    requestId: string,
    key: string,
    values: Partial<typeof schema.dataTemplateRecords.$inferInsert>,
  ) {
    await tx
      .update(schema.dataTemplateRecords)
      .set(values)
      .where(
        and(
          eq(schema.dataTemplateRecords.workspaceId, workspaceId),
          eq(schema.dataTemplateRecords.requestId, requestId),
          eq(schema.dataTemplateRecords.key, key),
        ),
      );
  }

  /**
   * Puts the copy on every screen of the original in one step (swap), or
   * the original back on every screen of the copy (swap back).
   */
  async function writeSwap(
    tx: Transaction,
    actor: Actor,
    updateId: string,
    key: string,
    direction: "swap" | "back",
  ): Promise<StoreTemplateUpdate> {
    const at = now();
    const { row, entries, entry } = await lockedEntry(
      tx,
      actor.workspaceId,
      updateId,
      key,
    );
    const swapped = entry.swappedAt !== null && entry.swappedBackAt === null;
    // Idempotent: a repeat (double click, two tabs) changes nothing.
    if (direction === "swap" ? swapped : entry.swappedBackAt !== null)
      return openUpdateView(tx, actor.workspaceId, updateId);
    if (direction === "swap" && entry.superseded)
      reject("store_update_superseded", 409);
    if (entry.copyId === null) reject("store_update_copy_missing", 409);
    if (direction === "back" && !swapped)
      reject("store_update_not_swapped", 409);
    // A closed update swaps only what it swapped before (swap again).
    if (direction === "swap" && row.closedAt !== null && !entry.swappedAt)
      reject("store_update_closed", 409);
    const record = await dashboardRecord(
      tx,
      actor.workspaceId,
      row.requestId,
      key,
    );
    const [from, to] =
      direction === "swap"
        ? [entry.originalId, entry.copyId]
        : [entry.copyId, entry.originalId];
    // The record must still show what this update left it on.
    if (!record || record.recordId !== from || record.detachedAt !== null)
      reject("store_update_stale", 409);
    if (!(await findDashboard(tx, actor.workspaceId, from)))
      reject("store_update_stale", 409);
    if (!(await findDashboard(tx, actor.workspaceId, to)))
      reject(
        direction === "swap"
          ? "store_update_copy_missing"
          : "store_update_stale",
        409,
      );
    // The copy was made from the original as it was then: an original
    // edited since would lose those edits on the screens (replace the copy).
    if (direction === "swap" && entry.originalVersion !== undefined) {
      const [original] = await tx
        .select({ version: schema.dashboards.version })
        .from(schema.dashboards)
        .where(
          and(
            eq(schema.dashboards.workspaceId, actor.workspaceId),
            eq(schema.dashboards.id, entry.originalId),
          ),
        )
        .for("update");
      if (original && original.version !== entry.originalVersion)
        reject("store_update_original_changed", 409);
    }
    const devices = await moveScreens(tx, actor.workspaceId, from, to);
    await setArchived(tx, actor.workspaceId, from, at);
    await setArchived(tx, actor.workspaceId, to, null);
    const names = await renameForSwap(
      tx,
      actor,
      from,
      to,
      at,
      entry.names ?? {},
    );
    let next: StoredDashboard;
    if (direction === "swap") {
      await setRecord(tx, actor.workspaceId, row.requestId, key, {
        recordId: to,
        original: {
          normalized: entry.templateOriginal,
          ...(entry.templateApps ? { apps: entry.templateApps } : {}),
        },
        widgetKeys: entry.copyWidgetKeys ?? {},
        templateVersion: row.toVersion,
      });
      next = {
        ...entry,
        swappedAt: at.toISOString(),
        swappedBackAt: null,
        previousOriginal: record.original,
        previousWidgetKeys: (record.widgetKeys ?? null) as Record<
          string,
          string
        > | null,
        previousTemplateVersion: record.templateVersion,
        names,
      };
    } else {
      await setRecord(tx, actor.workspaceId, row.requestId, key, {
        recordId: to,
        original: entry.previousOriginal,
        widgetKeys: entry.previousWidgetKeys ?? null,
        templateVersion:
          entry.previousTemplateVersion ?? record.templateVersion,
      });
      next = { ...entry, swappedBackAt: at.toISOString(), names };
    }
    const nextEntries = entries.map((candidate) =>
      candidate.key === key ? next : candidate,
    );
    // Done when every dashboard of the update is on its copy.
    const done =
      direction === "swap" &&
      row.closedAt === null &&
      nextEntries.every(
        (candidate) =>
          candidate.swappedAt !== null && candidate.swappedBackAt === null,
      );
    await saveEntries(
      tx,
      actor.workspaceId,
      updateId,
      nextEntries,
      done ? at : undefined,
    );
    await insertAuditEvent(tx, {
      workspaceId: actor.workspaceId,
      actorUserId: actor.callerId,
      action:
        direction === "swap"
          ? "dashboard.template_swapped"
          : "dashboard.template_swapped_back",
      target: to,
      metadata: {
        requestId: row.requestId,
        updateId,
        key,
        originalId: entry.originalId,
        copyId: entry.copyId,
        devices,
      },
    });
    return openUpdateView(tx, actor.workspaceId, updateId);
  }

  return {
    /**
     * Puts an update's dashboard copy on every screen of the original in
     * one transaction (fixed scopes included, each checked against the
     * copy) and archives the original; the template record follows the
     * copy at the new version. Under the install's lock; idempotent.
     */
    swap(
      actor: Actor,
      updateId: string,
      key: string,
    ): Promise<StoreTemplateUpdate> {
      return withWorkspace(
        deps.db,
        { workspaceId: actor.workspaceId, userId: actor.callerId },
        (tx) => writeSwap(tx, actor, updateId, key, "swap"),
      );
    },
    /**
     * The reverse of swap: the archived original back on every screen of
     * the copy, the copy archived, the record back to the original as it
     * was. The data side rolls back through its own history.
     */
    swapBack(
      actor: Actor,
      updateId: string,
      key: string,
    ): Promise<StoreTemplateUpdate> {
      return withWorkspace(
        deps.db,
        { workspaceId: actor.workspaceId, userId: actor.callerId },
        (tx) => writeSwap(tx, actor, updateId, key, "back"),
      );
    },
    /**
     * Creates the updated copy of an update's dashboard once every data
     * draft of the update is published: the customer's dashboard with the
     * decisions of the apply, unassigned from screens. Under the install's
     * lock; a second call answers store_update_copy_exists.
     */
    createCopy(
      actor: Actor,
      updateId: string,
      key: string,
      /**
       * `replace`: a fresh copy instead of an unswapped one no screen shows;
       * one edited since it was made only with `discardCopyEdits`.
       */
      options: { replace?: boolean; discardCopyEdits?: boolean } = {},
    ): Promise<StoreTemplateUpdate> {
      return withWorkspace(
        deps.db,
        { workspaceId: actor.workspaceId, userId: actor.callerId },
        (tx) => writeCopy(tx, actor, updateId, key, options),
      );
    },
    /**
     * What depends on an update's unpublished drafts (#783), for the one
     * confirmation before publishing them all: one read of the workspace's
     * impact graph, each dependent once, the drafts left out.
     */
    async draftsImpact(
      actor: Actor & { role: WorkspaceRole },
      requestId: string,
      updateId: string,
    ): Promise<StoreTemplateDraftsImpact> {
      const drafts = await withWorkspace(
        deps.db,
        { workspaceId: actor.workspaceId, userId: actor.callerId },
        async (tx) => {
          const [row] = await tx
            .select()
            .from(schema.dataTemplateUpdates)
            .where(
              and(
                eq(schema.dataTemplateUpdates.workspaceId, actor.workspaceId),
                eq(schema.dataTemplateUpdates.requestId, requestId),
                eq(schema.dataTemplateUpdates.id, updateId),
              ),
            );
          if (!row || !(await installRow(tx, actor.workspaceId, requestId)))
            reject("store_template_update_not_found", 404);
          const unpublished = (
            await updateView(tx, actor.workspaceId, row)
          ).drafts.filter((draft) => !draft.published);
          // The records' versions now, before their impact is read: an
          // edit after this is refused by the publish, never published
          // unseen.
          const versions = [];
          for (const draft of unpublished) {
            const table =
              draft.kind === "preparation"
                ? schema.dataPreparations
                : schema.dataModels;
            const [record] = await tx
              .select({ version: table.version })
              .from(table)
              .where(
                and(
                  eq(table.workspaceId, actor.workspaceId),
                  eq(table.id, draft.recordId),
                ),
              );
            if (record)
              versions.push({
                recordId: draft.recordId,
                version: record.version,
              });
          }
          return { unpublished, versions };
        },
      );
      if (!drafts.unpublished.length)
        reject("store_update_nothing_to_publish", 409);
      return {
        impact: await createDataService(deps.db, now, policy).impactOfMany(
          actor,
          drafts.unpublished.map((draft) => ({
            kind: draft.kind,
            id: draft.recordId,
          })),
        ),
        versions: drafts.versions,
      };
    },
    /**
     * Publishes an open update's unpublished drafts (#783), stale ones
     * included, in the order the update lists them (its inputs first),
     * each through the data service as a publish in data settings would,
     * at the record's current version (edits made since are the
     * customer's, and published with it). Each step is its own
     * transaction under the install's lock that first checks the update
     * is still open (a replacement applied meanwhile is never published
     * unreviewed: 409 store_update_closed), and then that the publish did
     * what the update needs: a draft still stale after it (a restored
     * version keeps its input pins) stops the run as
     * `store_update_draft_stale`. Stops at the first that fails and names
     * it; the ones before it stay published.
     */
    async publishDrafts(
      actor: Actor,
      requestId: string,
      updateId: string,
      /**
       * The record versions the owner confirmed the impact of
       * (draftsImpact): a draft at another version now (edited since)
       * stops the run as `store_update_draft_changed`, unpublished.
       */
      confirmed: StoreTemplatePublishRequest["versions"],
    ): Promise<StoreTemplatePublishResult> {
      const confirmedVersion = new Map(
        confirmed.map((entry) => [entry.recordId, entry.version]),
      );
      const session = {
        workspaceId: actor.workspaceId,
        userId: actor.callerId,
      };
      const readIn = async (tx: Transaction, lock = false) => {
        const query = tx
          .select()
          .from(schema.dataTemplateUpdates)
          .where(
            and(
              eq(schema.dataTemplateUpdates.workspaceId, actor.workspaceId),
              eq(schema.dataTemplateUpdates.requestId, requestId),
              eq(schema.dataTemplateUpdates.id, updateId),
            ),
          );
        // Locked in a step: the step's snapshot is taken before it waits
        // for the install's lock, so a close committed meanwhile (or an
        // apply that closed it) is a serialization failure, retried with a
        // fresh snapshot, never a stale "open".
        const [row] = await (lock ? query.for("update") : query);
        // Another template's install (#876) is not this route's.
        if (!row || !(await installRow(tx, actor.workspaceId, requestId)))
          reject("store_template_update_not_found", 404);
        return { row, view: await updateView(tx, actor.workspaceId, row) };
      };
      type Step =
        | { kind: "done" }
        | { kind: "published"; draft: StoreTemplateUpdate["drafts"][number] }
        | {
            kind: "failed";
            failed: NonNullable<StoreTemplatePublishResult["failed"]>;
          };
      /** Publishes the first unpublished draft, if the update is open. */
      const step = () =>
        retryOnSerializationFailure(
          () =>
            withWorkspace(
              deps.db,
              session,
              async (tx): Promise<Step> => {
                await tx.execute(
                  sql`select pg_advisory_xact_lock(hashtext('netrics.store_template'),hashtext(${actor.workspaceId + ":" + requestId}))`,
                );
                const { row, view } = await readIn(tx, true);
                if (row.closedAt !== null) reject("store_update_closed", 409);
                const draft = view.drafts.find((d) => !d.published);
                if (!draft) return { kind: "done" };
                const failure = (error: string): Step => ({
                  kind: "failed",
                  failed: {
                    key: draft.key,
                    kind: draft.kind,
                    recordId: draft.recordId,
                    name: draft.name,
                    error,
                  },
                });
                const table =
                  draft.kind === "preparation"
                    ? schema.dataPreparations
                    : schema.dataModels;
                const [record] = await tx
                  .select({ version: table.version })
                  .from(table)
                  .where(
                    and(
                      eq(table.workspaceId, actor.workspaceId),
                      eq(table.id, draft.recordId),
                    ),
                  );
                if (!record) return failure("data_source_not_found");
                if (confirmedVersion.get(draft.recordId) !== record.version)
                  return failure("store_update_draft_changed");
                // In this transaction, under the lock: a savepoint of its
                // own, so a refused publish leaves the step's reads usable.
                const data = createDataService(tx, now, policy);
                try {
                  if (draft.kind === "preparation")
                    await data.publishPreparation(
                      actor,
                      draft.recordId,
                      record.version,
                    );
                  else
                    await data.publishModel(
                      actor,
                      draft.recordId,
                      record.version,
                    );
                } catch (error) {
                  rethrowWorkspaceGone(error);
                  if (
                    error instanceof DataServiceError ||
                    error instanceof DataProcessingError
                  )
                    return failure(error.code);
                  throw error;
                }
                const after = (
                  await updateView(tx, actor.workspaceId, row)
                ).drafts.find((d) => d.recordId === draft.recordId);
                // Published, yet still reading earlier versions of its
                // inputs: the whole step is rolled back (thrown), so no
                // release the run reports as failed goes live.
                if (!after?.published)
                  throw new StepRefused(failure("store_update_draft_stale"));
                return { kind: "published", draft };
              },
              { isolationLevel: "serializable" },
            ),
          { retryable: isRetryableDataConflict },
        );
      const read = () => withWorkspace(deps.db, session, (tx) => readIn(tx));
      const before = await read();
      if (before.row.closedAt !== null) reject("store_update_closed", 409);
      let published = 0,
        failed: StoreTemplatePublishResult["failed"] = null;
      // At most one step per draft: each publishes the next one.
      for (let index = 0; index < before.view.drafts.length; index++) {
        const result = await step().catch((error: unknown) => {
          if (error instanceof StepRefused) return error.step;
          throw error;
        });
        if (result.kind === "done") break;
        if (result.kind === "failed") {
          failed = result.failed;
          break;
        }
        published++;
      }
      if (published)
        await withWorkspace(deps.db, session, (tx) =>
          insertAuditEvent(tx, {
            workspaceId: actor.workspaceId,
            actorUserId: actor.callerId,
            action: "store_template_update.drafts_published",
            target: updateId,
            metadata: {
              requestId,
              updateId,
              published,
              ...(failed ? { failed: failed.recordId } : {}),
            },
          }),
        );
      return { update: (await read()).view, published, failed };
    },
    /**
     * Closes an install's update without touching its drafts: they stay
     * ordinary drafts the customer edits, restores or publishes, and a new
     * update can be applied. Idempotent: closing a closed update is a no-op.
     */
    closeUpdate(
      actor: Actor,
      requestId: string,
      updateId: string,
    ): Promise<void> {
      return withWorkspace(
        deps.db,
        { workspaceId: actor.workspaceId, userId: actor.callerId },
        async (tx) => {
          // The install's lock: never half-way through an apply.
          await tx.execute(
            sql`select pg_advisory_xact_lock(hashtext('netrics.store_template'),hashtext(${actor.workspaceId + ":" + requestId}))`,
          );
          const [update] = await tx
            .select({
              id: schema.dataTemplateUpdates.id,
              closedAt: schema.dataTemplateUpdates.closedAt,
            })
            .from(schema.dataTemplateUpdates)
            .where(
              and(
                eq(schema.dataTemplateUpdates.workspaceId, actor.workspaceId),
                eq(schema.dataTemplateUpdates.requestId, requestId),
                eq(schema.dataTemplateUpdates.id, updateId),
              ),
            );
          // Another template's install (#876) is not this route's.
          if (!update || !(await installRow(tx, actor.workspaceId, requestId)))
            reject("store_template_update_not_found", 404);
          if (update.closedAt !== null) return;
          await tx
            .update(schema.dataTemplateUpdates)
            .set({ closedAt: now() })
            .where(
              and(
                eq(schema.dataTemplateUpdates.workspaceId, actor.workspaceId),
                eq(schema.dataTemplateUpdates.id, updateId),
              ),
            );
          await insertAuditEvent(tx, {
            workspaceId: actor.workspaceId,
            actorUserId: actor.callerId,
            action: "store_template_update.closed",
            target: updateId,
            metadata: { requestId, updateId },
          });
        },
      );
    },
    /**
     * Applies an update the customer reviewed (`basis`) with a choice for
     * every conflict and proposed removal; one serializable transaction
     * under the install's lock, so a second or concurrent apply of the same
     * plan finds the basis changed (store_update_stale).
     * Applies queue behind each other (APPLY_LOCK, #1322).
     */
    async apply(
      actor: Actor,
      requestId: string,
      body: StoreTemplateApplyRequest,
    ): Promise<StoreTemplateUpdate> {
      await prefetchIcons(actor, requestId);
      return applyUnderLock(actor, requestId, (tx) =>
        writeUpdate(tx, actor, requestId, body),
      );
    },
    /** The connections and app scope an install is built from. */
    scope(actor: Actor, requestId: string): Promise<StoreTemplateScope> {
      return withWorkspace(
        deps.db,
        { workspaceId: actor.workspaceId, userId: actor.callerId },
        async (tx) => {
          const install = await installRow(tx, actor.workspaceId, requestId);
          if (!install) reject("store_template_not_found", 404);
          const completion = await deriveInstallCompletion(
            tx,
            actor.workspaceId,
            requestId,
          );
          if (!completion.ok)
            reject("store_template_baseline_unavailable", 409);
          const { connections, appScope } = scopeOf(
            completion.inputs,
            completion.inputs.fixedProduct
              ? await currentMapping(tx, actor.workspaceId, requestId)
              : new Map(),
          );
          return { requestId, connections, appScope: appScope ?? null };
        },
      );
    },
    /**
     * The plan of changing an install's app scope: the same template
     * version built from the chosen connections and app scope. What the
     * scope derives is `scope` (no conflict), the preparations of removed
     * connections are proposed for removal; read-only.
     */
    async scopePlan(
      actor: Actor,
      requestId: string,
      choice: ScopeChoice,
    ): Promise<StoreTemplatePlan> {
      await prefetchIcons(actor, requestId, choice);
      return withWorkspace(
        deps.db,
        { workspaceId: actor.workspaceId, userId: actor.callerId },
        async (tx) => {
          const install = await installRow(tx, actor.workspaceId, requestId);
          if (!install) reject("store_template_not_found", 404);
          const rows = await recordRows(tx, actor.workspaceId, requestId);
          if (
            await updateToOffer(tx, actor.workspaceId, requestId, install, rows)
          )
            reject("store_template_update_available", 409);
          const computed = await planOrUnavailable(
            tx,
            actor.workspaceId,
            requestId,
            {
              inputs: await scopeInputs(
                tx,
                actor.workspaceId,
                requestId,
                choice,
                false,
              ),
            },
          );
          if (!computed) reject("store_template_baseline_unavailable", 409);
          return {
            requestId,
            fromVersion: computed.install.templateVersion,
            toVersion: computed.install.templateVersion,
            basis: computed.basis,
            summary: computed.summary,
            records: planRecords(
              computed.records.filter((record) => record.items.length > 0),
            ),
          };
        },
      );
    },
    /**
     * Changes an install's app scope like an update (apply): drafts for the
     * data the scope derives, the new connections' sources registered,
     * removed connections' records detached, the dashboard's app filter
     * through the updated copy; the stored inputs follow. Queues with
     * the applies (APPLY_LOCK, #1322).
     */
    async changeScope(
      actor: Actor,
      requestId: string,
      body: StoreTemplateScopeRequest,
    ): Promise<StoreTemplateUpdate> {
      await prefetchIcons(actor, requestId, {
        connections: body.connections,
        appScope: body.appScope,
      });
      return applyUnderLock(actor, requestId, (tx) =>
        writeUpdate(
          tx,
          actor,
          requestId,
          { basis: body.basis, decisions: body.decisions ?? [] },
          { connections: body.connections, appScope: body.appScope },
        ),
      );
    },
    list(actor: Actor): Promise<StoreTemplateInstallList> {
      return withWorkspace(
        deps.db,
        { workspaceId: actor.workspaceId, userId: actor.callerId },
        async (tx) => {
          const installs = await tx
            .select()
            .from(schema.dataTemplateInstalls)
            .where(
              and(
                eq(schema.dataTemplateInstalls.workspaceId, actor.workspaceId),
                eq(schema.dataTemplateInstalls.templateId, templateId),
              ),
            )
            .orderBy(
              asc(schema.dataTemplateInstalls.createdAt),
              asc(schema.dataTemplateInstalls.requestId),
            );
          const result: StoreTemplateInstallList["installs"] = [];
          for (const install of installs) {
            const rows = await recordRows(
              tx,
              actor.workspaceId,
              install.requestId,
            );
            const live = rows.filter((row) => row.detachedAt === null);
            const idsOf = (kind: Kind) =>
              live
                .filter((row) => row.kind === kind)
                .map((row) => row.recordId);
            const dashboardName = async () => {
              const dashboardId = idsOf("dashboard")[0];
              const [dashboard] = dashboardId
                ? await tx
                    .select({ name: schema.dashboards.name })
                    .from(schema.dashboards)
                    .where(
                      and(
                        eq(schema.dashboards.workspaceId, actor.workspaceId),
                        eq(schema.dashboards.id, dashboardId),
                      ),
                    )
                : [];
              return dashboard?.name;
            };
            // Its own stored inputs or result in a shape this server cannot
            // read (#1495): one entry that says so, its baseline
            // unavailable, nothing of the stored content; the other
            // installs as usual.
            if (!readableInstall(install)) {
              result.push({
                requestId: install.requestId,
                name: (await dashboardName()) ?? "",
                templateVersion: install.templateVersion,
                latestVersion: template.version,
                updateAvailable: false,
                newerVersion: false,
                summary: null,
                error: "store_template_baseline_unavailable",
                dashboardIds: idsOf("dashboard"),
                modelIds: idsOf("model"),
                preparationIds: idsOf("preparation"),
                openUpdate: null,
                lastUpdate: null,
                unreadable: true,
              });
              continue;
            }
            const computed = (await updateCandidate(
              tx,
              actor.workspaceId,
              install.requestId,
              install,
              rows,
              "lenient",
            ))
              ? await planOrUnavailable(
                  tx,
                  actor.workspaceId,
                  install.requestId,
                  undefined,
                  false,
                  // A list never fails for one install's identity.
                  "lenient",
                )
              : undefined;
            // A plan that changes nothing is no update (#625).
            const updateAvailable =
              computed === null ||
              (computed !== undefined && changesAnything(computed.records));
            const name = await dashboardName();
            const inputs = install.inputs as StoreTemplateInputs | null;
            // One unreadable update row leaves this install without its
            // updates; the other installs are listed as usual (#1306).
            let unreadable = false;
            const onUnreadable = () => {
              unreadable = true;
            };
            const openUpdate = await openUpdateOf(
              tx,
              actor.workspaceId,
              install.requestId,
              onUnreadable,
            );
            result.push({
              requestId: install.requestId,
              name: name ?? inputs?.name ?? "",
              templateVersion: computed
                ? builtFrom(install, rows, computed.records)
                : install.templateVersion,
              latestVersion: template.version,
              updateAvailable,
              newerVersion: isUpdateAvailable(install, rows, template.version),
              summary: updateAvailable ? (computed?.summary ?? null) : null,
              error:
                computed === null
                  ? "store_template_baseline_unavailable"
                  : null,
              dashboardIds: idsOf("dashboard"),
              modelIds: idsOf("model"),
              preparationIds: idsOf("preparation"),
              openUpdate,
              // The open update is the newest; read further only without one.
              lastUpdate:
                openUpdate ??
                (unreadable
                  ? null
                  : await lastUpdateOf(
                      tx,
                      actor.workspaceId,
                      install.requestId,
                      onUnreadable,
                    )),
              ...(unreadable ? { unreadable: true as const } : {}),
            });
          }
          return { installs: result };
        },
      );
    },
    async plan(actor: Actor, requestId: string): Promise<StoreTemplatePlan> {
      await prefetchIcons(actor, requestId);
      return withWorkspace(
        deps.db,
        { workspaceId: actor.workspaceId, userId: actor.callerId },
        async (tx) => {
          const install = await installRow(tx, actor.workspaceId, requestId);
          if (!install) reject("store_template_not_found", 404);
          const rows = await recordRows(tx, actor.workspaceId, requestId);
          if (
            !(await updateCandidate(
              tx,
              actor.workspaceId,
              requestId,
              install,
              rows,
              "fresh",
            ))
          )
            reject("store_template_up_to_date", 409);
          const computed = await planOrUnavailable(
            tx,
            actor.workspaceId,
            requestId,
          );
          if (!computed) reject("store_template_baseline_unavailable", 409);
          if (!changesAnything(computed.records))
            reject("store_template_up_to_date", 409);
          return {
            requestId,
            fromVersion: builtFrom(
              computed.install,
              computed.rows,
              computed.records,
            ),
            toVersion: template.version,
            basis: computed.basis,
            summary: computed.summary,
            records: planRecords(
              computed.records.filter((record) => record.items.length > 0),
            ),
          };
        },
      );
    },
  };
}
