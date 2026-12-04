"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import type { DeveloperProducts } from "@netrics/contracts";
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
import { ImpactList } from "@/components/data/publish-impact-dialog";
import {
  activeForm,
  CURRENT_MEMBERS,
  formSelection,
  productChange,
  productsOf,
  productUnlink,
  storeApps,
  storeProductChange,
  storeRenameChange,
  storeWebsiteChange,
  type Product,
  type Resource,
} from "@/lib/developer-products";
import { useLocale, useT } from "@/lib/i18n/client";
import { randomUuid } from "@/lib/uuid";
import { productSuggestions, type SuggestedBy } from "@/lib/product-links";
import { storeUpdatePath } from "@/lib/store-updates";
import {
  finishTemplateUpdate,
  prepareTemplateUpdate,
  type UpdateFinish,
  type UpdateRun,
  type UpdateRunApi,
} from "@/lib/template-update-run";

type Template = "developer" | "stores";
/** What a change did in one App Portfolio install; undefined: nothing. */
type StoreChange = (
  products: Awaited<ReturnType<typeof getStoreTemplateProducts>>,
  install: StoreInstallRef,
) => Promise<{ product: string | null; dissolved: string[] } | undefined>;
/** The App Portfolio installs a change touched, and what it said there. */
interface StoreSteps {
  outcomes: Outcome[];
  /** Each with the slides of products the change may remove. */
  touched: (StoreInstallRef & { slides: string[] })[];
}
/** An App Portfolio install of the workspace. */
export interface StoreInstallRef {
  requestId: string;
  name: string;
}
/** What one step of a change did, for the summary after it. */
type Outcome =
  | { kind: "linked" }
  | { kind: "store"; install: string; product: string | null }
  | { kind: "storeFailed"; install: string; message: string }
  | {
      kind: "update";
      template: Template;
      requestId: string;
      install: string;
      run: UpdateRun;
      /** What publishing and swapping did, once the owner confirmed. */
      finish?: UpdateFinish;
    };

/** The form: a new product, or the product of `projectId` being changed. */
type Form =
  | { kind: "add" }
  | { kind: "edit"; projectId: string }
  | { kind: "rename"; projectId: string };

/**
 * A Developer Portfolio's products (#879): each project with the resource
 * of every source that belongs to it, and the flow that adds one. The
 * owner names the project (a new one or one of the workspace's) and picks
 * per source the resource that belongs to it; the one whose domain
 * matches is suggested first, else the one named like it (#987). Saving
 * links them in one change, does the same for the App Portfolio when an
 * app is linked, and runs each dashboard update that has nothing to
 * decide, so the slide shows without a manual template update. Changing,
 * renaming and unlinking a product go the same way.
 */
export function DeveloperProductsView({
  workspaceId,
  install,
  initial,
  storeInstalls,
  canSwap,
  canCreateProject,
  canRename,
}: {
  workspaceId: string;
  install: { requestId: string; name: string };
  initial: DeveloperProducts;
  /** The workspace's App Portfolio installs. */
  storeInstalls: StoreInstallRef[];
  /** dashboards:update and devices:manage: the copy goes on the screens. */
  canSwap: boolean;
  canCreateProject: boolean;
  canRename: boolean;
}) {
  const t = useT("developerProducts"),
    connectors = useT("developerTemplate"),
    locale = useLocale(),
    router = useRouter(),
    id = useId();
  const [read, setRead] = useState(initial),
    [form, setForm] = useState<Form | null>(null),
    [pending, setPending] = useState(false),
    [error, setError] = useState<string | null>(null),
    [outcomes, setOutcomes] = useState<Outcome[] | null>(null),
    // The owner is asked once before anything is published or swapped.
    [asking, setAsking] = useState(false);
  const products = productsOf(read);
  // A form whose product is gone (unlinked, a refresh) closes with it.
  const open = activeForm(form, products);
  useEffect(() => {
    if (form && !open) setForm(null);
  }, [form, open]);
  const ready = (outcomes ?? []).filter(
    (
      outcome,
    ): outcome is Extract<Outcome, { kind: "update" }> & {
      run: Extract<UpdateRun, { kind: "ready" }>;
    } =>
      outcome.kind === "update" &&
      outcome.run.kind === "ready" &&
      !outcome.finish,
  );

  /**
   * Publishes the confirmed versions, makes the updated copies and puts
   * them on the screens, once the owner confirmed what was prepared.
   */
  async function publishAndSwap() {
    setPending(true);
    setAsking(false);
    const next: Outcome[] = [];
    for (const outcome of outcomes ?? []) {
      if (
        outcome.kind !== "update" ||
        outcome.run.kind !== "ready" ||
        outcome.finish
      ) {
        next.push(outcome);
        continue;
      }
      next.push({
        ...outcome,
        finish: await finishTemplateUpdate(
          updateApi(outcome.template, outcome.requestId),
          outcome.run,
          { canSwap },
        ).catch((cause: unknown): UpdateFinish => ({
          kind: "review",
          reason: cause instanceof ApiError ? cause.code : "failed",
        })),
      });
    }
    setOutcomes(next);
    setPending(false);
    router.refresh();
  }

  /**
   * Runs a change: the Developer Portfolio's first, then the App
   * Portfolio's that follow from it, then every touched install's update.
   */
  async function run(
    developer: () => Promise<DeveloperProducts>,
    store: (installs: StoreInstallRef[]) => Promise<StoreSteps>,
    /** Projects whose slides the change may remove. */
    removed: readonly string[] = [],
  ) {
    setPending(true);
    setError(null);
    setOutcomes(null);
    setAsking(false);
    try {
      const next = await developer();
      setRead(next);
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "developer_links_stale") {
        setError(t("stale"));
        const fresh = await getDeveloperProducts(
          workspaceId,
          install.requestId,
        ).catch(() => null);
        if (fresh) setRead(fresh);
      } else setError(apiErrorMessage(cause, locale));
      setPending(false);
      return false;
    }
    const done: Outcome[] = [{ kind: "linked" }];
    const followed = await store(storeInstalls);
    done.push(...followed.outcomes);
    for (const target of [
      {
        template: "developer" as const,
        ...install,
        // The slide keys the server named for these projects.
        slides: removed.flatMap((projectId) =>
          read.slides[projectId] ? [read.slides[projectId]] : [],
        ),
      },
      ...followed.touched.map((entry) => ({
        template: "stores" as const,
        ...entry,
        slides: entry.slides,
      })),
    ])
      done.push({
        kind: "update",
        template: target.template,
        requestId: target.requestId,
        install: target.name,
        run: await updateRun(
          target.template,
          target.requestId,
          new Set(target.slides),
        ),
      });
    setOutcomes(done);
    setAsking(
      done.some(
        (outcome) => outcome.kind === "update" && outcome.run.kind === "ready",
      ),
    );
    setPending(false);
    setForm(null);
    router.refresh();
    return true;
  }

  function updateRun(
    template: Template,
    requestId: string,
    removeSlides: ReadonlySet<string>,
  ) {
    return prepareTemplateUpdate(updateApi(template, requestId), {
      removeSlides,
    }).catch((cause: unknown): UpdateRun => ({
      kind: "review",
      reason: cause instanceof ApiError ? cause.code : "failed",
    }));
  }

  function updateApi(template: Template, requestId: string): UpdateRunApi {
    const api: UpdateRunApi = {
      plan: () => getStoreTemplatePlan(workspaceId, requestId, template),
      apply: (body) =>
        applyStoreTemplateUpdate(workspaceId, requestId, body, template),
      impact: (updateId) =>
        readStoreTemplateDraftsImpact(
          workspaceId,
          requestId,
          updateId,
          template,
        ),
      publish: (updateId, versions) =>
        publishStoreTemplateDrafts(
          workspaceId,
          requestId,
          updateId,
          { versions },
          template,
        ),
      copy: (updateId, key) =>
        createStoreTemplateCopy(workspaceId, updateId, key, {}, template),
      swap: (updateId: string, key: string) =>
        swapStoreTemplateDashboard(workspaceId, updateId, key, template),
    };
    return api;
  }

  /** Applies `change` to every App Portfolio install that has the apps. */
  async function eachStore(
    installs: StoreInstallRef[],
    change: StoreChange,
  ): Promise<StoreSteps> {
    const outcomes: Outcome[] = [],
      touched: StoreSteps["touched"] = [];
    for (const entry of installs) {
      try {
        const current = await getStoreTemplateProducts(
          workspaceId,
          entry.requestId,
        );
        const step = await change(current, entry);
        // undefined: the install has none of the apps.
        if (step === undefined) continue;
        // The slide keys of the products the apps left, as the server
        // named them (never hashed here: plain HTTP has no crypto.subtle).
        touched.push({
          ...entry,
          slides: step.dissolved.flatMap((productId) =>
            current.slides[productId] ? [current.slides[productId]] : [],
          ),
        });
        outcomes.push({
          kind: "store",
          install: entry.name,
          product: step.product,
        });
      } catch (cause) {
        outcomes.push({
          kind: "storeFailed",
          install: entry.name,
          message: apiErrorMessage(cause, locale),
        });
      }
    }
    return { outcomes, touched };
  }

  async function unlink(product: Product) {
    const apps = storeApps(product.resources);
    await run(
      () =>
        changeDeveloperProducts(workspaceId, install.requestId, {
          tables: read.tables,
          ...productUnlink(product, read),
        }),
      (installs) =>
        eachStore(installs, async (current) => {
          const step = storeProductChange(current, apps, [], product.name, "");
          if (!step) return undefined;
          if (step.request)
            await linkStoreTemplateProducts(
              workspaceId,
              current.requestId,
              step.request,
            );
          return { product: null, dissolved: step.dissolved };
        }),
      [product.projectId],
    );
  }

  async function rename(product: Product, name: string) {
    const apps = storeApps(product.resources);
    await run(
      () =>
        changeDeveloperProducts(workspaceId, install.requestId, {
          tables: read.tables,
          rename: { projectId: product.projectId, name, from: product.name },
        }),
      (installs) =>
        eachStore(installs, async (current) => {
          const request = storeRenameChange(current, apps, name);
          if (!request) return undefined;
          await linkStoreTemplateProducts(
            workspaceId,
            current.requestId,
            request,
          );
          return { product: name, dissolved: [] };
        }),
    );
  }

  return (
    <div className="store-template-form developer-products">
      <section className="card stack" aria-labelledby={`${id}-products`}>
        <h2 id={`${id}-products`}>{t("products")}</h2>
        <p className="muted">{t("productsHelp")}</p>
        {products.length ? (
          <ul className="store-product-links-list developer-products-list">
            {products.map((product) => (
              <li key={product.projectId}>
                <span>
                  <strong>{product.name}</strong>
                  <small className="help">
                    {product.resources
                      .map(
                        ({ source, resource }) =>
                          `${resource.name} (${connectors(`connectors.${source.connectorId}`)})`,
                      )
                      .join(" · ")}
                  </small>
                  {product.archived ? (
                    <small className="help">{t("archivedHint")}</small>
                  ) : null}
                </span>
                <span className="actions">
                  {product.archived ? null : (
                    <button
                      type="button"
                      disabled={pending}
                      aria-label={t("editNamed", { name: product.name })}
                      onClick={() =>
                        setForm({ kind: "edit", projectId: product.projectId })
                      }
                    >
                      {t("edit")}
                    </button>
                  )}
                  {canRename && !product.archived ? (
                    <button
                      type="button"
                      disabled={pending}
                      aria-label={t("renameNamed", { name: product.name })}
                      onClick={() =>
                        setForm({
                          kind: "rename",
                          projectId: product.projectId,
                        })
                      }
                    >
                      {t("rename")}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={pending}
                    aria-label={t("unlinkNamed", { name: product.name })}
                    onClick={() => void unlink(product)}
                  >
                    {t("unlink")}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">{t("none")}</p>
        )}
        {open === null ? (
          <div className="actions">
            <button
              type="button"
              className="primary"
              disabled={pending}
              onClick={() => {
                setOutcomes(null);
                setError(null);
                setForm({ kind: "add" });
              }}
            >
              {t("add")}
            </button>
          </div>
        ) : null}
      </section>
      {open?.kind === "rename" ? (
        <RenameForm
          key={open.projectId}
          product={products.find((p) => p.projectId === open.projectId)!}
          pending={pending}
          onCancel={() => setForm(null)}
          onRename={(product, name) => void rename(product, name)}
        />
      ) : open ? (
        <ProductForm
          key={open.kind === "edit" ? open.projectId : "add"}
          read={read}
          editing={
            open.kind === "edit"
              ? (products.find((p) => p.projectId === open.projectId) ?? null)
              : null
          }
          storeInstalls={storeInstalls}
          canCreateProject={canCreateProject}
          pending={pending}
          onCancel={() => setForm(null)}
          onSave={(save) => void run(save.developer, save.store, save.removed)}
          eachStore={eachStore}
          workspaceId={workspaceId}
          requestId={install.requestId}
        />
      ) : null}
      {pending ? (
        <p className="notice" role="status">
          {t("working")}
        </p>
      ) : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {outcomes ? (
        <section className="card stack" aria-labelledby={`${id}-done`}>
          <h2 id={`${id}-done`}>{t("doneTitle")}</h2>
          <ul className="developer-products-outcomes" role="status">
            {outcomes.map((outcome, index) => (
              <li key={index}>
                <OutcomeLine workspaceId={workspaceId} outcome={outcome} />
              </li>
            ))}
          </ul>
          {asking && ready.length ? (
            <div
              className="stack developer-products-confirm"
              role="group"
              aria-labelledby={`${id}-confirm`}
            >
              <p id={`${id}-confirm`}>
                <strong>
                  {canSwap ? t("publishQuestion") : t("publishQuestionNoSwap")}
                </strong>
              </p>
              {ready.map((outcome) =>
                outcome.run.publish ? (
                  <section key={outcome.requestId} className="stack">
                    <h3>{t("publishImpact", { install: outcome.install })}</h3>
                    <ImpactList
                      impact={outcome.run.publish.impact}
                      changedWidgetIds={new Set()}
                    />
                  </section>
                ) : (
                  <p key={outcome.requestId} className="help">
                    {t("publishNothing", { install: outcome.install })}
                  </p>
                ),
              )}
              <div className="actions">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => setAsking(false)}
                >
                  {t("publishLater")}
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={pending}
                  onClick={() => void publishAndSwap()}
                >
                  {canSwap ? t("publishConfirm") : t("publishConfirmNoSwap")}
                </button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

function OutcomeLine({
  workspaceId,
  outcome,
}: {
  workspaceId: string;
  outcome: Outcome;
}) {
  const t = useT("developerProducts");
  if (outcome.kind === "linked") return <>{t("outcome.linked")}</>;
  if (outcome.kind === "store")
    return (
      <>
        {outcome.product
          ? t("outcome.store", {
              install: outcome.install,
              product: outcome.product,
            })
          : t("outcome.storeUnlinked", { install: outcome.install })}
      </>
    );
  if (outcome.kind === "storeFailed")
    return (
      <>
        {t("outcome.storeFailed", {
          install: outcome.install,
          message: outcome.message,
        })}
      </>
    );
  const review = storeUpdatePath(
    workspaceId,
    outcome.requestId,
    outcome.template,
  );
  const { run, finish } = outcome,
    install = { install: outcome.install };
  if (run.kind === "upToDate") return <>{t("outcome.upToDate", install)}</>;
  if (finish?.kind === "done" && finish.swapped)
    return <>{t("outcome.onScreens", install)}</>;
  const reason = (code: string) =>
    code === "decisions"
      ? t("outcome.decisions", install)
      : code === "drafts"
        ? t("outcome.drafts", install)
        : t("outcome.stopped", install);
  return (
    <>
      {finish
        ? finish.kind === "done"
          ? t("outcome.copyReady", install)
          : reason(finish.reason)
        : run.kind === "ready"
          ? t("outcome.ready", install)
          : reason(run.reason)}{" "}
      <Link href={review}>{t("outcome.review")}</Link>
    </>
  );
}

function RenameForm({
  product,
  pending,
  onCancel,
  onRename,
}: {
  product: Product;
  pending: boolean;
  onCancel: () => void;
  onRename: (product: Product, name: string) => void;
}) {
  const t = useT("developerProducts"),
    id = useId();
  const [name, setName] = useState(product.name);
  return (
    <section className="card stack" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{t("renameTitle", { name: product.name })}</h2>
      <div className="field">
        <label htmlFor={`${id}-name`}>{t("projectName")}</label>
        <input
          id={`${id}-name`}
          maxLength={100}
          value={name}
          disabled={pending}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <p className="help">{t("renameHelp")}</p>
      <div className="actions">
        <button type="button" disabled={pending} onClick={onCancel}>
          {t("cancel")}
        </button>
        <button
          type="button"
          className="primary"
          disabled={
            pending || !name.trim() || name.trim() === product.name.trim()
          }
          onClick={() => onRename(product, name.trim())}
        >
          {t("renameSave")}
        </button>
      </div>
    </section>
  );
}

/**
 * Names the product and picks a resource per source. A source the owner
 * has not touched shows its suggestion (or, when changing a product, what
 * it has); "None" is a choice too.
 */
export function ProductForm({
  read,
  editing,
  storeInstalls,
  canCreateProject,
  pending,
  onCancel,
  onSave,
  eachStore,
  workspaceId,
  requestId,
}: {
  read: DeveloperProducts;
  editing: Product | null;
  storeInstalls: StoreInstallRef[];
  canCreateProject: boolean;
  pending: boolean;
  onCancel: () => void;
  onSave: (save: {
    developer: () => Promise<DeveloperProducts>;
    store: (installs: StoreInstallRef[]) => Promise<StoreSteps>;
    removed: string[];
  }) => void;
  eachStore: (
    installs: StoreInstallRef[],
    change: StoreChange,
  ) => Promise<StoreSteps>;
  workspaceId: string;
  requestId: string;
}) {
  const t = useT("developerProducts"),
    connectors = useT("developerTemplate"),
    locale = useLocale(),
    id = useId();
  const linked = new Set(productsOf(read).map((product) => product.projectId));
  const free = read.projects.filter((project) => !linked.has(project.id));
  const [mode, setMode] = useState<"new" | "existing">(
    canCreateProject || !free.length ? "new" : "existing",
  );
  const [name, setName] = useState("");
  const [existing, setExisting] = useState(free[0]?.id ?? "");
  // The sources the owner touched, with their pick ("" = none). Adding,
  // an untouched source follows its suggestion; changing, it keeps all of
  // its members.
  const [picks, setPicks] = useState<ReadonlyMap<string, string>>(
    () => new Map(),
  );
  const [alsoStores, setAlsoStores] = useState(true);
  // Ids chosen once, so a retry after a lost answer makes the same project
  // and the same App Portfolio products, never a second.
  const newProjectId = useRef(randomUuid());
  const storeProductIds = useRef(new Map<string, string>());
  const storeProductId = (install: string) => {
    let productId = storeProductIds.current.get(install);
    if (!productId) {
      productId = "product:" + randomUuid();
      storeProductIds.current.set(install, productId);
    }
    return productId;
  };
  const projectName = editing
    ? editing.name
    : mode === "new"
      ? name.trim()
      : (read.projects.find((project) => project.id === existing)?.name ?? "");
  const projectId = editing
    ? editing.projectId
    : mode === "new"
      ? newProjectId.current
      : existing;
  const chosen = new Map<string, Resource | null>(
    [...picks].map(([connectionId, resourceId]) => [
      connectionId,
      read.sources
        .find((source) => source.connectionId === connectionId)
        ?.resources.find((resource) => resource.id === resourceId) ?? null,
    ]),
  );
  // Suggestions only when adding: a product being changed keeps what the
  // owner leaves alone.
  const suggestions = editing
    ? new Map<string, { resource: Resource; by: SuggestedBy }>()
    : productSuggestions(
        projectName,
        read.sources.map((source) => ({
          id: source.connectionId,
          // A resource of another product is no suggestion.
          resources: source.resources.filter(
            (resource) =>
              resource.projectId === null || resource.projectId === projectId,
          ),
        })),
        chosen,
        locale,
      );
  const selection = formSelection({ read, editing, picks, suggestions });
  const projectOf = new Map(read.projects.map((p) => [p.id, p.name]));
  const appsBefore = editing ? storeApps(editing.resources) : [];
  const apps = storeApps(selection.resources);
  const websiteOf = (
    resources: readonly {
      source: { connectorId: string; connectionId: string };
      resource: { id: string };
    }[],
  ) => {
    const entry = resources.find(
      ({ source }) => source.connectorId === "vercel",
    );
    return entry
      ? {
          connectionId: entry.source.connectionId,
          projectId: entry.resource.id,
        }
      : null;
  };
  const websiteBefore = editing ? websiteOf(editing.resources) : null;
  const website = websiteOf(selection.resources);
  const nameTaken =
    mode === "new" &&
    !editing &&
    read.projects.some(
      (project) =>
        project.name.trim().toLocaleLowerCase(locale) ===
        projectName.toLocaleLowerCase(locale),
    );
  const ready =
    !pending &&
    projectName !== "" &&
    !nameTaken &&
    (editing || mode === "existing" || canCreateProject) &&
    (editing ? picks.size > 0 : selection.resources.length > 0);

  function save() {
    const change = productChange(read, projectId, selection.chosen);
    const create =
      !editing && mode === "new"
        ? { projectId: newProjectId.current, name: projectName }
        : undefined;
    onSave({
      developer: () =>
        changeDeveloperProducts(workspaceId, requestId, {
          tables: read.tables,
          ...(create ? { create } : {}),
          ...change,
        }),
      store: (installs) =>
        alsoStores && (apps.length || appsBefore.length)
          ? eachStore(installs, async (current, install) => {
              const step = storeProductChange(
                current,
                appsBefore,
                apps,
                projectName,
                storeProductId(install.requestId),
              );
              if (!step) return undefined;
              let products = current;
              if (step.request)
                products = await linkStoreTemplateProducts(
                  workspaceId,
                  current.requestId,
                  step.request,
                );
              // The website picked here is the product's website there;
              // one the form took away goes, one it never managed stays.
              const product = step.productId
                ? products.products.find(
                    (entry) => entry.productId === step.productId,
                  )
                : undefined;
              const next = product
                ? storeWebsiteChange(product, websiteBefore, website, (w) =>
                    products.websites.some(
                      (entry) =>
                        entry.connectionId === w.connectionId &&
                        entry.projects.some(
                          (project) => project.id === w.projectId,
                        ),
                    ),
                  )
                : undefined;
              if (product && next !== undefined)
                await saveStoreTemplateProducts(
                  workspaceId,
                  current.requestId,
                  {
                    products: [
                      {
                        productId: product.productId,
                        pricing: product.pricing,
                        website: next,
                      },
                    ],
                  },
                );
              return {
                product: step.productId ? projectName : null,
                dissolved: step.dissolved,
              };
            })
          : Promise.resolve({ outcomes: [], touched: [] }),
      // Projects the change takes resources from, and this one's when
      // changing it: their slides may go.
      removed: [
        ...new Set([
          ...change.link.flatMap((entry) => (entry.from ? [entry.from] : [])),
          ...change.unlink.map((entry) => entry.projectId),
        ]),
      ],
    });
  }

  const reason = (by: SuggestedBy) =>
    by === "domain" ? t("suggestedDomain") : t("suggestedName");
  return (
    <section className="card stack" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>
        {editing ? t("editTitle", { name: editing.name }) : t("addTitle")}
      </h2>
      {editing ? null : (
        <fieldset className="stack" disabled={pending}>
          <legend>{t("project")}</legend>
          {canCreateProject ? (
            <label className="checkbox-row">
              <input
                type="radio"
                name={`${id}-mode`}
                checked={mode === "new"}
                onChange={() => setMode("new")}
              />
              <span>{t("projectNew")}</span>
            </label>
          ) : null}
          {mode === "new" ? (
            <div className="field">
              <label htmlFor={`${id}-name`}>{t("projectName")}</label>
              <input
                id={`${id}-name`}
                maxLength={100}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
              {nameTaken ? <p className="help">{t("projectTaken")}</p> : null}
            </div>
          ) : null}
          {free.length ? (
            <label className="checkbox-row">
              <input
                type="radio"
                name={`${id}-mode`}
                checked={mode === "existing"}
                onChange={() => setMode("existing")}
              />
              <span>{t("projectExisting")}</span>
            </label>
          ) : null}
          {mode === "existing" && free.length ? (
            <div className="field">
              <label htmlFor={`${id}-existing`}>{t("projectPick")}</label>
              <select
                id={`${id}-existing`}
                value={existing}
                onChange={(event) => setExisting(event.target.value)}
              >
                {free.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </fieldset>
      )}
      <fieldset className="stack" disabled={pending}>
        <legend>{t("resources")}</legend>
        <p className="help">{t("resourcesHelp")}</p>
        {read.sources.map((source) => {
          const suggestion = picks.has(source.connectionId)
            ? undefined
            : suggestions.get(source.connectionId);
          const value = selection.value.get(source.connectionId) ?? "";
          const field = `${id}-${source.connectionId}`;
          const members = editing
            ? editing.resources.filter(
                (entry) => entry.source.connectionId === source.connectionId,
              )
            : [];
          return (
            <div className="field" key={source.connectionId}>
              <label htmlFor={field}>
                {connectors(`connectors.${source.connectorId}`)} · {source.name}
              </label>
              <select
                id={field}
                value={value}
                onChange={(event) =>
                  setPicks((current) => {
                    const next = new Map(current);
                    // Back to its members as they are: untouched again.
                    if (event.target.value === CURRENT_MEMBERS)
                      next.delete(source.connectionId);
                    else next.set(source.connectionId, event.target.value);
                    return next;
                  })
                }
              >
                {members.length > 1 ? (
                  <option value={CURRENT_MEMBERS}>
                    {t("currentMembers", {
                      names: members
                        .map(({ resource }) => resource.name)
                        .join(", "),
                    })}
                  </option>
                ) : null}
                <option value="">{t("noResource")}</option>
                {source.resources.map((resource) => (
                  <option key={resource.id} value={resource.id}>
                    {resource.projectId && resource.projectId !== projectId
                      ? t("resourceIn", {
                          name: resource.name,
                          project: projectOf.get(resource.projectId) ?? "",
                        })
                      : resource.name}
                  </option>
                ))}
              </select>
              {suggestion && value === suggestion.resource.id ? (
                <p className="help">{reason(suggestion.by)}</p>
              ) : null}
            </div>
          );
        })}
      </fieldset>
      {(apps.length || appsBefore.length) && storeInstalls.length ? (
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={alsoStores}
            disabled={pending}
            onChange={(event) => setAlsoStores(event.target.checked)}
          />
          <span>{t("alsoStores")}</span>
        </label>
      ) : null}
      <p className="help">{t("saveHelp")}</p>
      <div className="actions">
        <button type="button" disabled={pending} onClick={onCancel}>
          {t("cancel")}
        </button>
        <button
          type="button"
          className="primary"
          disabled={!ready}
          onClick={save}
        >
          {editing ? t("saveChanges") : t("save")}
        </button>
      </div>
    </section>
  );
}
