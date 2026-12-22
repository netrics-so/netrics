"use client";

import type {
  DataImpact,
  DeveloperProducts,
  StoreTemplateProducts,
} from "@netrics/contracts";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useRouteRefresh } from "@/components/page/use-route-refresh";
import {
  ApiError,
  apiErrorMessage,
  applyStoreTemplateUpdate,
  changeDeveloperProducts,
  createStoreTemplateCopy,
  getDeveloperProducts,
  getStoreTemplatePlan,
  getStoreTemplateProducts,
  linkStoreTemplateProducts,
  publishStoreTemplateDrafts,
  readStoreTemplateDraftsImpact,
  saveStoreTemplateProducts,
  swapStoreTemplateDashboard,
} from "@/lib/api";
import {
  productsOf,
  productUnlink,
  storeApps,
  storeProductChange,
  storeRenameChange,
  storeWebsiteChange,
  type Source,
} from "@/lib/developer-products";
import { useLocale, useT } from "@/lib/i18n/client";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import type { Notice } from "@/lib/notify/notice-queue";
import { useNotify } from "@/lib/notify/notify-provider";
import { installUpdatePath } from "@/lib/store-updates";
import {
  finishTemplateUpdate,
  prepareTemplateUpdate,
  type UpdateFinish,
  type UpdateRun,
  type UpdateRunApi,
} from "@/lib/template-update-run";

/*
 * The state of a Developer Portfolio's products page (#879; stage 3,
 * plan Task 25): the products as last read, and every change to them.
 *
 * A change runs in three parts, as the old page did:
 * 1. the Developer Portfolio's own write (link, unlink, rename), on the
 *    tables as read; the caller awaits it (its flyout shows a failure, a
 *    409 `developer_links_stale` being the save conflict), and it is the
 *    only part a caller waits for;
 * 2. the App Portfolio's follow-up in every install that holds the
 *    product's apps (link, unlink, rename there);
 * 3. each touched install's dashboard update, prepared as drafts
 *    (prepareTemplateUpdate): nothing goes live before the owner confirms
 *    once, for all ready installs together (`publish`).
 *
 * Parts 2 and 3 run after the caller got its answer, under a progress
 * notice, and every install's row (`rows`) changes the moment its own step
 * finishes, so the page says what is done while the rest still runs
 * (#1282: the old page wrote its list only once everything was done).
 */

type Template = "developer" | "stores";

/** An App Portfolio install of the workspace. */
export interface StoreInstallRef {
  requestId: string;
  name: string;
}

type AppRef = { connectionId: string; appId: string };
type Website = { connectionId: string; projectId: string };

/** What a change does in the App Portfolio installs that hold its apps. */
export type StoreFollow =
  | {
      kind: "product";
      /** The product's apps before and after the change. */
      before: AppRef[];
      after: AppRef[];
      name: string;
      /** The product id to make in an install, the same on a retry. */
      productId: (installRequestId: string) => string;
      /** The product's website before and after (the form's Vercel pick). */
      websiteBefore: Website | null;
      website: Website | null;
    }
  | { kind: "unlink"; apps: AppRef[]; name: string }
  | { kind: "rename"; apps: AppRef[]; name: string };

type DeveloperRequest = Omit<
  Parameters<typeof changeDeveloperProducts>[2],
  "tables"
>;

/** A change of the products, built on the products as read. */
export interface ProductChange {
  /**
   * The request on `read` (the hook adds its tables) and the projects
   * whose slides the change may remove.
   */
  build(read: DeveloperProducts): {
    request: DeveloperRequest;
    removed: string[];
  };
  /** The App Portfolio's side, or null for none. */
  store: StoreFollow | null;
  /** The notice's title once everything ran: what was saved. */
  done: string;
}

/** One install's line of the last change. */
export interface StatusRow {
  key: string;
  install: string;
  template: Template;
  requestId: string;
  /** App Portfolio only: what the change did to its products. */
  store:
    | { kind: "linked"; product: string | null }
    | { kind: "failed"; message: string }
    | null;
  /** Its dashboard update: being prepared, how it ended, or none. */
  update: "preparing" | UpdateRun | null;
  /** After the owner confirmed: being published, or how it ended. */
  finish: "publishing" | UpdateFinish | null;
}

/** An install whose update is ready to publish. */
export interface ReadyInstall {
  requestId: string;
  name: string;
  /** What publishing changes; null when the update made no data drafts. */
  impact: DataImpact | null;
  changedWidgetIds: string[];
}

export interface ProductsOutcome {
  /** Installs whose update waits for the owner on its own page. */
  needsDecision: { requestId: string; name: string; href: string }[];
  /** Installs whose update is prepared and waits for one confirmation. */
  ready: ReadyInstall[];
}

type ReadyRow = StatusRow & {
  update: Extract<UpdateRun, { kind: "ready" }>;
};

const isReady = (row: StatusRow): row is ReadyRow =>
  typeof row.update === "object" &&
  row.update !== null &&
  row.update.kind === "ready" &&
  row.finish === null;

/** Whether the row's update waits on its own page (`declined`: Not now). */
export function needsDecision(row: StatusRow, declined: boolean): boolean {
  const { update, finish } = row;
  if (update === null || update === "preparing") return false;
  if (update.kind === "review") return true;
  if (update.kind !== "ready") return false;
  if (finish === null) return declined;
  if (finish === "publishing") return false;
  return finish.kind === "review" || !finish.swapped;
}

/** The outcome the page shows: what needs a decision, what is ready. */
export function outcomeOf(
  workspaceId: string,
  rows: readonly StatusRow[],
  options: { asking: boolean; running: boolean },
): ProductsOutcome | null {
  if (!rows.length) return null;
  const declined = !options.asking && !options.running;
  return {
    needsDecision: options.running
      ? []
      : rows
          .filter((row) => needsDecision(row, declined))
          .map((row) => ({
            requestId: row.requestId,
            name: row.install,
            href: installUpdatePath(workspaceId, {
              requestId: row.requestId,
              ...(row.template === "developer"
                ? { template: "developer" as const }
                : {}),
            }),
          })),
    ready: rows.filter(isReady).map((row) => ({
      requestId: row.requestId,
      name: row.install,
      impact: row.update.publish?.impact ?? null,
      // A template's drafts name no changed widgets: the impact lists
      // what reads them.
      changedWidgetIds: [],
    })),
  };
}

const needsYou = (row: StatusRow) =>
  row.store?.kind === "failed" ||
  (typeof row.update === "object" &&
    row.update !== null &&
    row.update.kind === "review");

/**
 * The notice once a change ran: what was saved (`title`), and only what is
 * true of the dashboards then: how many updates need the person (the
 * Banner's), how many are ready to publish (the question's), or that all
 * were up to date. Never "updated" before anything is published.
 */
export function changeNotice(
  rows: readonly StatusRow[],
  title: string,
  t: WebTranslator<"developerProducts">,
): Notice {
  const waiting = rows.filter(needsYou).length;
  const ready = rows.filter(isReady).length;
  const detail = [
    waiting ? t("notice.needYou", { count: waiting }) : null,
    ready ? t("notice.ready", { count: ready }) : null,
  ].filter((part): part is string => part !== null);
  return {
    kind: "success",
    title,
    detail: detail.length ? detail.join(" ") : t("notice.upToDate"),
  };
}

/** The notice once publishing ran over `rows` (the ones it published). */
export function publishNotice(
  rows: readonly StatusRow[],
  t: WebTranslator<"developerProducts">,
): Notice {
  const finished = rows.map((row) => row.finish);
  const stopped = finished.filter(
    (finish) => typeof finish === "object" && finish?.kind === "review",
  ).length;
  if (stopped)
    return {
      kind: "error",
      title: t("notice.publishStopped", { count: stopped }),
    };
  const notSwitched = finished.filter(
    (finish) =>
      typeof finish === "object" && finish?.kind === "done" && !finish.swapped,
  ).length;
  return {
    kind: "success",
    title: t("notice.published"),
    ...(notSwitched
      ? { detail: t("notice.notSwitched", { count: notSwitched }) }
      : {}),
  };
}

const isStale = (cause: unknown) =>
  cause instanceof ApiError && cause.code === "developer_links_stale";

const reviewOf = (cause: unknown): { kind: "review"; reason: string } => ({
  kind: "review",
  reason: cause instanceof ApiError ? cause.code : "failed",
});

export function useProducts(input: {
  workspaceId: string;
  requestId: string;
  /** The install's name, for its row. */
  name: string;
  initial: DeveloperProducts;
  /** The workspace's App Portfolio installs. */
  storeInstalls: readonly StoreInstallRef[];
  /** dashboards:update and devices:manage: publishing switches screens. */
  canSwap: boolean;
}) {
  const { workspaceId, requestId, name, initial, storeInstalls, canSwap } =
    input;
  const t = useT("developerProducts");
  const locale = useLocale();
  const notify = useNotify();
  const refreshRoute = useRouteRefresh();

  const [read, setReadState] = useState(initial);
  const readRef = useRef(initial);
  const setRead = useCallback((next: DeveloperProducts) => {
    readRef.current = next;
    setReadState(next);
  }, []);
  const [rows, setRowsState] = useState<StatusRow[]>([]);
  const rowsRef = useRef<StatusRow[]>([]);
  const setRows = useCallback((next: (rows: StatusRow[]) => StatusRow[]) => {
    rowsRef.current = next(rowsRef.current);
    setRowsState(rowsRef.current);
  }, []);
  const patchRow = useCallback(
    (key: string, patch: Partial<StatusRow>) =>
      setRows((current) =>
        current.map((row) => (row.key === key ? { ...row, ...patch } : row)),
      ),
    [setRows],
  );
  const [running, setRunning] = useState(false);
  // One change or publish at a time; a second press does nothing.
  const busy = useRef(false);
  const [asking, setAsking] = useState(false);

  // The page read again (router.refresh after a change, or another
  // visit): the newer products, unless a change of ours is under way.
  const seen = useRef(initial);
  useEffect(() => {
    if (seen.current === initial) return;
    seen.current = initial;
    if (!busy.current) setRead(initial);
  }, [initial, setRead]);

  const products = useMemo(() => productsOf(read), [read]);
  const sources: Source[] = read.sources;

  const updateApi = useCallback(
    (template: Template, target: string): UpdateRunApi => ({
      plan: () => getStoreTemplatePlan(workspaceId, target, template),
      apply: (body) =>
        applyStoreTemplateUpdate(workspaceId, target, body, template),
      impact: (updateId) =>
        readStoreTemplateDraftsImpact(workspaceId, target, updateId, template),
      publish: (updateId, versions) =>
        publishStoreTemplateDrafts(
          workspaceId,
          target,
          updateId,
          { versions },
          template,
        ),
      copy: (updateId, key) =>
        createStoreTemplateCopy(workspaceId, updateId, key, {}, template),
      swap: (updateId, key) =>
        swapStoreTemplateDashboard(workspaceId, updateId, key, template),
    }),
    [workspaceId],
  );

  /** What `follow` does in one App Portfolio install; undefined: nothing. */
  async function storeStep(
    follow: StoreFollow,
    current: StoreTemplateProducts,
    install: StoreInstallRef,
  ): Promise<{ product: string | null; dissolved: string[] } | undefined> {
    const link = (request: Parameters<typeof linkStoreTemplateProducts>[2]) =>
      linkStoreTemplateProducts(workspaceId, current.requestId, request);
    if (follow.kind === "unlink") {
      const step = storeProductChange(
        current,
        follow.apps,
        [],
        follow.name,
        "",
      );
      if (!step) return undefined;
      if (step.request) await link(step.request);
      return { product: null, dissolved: step.dissolved };
    }
    if (follow.kind === "rename") {
      const request = storeRenameChange(current, follow.apps, follow.name);
      if (!request) return undefined;
      await link(request);
      return { product: follow.name, dissolved: [] };
    }
    const step = storeProductChange(
      current,
      follow.before,
      follow.after,
      follow.name,
      follow.productId(install.requestId),
    );
    if (!step) return undefined;
    let after = current;
    if (step.request) after = await link(step.request);
    // The website picked in the form is the product's website there; one
    // the form took away goes, one it never managed stays.
    const product = step.productId
      ? after.products.find((entry) => entry.productId === step.productId)
      : undefined;
    const website = product
      ? storeWebsiteChange(product, follow.websiteBefore, follow.website, (w) =>
          after.websites.some(
            (entry) =>
              entry.connectionId === w.connectionId &&
              entry.projects.some((project) => project.id === w.projectId),
          ),
        )
      : undefined;
    if (product && website !== undefined)
      await saveStoreTemplateProducts(workspaceId, current.requestId, {
        products: [
          { productId: product.productId, pricing: product.pricing, website },
        ],
      });
    return {
      product: step.productId ? follow.name : null,
      dissolved: step.dissolved,
    };
  }

  /** Parts 2 and 3 of a change, each row settling as its step does. */
  async function follow(
    change: ProductChange,
    before: DeveloperProducts,
    removed: readonly string[],
  ): Promise<void> {
    const own = `developer:${requestId}`;
    setRows(() => [
      {
        key: own,
        install: name,
        template: "developer",
        requestId,
        store: null,
        update: "preparing",
        finish: null,
      },
    ]);
    const touched: {
      key: string;
      template: Template;
      requestId: string;
      slides: string[];
    }[] = [
      {
        key: own,
        template: "developer",
        requestId,
        // The slide keys the server named for these projects.
        slides: removed.flatMap((projectId) =>
          before.slides[projectId] ? [before.slides[projectId]] : [],
        ),
      },
    ];
    for (const install of change.store ? storeInstalls : []) {
      const key = `stores:${install.requestId}`;
      try {
        const current = await getStoreTemplateProducts(
          workspaceId,
          install.requestId,
        );
        const step = await storeStep(change.store!, current, install);
        // undefined: the install has none of the apps.
        if (step === undefined) continue;
        touched.push({
          key,
          template: "stores",
          requestId: install.requestId,
          // The slide keys of the products the apps left, as the server
          // named them (never hashed here: plain HTTP has no crypto.subtle).
          slides: step.dissolved.flatMap((productId) =>
            current.slides[productId] ? [current.slides[productId]] : [],
          ),
        });
        setRows((current) => [
          ...current,
          {
            key,
            install: install.name,
            template: "stores",
            requestId: install.requestId,
            store: { kind: "linked", product: step.product },
            update: "preparing",
            finish: null,
          },
        ]);
      } catch (cause) {
        setRows((current) => [
          ...current,
          {
            key,
            install: install.name,
            template: "stores",
            requestId: install.requestId,
            store: { kind: "failed", message: apiErrorMessage(cause, locale) },
            update: null,
            finish: null,
          },
        ]);
      }
    }
    for (const target of touched) {
      const prepare = () =>
        prepareTemplateUpdate(updateApi(target.template, target.requestId), {
          removeSlides: new Set(target.slides),
        }).catch(reviewOf);
      let run = await prepare();
      // A bounded workaround for #1322: the server sometimes answers the
      // apply 409 version_conflict with no concurrent change. The apply is
      // one transaction, so nothing was applied: plan and apply once more,
      // exactly once. Not for store_update_stale (another person's change
      // moved the update): that stays the update page's. Goes with #1322.
      if (run.kind === "review" && run.reason === "version_conflict")
        run = await prepare();
      patchRow(target.key, { update: run });
    }
  }

  /**
   * Runs `change`: resolves once the Developer Portfolio's write is done
   * (rejects with its failure, nothing else run), and goes on with the
   * App Portfolio and the dashboard updates. `reread`: on the products as
   * the server has them now ("Save mine anyway").
   */
  async function run(
    change: ProductChange,
    options: {
      reread?: boolean;
      /**
       * Who tells a failed write: the caller (a flyout's conflict choice
       * or error Banner, the default) or this notice (Unlink, which has
       * no flyout). Told once either way.
       */
      failure?: "caller" | "notice";
    } = {},
  ): Promise<void> {
    if (busy.current) throw new Error(t("busyReason"));
    busy.current = true;
    setRunning(true);
    setAsking(false);
    setRows(() => []);
    const notice = notify({ kind: "progress", title: t("notice.working") });
    let base: DeveloperProducts;
    let removed: string[];
    try {
      base = options.reread
        ? await getDeveloperProducts(workspaceId, requestId)
        : readRef.current;
      if (options.reread) setRead(base);
      const built = change.build(base);
      removed = built.removed;
      setRead(
        await changeDeveloperProducts(workspaceId, requestId, {
          tables: base.tables,
          ...built.request,
        }),
      );
    } catch (cause) {
      if (options.failure === "notice")
        notice.update({
          kind: "error",
          title: isStale(cause)
            ? t("notice.stale")
            : t("notice.failed", { message: apiErrorMessage(cause, locale) }),
        });
      else notice.dismiss();
      busy.current = false;
      setRunning(false);
      throw cause;
    }
    void (async () => {
      try {
        await follow(change, base, removed);
        notice.update(changeNotice(rowsRef.current, change.done, t));
      } catch (cause) {
        notice.update({ kind: "error", title: apiErrorMessage(cause, locale) });
      } finally {
        busy.current = false;
        setRunning(false);
        // Ask once, for every install that is ready.
        setAsking(rowsRef.current.some(isReady));
        refreshRoute();
      }
    })();
  }

  const productOf = (projectId: string, from: DeveloperProducts) =>
    productsOf(from).find((product) => product.projectId === projectId);

  /** Reads the products again (after a stale answer, "Load theirs"). */
  async function reload(): Promise<void> {
    setRead(await getDeveloperProducts(workspaceId, requestId));
  }

  /** A product's Unlink, after the question: true once it is unlinked. */
  async function unlink(projectId: string): Promise<boolean> {
    const product = productOf(projectId, readRef.current);
    if (!product) return false;
    const apps = storeApps(product.resources);
    try {
      await run(
        {
          build: (from) => ({
            request: productUnlink(productOf(projectId, from) ?? product, from),
            removed: [projectId],
          }),
          store: { kind: "unlink", apps, name: product.name },
          done: t("notice.unlinked", { name: product.name }),
        },
        { failure: "notice" },
      );
      return true;
    } catch (cause) {
      // The notice told it; a stale answer shows the products as they are.
      if (isStale(cause)) await reload().catch(() => undefined);
      return false;
    }
  }

  /** Renames a product; rejects with the write's failure (the flyout's). */
  function rename(
    projectId: string,
    next: string,
    options: { reread?: boolean } = {},
  ): Promise<void> {
    const product = productOf(projectId, readRef.current);
    if (!product) return Promise.reject(new Error(t("productGone")));
    return run(
      {
        build: (from) => ({
          request: {
            rename: {
              projectId,
              name: next,
              from: productOf(projectId, from)?.name ?? product.name,
            },
          },
          removed: [],
        }),
        store: {
          kind: "rename",
          apps: storeApps(product.resources),
          name: next,
        },
        done: t("notice.saved"),
      },
      options,
    );
  }

  /** Publishes every ready install's update, once; each row as it ends. */
  async function publish(): Promise<void> {
    if (busy.current) return;
    const ready = rowsRef.current.filter(isReady);
    if (!ready.length) return;
    busy.current = true;
    setRunning(true);
    setAsking(false);
    const notice = notify({ kind: "progress", title: t("notice.publishing") });
    try {
      for (const row of ready) {
        patchRow(row.key, { finish: "publishing" });
        const finish = await finishTemplateUpdate(
          updateApi(row.template, row.requestId),
          row.update,
          { canSwap },
        ).catch(reviewOf);
        patchRow(row.key, { finish });
      }
    } finally {
      const keys = new Set(ready.map((row) => row.key));
      notice.update(
        publishNotice(
          rowsRef.current.filter((row) => keys.has(row.key)),
          t,
        ),
      );
      busy.current = false;
      setRunning(false);
      refreshRoute();
    }
  }

  const outcome = outcomeOf(workspaceId, rows, { asking, running });

  return {
    read,
    products,
    sources,
    /** A change or a publish is under way. */
    saving: running,
    rows,
    outcome,
    /** The one publish question is open. */
    asking,
    save: run,
    rename,
    unlink,
    reload,
    publish,
    /** "Not now": the ready updates wait on their own pages. */
    decline: () => setAsking(false),
    dismissOutcome: () => {
      if (busy.current) return;
      setAsking(false);
      setRows(() => []);
    },
  };
}

export type Products = ReturnType<typeof useProducts>;
