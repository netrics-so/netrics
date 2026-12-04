"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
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
import {
  productChange,
  productsOf,
  productUnlink,
  storeApps,
  storeLinkChange,
  storeRenameChange,
  storeUnlinkChange,
  type Product,
  type Resource,
  type Source,
} from "@/lib/developer-products";
import { useLocale, useT } from "@/lib/i18n/client";
import { productSuggestions, type SuggestedBy } from "@/lib/product-links";
import { storeUpdatePath } from "@/lib/store-updates";
import {
  productSlideKey,
  runTemplateUpdate,
  type UpdateRun,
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
  /** Each with the products whose slides the change may remove. */
  touched: (StoreInstallRef & { dissolved: string[] })[];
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
    [outcomes, setOutcomes] = useState<Outcome[] | null>(null);
  const products = productsOf(read);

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
        slides: await Promise.all(
          removed.map((projectId) =>
            productSlideKey("project-", `product:${projectId}`),
          ),
        ),
      },
      ...(await Promise.all(
        followed.touched.map(async (entry) => ({
          template: "stores" as const,
          ...entry,
          slides: await Promise.all(
            entry.dissolved.map((productId) =>
              productSlideKey("app-", productId),
            ),
          ),
        })),
      )),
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
    return runTemplateUpdate(
      {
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
        swap: (updateId, key) =>
          swapStoreTemplateDashboard(workspaceId, updateId, key, template),
      },
      { canSwap, removeSlides },
    ).catch((cause: unknown): UpdateRun => ({
      kind: "review",
      reason: cause instanceof ApiError ? cause.code : "failed",
    }));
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
        touched.push({ ...entry, dissolved: step.dissolved });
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
          ...productUnlink(product),
        }),
      (installs) =>
        eachStore(installs, async (current) => {
          const request = storeUnlinkChange(current, apps);
          if (!request) return undefined;
          await linkStoreTemplateProducts(
            workspaceId,
            current.requestId,
            request,
          );
          return {
            product: null,
            dissolved: request.unlink!.map((entry) => entry.productId),
          };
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
          rename: { projectId: product.projectId, name },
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
                </span>
                <span className="actions">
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
                  {canRename ? (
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
        {form === null ? (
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
      {form?.kind === "rename" ? (
        <RenameForm
          key={form.projectId}
          product={products.find((p) => p.projectId === form.projectId)!}
          pending={pending}
          onCancel={() => setForm(null)}
          onRename={(product, name) => void rename(product, name)}
        />
      ) : form ? (
        <ProductForm
          key={form.kind === "edit" ? form.projectId : "add"}
          read={read}
          editing={
            form.kind === "edit"
              ? (products.find((p) => p.projectId === form.projectId) ?? null)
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
  const run = outcome.run;
  if (run.kind === "upToDate")
    return <>{t("outcome.upToDate", { install: outcome.install })}</>;
  if (run.kind === "done" && run.swapped)
    return <>{t("outcome.onScreens", { install: outcome.install })}</>;
  return (
    <>
      {run.kind === "done"
        ? t("outcome.copyReady", { install: outcome.install })
        : run.reason === "decisions"
          ? t("outcome.decisions", { install: outcome.install })
          : t("outcome.stopped", { install: outcome.install })}{" "}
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
function ProductForm({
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
  // The owner's own picks per source ("" = none); untouched sources follow
  // the suggestion, or what the product has.
  const [picks, setPicks] = useState<ReadonlyMap<string, string>>(() =>
    editing
      ? new Map(
          read.sources.map((source) => [
            source.connectionId,
            editing.resources.find(
              (entry) => entry.source.connectionId === source.connectionId,
            )?.resource.id ?? "",
          ]),
        )
      : new Map(),
  );
  const [alsoStores, setAlsoStores] = useState(true);
  // Ids chosen once, so a retry after a lost answer makes the same project
  // and the same App Portfolio products, never a second.
  const newProjectId = useRef(crypto.randomUUID());
  const storeProductIds = useRef(new Map<string, string>());
  const storeProductId = (install: string) => {
    let productId = storeProductIds.current.get(install);
    if (!productId) {
      productId = "product:" + crypto.randomUUID();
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
  const byId = (source: Source, resourceId: string) =>
    source.resources.find((resource) => resource.id === resourceId) ?? null;
  const chosen = new Map<string, Resource | null>(
    [...picks].map(([connectionId, resourceId]) => {
      const source = read.sources.find((s) => s.connectionId === connectionId);
      return [connectionId, source ? byId(source, resourceId) : null];
    }),
  );
  const suggestions = productSuggestions(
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
  const selected = new Map<string, string | null>(
    read.sources.map((source) => [
      source.connectionId,
      picks.has(source.connectionId)
        ? picks.get(source.connectionId) || null
        : (suggestions.get(source.connectionId)?.resource.id ?? null),
    ]),
  );
  const projectOf = new Map(read.projects.map((p) => [p.id, p.name]));
  const pickedResources = read.sources.flatMap((source) => {
    const resource = byId(source, selected.get(source.connectionId) ?? "");
    return resource ? [{ source, resource }] : [];
  });
  const apps = storeApps(pickedResources);
  const website = pickedResources.find(
    ({ source }) => source.connectorId === "vercel",
  );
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
    (editing ? true : pickedResources.length > 0);

  function save() {
    const change = productChange(
      read,
      projectId,
      // Every source is decided by the form: its pick, its suggestion, or
      // none.
      selected,
    );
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
        alsoStores && apps.length
          ? eachStore(installs, async (current, install) => {
              const step = storeLinkChange(
                current,
                apps,
                projectName,
                storeProductId(install.requestId),
              );
              if (!step) return undefined;
              // The products the apps leave: a slide each may go.
              const dissolved = step.request?.link
                ? [
                    ...new Set(
                      current.products
                        .filter((entry) =>
                          entry.apps.some((app) =>
                            apps.some(
                              (own) =>
                                own.connectionId === app.connectionId &&
                                own.appId === app.appId,
                            ),
                          ),
                        )
                        .map((entry) => entry.productId),
                    ),
                  ]
                : [];
              let products = current;
              if (step.request)
                products = await linkStoreTemplateProducts(
                  workspaceId,
                  current.requestId,
                  step.request,
                );
              // The website picked here is the product's website there.
              const product = products.products.find(
                (entry) => entry.productId === step.productId,
              );
              const known = website
                ? products.websites.some(
                    (entry) =>
                      entry.connectionId === website.source.connectionId &&
                      entry.projects.some(
                        (project) => project.id === website.resource.id,
                      ),
                  )
                : false;
              if (
                product &&
                website &&
                known &&
                (product.website?.connectionId !==
                  website.source.connectionId ||
                  product.website?.projectId !== website.resource.id)
              )
                await saveStoreTemplateProducts(
                  workspaceId,
                  current.requestId,
                  {
                    products: [
                      {
                        productId: product.productId,
                        pricing: product.pricing,
                        website: {
                          connectionId: website.source.connectionId,
                          projectId: website.resource.id,
                        },
                      },
                    ],
                  },
                );
              return { product: projectName, dissolved };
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
          const value = selected.get(source.connectionId) ?? "";
          const field = `${id}-${source.connectionId}`;
          return (
            <div className="field" key={source.connectionId}>
              <label htmlFor={field}>
                {connectors(`connectors.${source.connectorId}`)} · {source.name}
              </label>
              <select
                id={field}
                value={value}
                onChange={(event) =>
                  setPicks((current) =>
                    new Map(current).set(
                      source.connectionId,
                      event.target.value,
                    ),
                  )
                }
              >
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
      {apps.length && storeInstalls.length ? (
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
