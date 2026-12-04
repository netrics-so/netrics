import type {
  DeveloperProducts,
  DeveloperProductsRequest,
  StoreTemplateLinksInput,
  StoreTemplateProducts,
} from "@netrics/contracts";

/**
 * The Developer Portfolio's add-a-product flow (#879), pure: the products
 * an install's links make, the change one form makes to them, and what the
 * same change means for an App Portfolio install's products (#783). Every
 * change is a delta on what the owner saw, so the server can refuse one
 * made on tables that changed since.
 */

export type Source = DeveloperProducts["sources"][number];
export type Resource = Source["resources"][number];

/** The connectors whose resources are apps (the App Portfolio's). */
export const STORE_CONNECTORS = ["app-store-connect", "google-play"] as const;
const isStore = (source: Pick<Source, "connectorId">) =>
  (STORE_CONNECTORS as readonly string[]).includes(source.connectorId);

/** A product: a workspace project with the resources linked to it. */
export interface Product {
  projectId: string;
  name: string;
  /** Archived, but still with a slide: it can only be unlinked. */
  archived: boolean;
  resources: { source: Source; resource: Resource }[];
}

/** The products, by name: each project some resource belongs to. */
export function productsOf(read: DeveloperProducts): Product[] {
  return read.projects
    .map((project) => ({
      projectId: project.id,
      name: project.name,
      archived: project.archived,
      resources: read.sources.flatMap((source) =>
        source.resources
          .filter((resource) => resource.projectId === project.id)
          .map((resource) => ({ source, resource })),
      ),
    }))
    .filter((product) => product.resources.length > 0);
}

/**
 * What the form changes (#879): per source, the resource chosen for the
 * product (null: none). A source left out of `chosen` keeps what it has.
 * A chosen resource not in the project yet is linked, with the project it
 * is in now (`from`); a resource of the product's that the choice replaces
 * is unlinked.
 */
export function productChange(
  read: DeveloperProducts,
  projectId: string,
  chosen: ReadonlyMap<string, string | null>,
): Pick<DeveloperProductsRequest, "link" | "unlink"> {
  const link: DeveloperProductsRequest["link"] = [];
  const unlink: DeveloperProductsRequest["unlink"] = [];
  for (const source of read.sources) {
    if (!chosen.has(source.connectionId)) continue;
    const pick = chosen.get(source.connectionId) ?? null;
    for (const resource of source.resources) {
      if (resource.id === pick) {
        if (resource.projectId !== projectId)
          link.push({
            connectionId: source.connectionId,
            resourceId: resource.id,
            projectId,
            from: resource.projectId,
          });
      } else if (resource.projectId === projectId)
        unlink.push({
          connectionId: source.connectionId,
          resourceId: resource.id,
          projectId,
        });
    }
  }
  return { link, unlink };
}

/**
 * A product's Unlink: the whole project, with the fingerprint of the
 * members the owner saw (the server unlinks every one of them, however
 * many, and refuses other members).
 */
export function productUnlink(
  product: Product,
  read: Pick<DeveloperProducts, "memberships">,
): Pick<DeveloperProductsRequest, "unlinkProject"> {
  return {
    unlinkProject: {
      projectId: product.projectId,
      members: read.memberships[product.projectId] ?? "",
    },
  };
}

/** The form's value of a source with several members it leaves alone. */
export const CURRENT_MEMBERS = "__current";

/**
 * What the add or change form decides (#879), from the sources the owner
 * touched (`picks`, "" for none):
 *
 * - `chosen`: the sources the change sets, for productChange. Adding, every
 *   source (its pick, else its suggestion, else none). Changing, only the
 *   touched ones: an untouched source keeps all its members.
 * - `resources`: what belongs to the product after it, per source: its
 *   pick, or (changing) its current members, or (adding) the suggestion.
 * - `value`: what each source's select shows.
 */
export function formSelection(input: {
  read: DeveloperProducts;
  /** The product being changed; null when adding. */
  editing: Product | null;
  picks: ReadonlyMap<string, string>;
  suggestions: ReadonlyMap<string, { resource: Resource }>;
}): {
  chosen: Map<string, string | null>;
  resources: { source: Source; resource: Resource }[];
  value: Map<string, string>;
} {
  const chosen = new Map<string, string | null>(),
    resources: { source: Source; resource: Resource }[] = [],
    value = new Map<string, string>();
  for (const source of input.read.sources) {
    const id = source.connectionId;
    const byId = (resourceId: string) =>
      source.resources.find((resource) => resource.id === resourceId);
    if (input.picks.has(id)) {
      const pick = input.picks.get(id) || null;
      chosen.set(id, pick);
      value.set(id, pick ?? "");
      const resource = pick ? byId(pick) : undefined;
      if (resource) resources.push({ source, resource });
      continue;
    }
    if (input.editing) {
      const members = input.editing.resources.filter(
        (entry) => entry.source.connectionId === id,
      );
      resources.push(...members);
      value.set(
        id,
        members.length > 1 ? CURRENT_MEMBERS : (members[0]?.resource.id ?? ""),
      );
      continue;
    }
    const suggested = input.suggestions.get(id)?.resource ?? null;
    chosen.set(id, suggested?.id ?? null);
    value.set(id, suggested?.id ?? "");
    if (suggested) resources.push({ source, resource: suggested });
  }
  return { chosen, resources, value };
}

/** The open form, or none once its product is gone (unlinked, a refresh). */
export function activeForm<
  F extends { kind: "add" } | { kind: string; projectId: string },
>(form: F | null, products: readonly Pick<Product, "projectId">[]): F | null {
  if (!form || form.kind === "add") return form;
  const projectId = (form as { projectId: string }).projectId;
  return products.some((product) => product.projectId === projectId)
    ? form
    : null;
}

/** The store apps among a product's resources, as the App Portfolio keys them. */
export function storeApps(
  resources: readonly { source: Source; resource: Resource }[],
): { connectionId: string; appId: string }[] {
  return resources
    .filter(({ source }) => isStore(source))
    .map(({ source, resource }) => ({
      connectionId: source.connectionId,
      appId: resource.id,
    }));
}

type StoreProduct = StoreTemplateProducts["products"][number];
type AppRef = { connectionId: string; appId: string };
const appKey = (app: AppRef) => `${app.connectionId}:${app.appId}`;
/** An app as a link request names it: its connection and id only. */
const appRef = ({ connectionId, appId }: AppRef): AppRef => ({
  connectionId,
  appId,
});
/** An app no product groups: its product is its own key. */
const alone = (product: StoreProduct) =>
  product.apps.length === 1 && product.productId === appKey(product.apps[0]!);

/** The apps among `apps` the install lists (its own), as request refs. */
export function installApps(
  products: StoreTemplateProducts,
  apps: readonly AppRef[],
): AppRef[] {
  const known = new Set(
    products.products.flatMap((product) => product.apps.map(appKey)),
  );
  return apps.filter((app) => known.has(appKey(app))).map(appRef);
}

/** The App Portfolio product that holds exactly these apps, if any. */
export function storeProductOf(
  products: StoreTemplateProducts,
  apps: readonly AppRef[],
): StoreProduct | null {
  if (!apps.length) return null;
  const wanted = new Set(apps.map(appKey));
  return (
    products.products.find(
      (product) =>
        product.apps.length === wanted.size &&
        product.apps.every((app) => wanted.has(appKey(app))),
    ) ?? null
  );
}

/** What a product change does in one App Portfolio install. */
export interface StoreChange {
  /** The link request; null when the install already holds the change. */
  request: StoreTemplateLinksInput | null;
  /** The product the apps are now; null when they were unlinked. */
  productId: string | null;
  /** Products the apps left, whose slides the change may remove. */
  dissolved: string[];
}

/**
 * The App Portfolio's side of a product change (#879): the product's apps
 * there before (`before`) and after (`after`), each the install's own
 * only. Unlinking all of them unlinks the product that held them; the same
 * apps under another name rename it; other apps make a new product of
 * them (the client's id, so a retry links the same product), and the old
 * group is unlinked when apps of it stay behind, so no two products of one
 * name are left. Apps are sent as `{connectionId, appId}`. Null when the
 * install has none of them, or nothing to do safely.
 */
export function storeProductChange(
  products: StoreTemplateProducts,
  before: readonly AppRef[],
  after: readonly AppRef[],
  name: string,
  productId: string,
): StoreChange | null {
  const prev = installApps(products, before),
    next = installApps(products, after);
  if (!prev.length && !next.length) return null;
  const found = storeProductOf(products, prev);
  const old = found && !alone(found) ? found : null;
  if (!next.length)
    return old
      ? {
          request: {
            tables: products.tables,
            unlink: [{ productId: old.productId, apps: old.apps.map(appRef) }],
          },
          productId: null,
          dissolved: [old.productId],
        }
      : null;
  const current = storeProductOf(products, next);
  if (current && !alone(current)) {
    // Another product already holds exactly these apps: it is reused, and
    // the old group (with the apps left behind) goes.
    const leaves = old && old.productId !== current.productId ? old : null;
    const rename =
      current.name === name
        ? []
        : [{ productId: current.productId, from: current.name, name }];
    return {
      productId: current.productId,
      dissolved: leaves ? [leaves.productId] : [],
      request:
        !rename.length && !leaves
          ? null
          : {
              tables: products.tables,
              ...(rename.length ? { rename } : {}),
              ...(leaves
                ? {
                    unlink: [
                      {
                        productId: leaves.productId,
                        apps: leaves.apps.map(appRef),
                      },
                    ],
                  }
                : {}),
            },
    };
  }
  const moving = new Set(next.map(appKey));
  const leftBehind =
    old && old.apps.some((app) => !moving.has(appKey(app))) ? old : null;
  return {
    productId,
    dissolved: [
      ...new Set([
        ...products.products
          .filter((product) =>
            product.apps.some((app) => moving.has(appKey(app))),
          )
          .map((product) => product.productId),
        ...(old ? [old.productId] : []),
      ]),
    ],
    request: {
      tables: products.tables,
      link: [{ productId, name, apps: next }],
      ...(leftBehind
        ? {
            unlink: [
              {
                productId: leftBehind.productId,
                apps: leftBehind.apps.map(appRef),
              },
            ],
          }
        : {}),
    },
  };
}

/** The App Portfolio rename that follows a product's (#879). */
export function storeRenameChange(
  products: StoreTemplateProducts,
  apps: readonly AppRef[],
  name: string,
): StoreTemplateLinksInput | null {
  const current = storeProductOf(products, installApps(products, apps));
  if (!current || alone(current) || current.name === name) return null;
  return {
    tables: products.tables,
    rename: [{ productId: current.productId, from: current.name, name }],
  };
}

type Website = { connectionId: string; projectId: string };
/**
 * The App Portfolio product's website after a change (#879): the website
 * picked in the form; none when the form's website was taken away and the
 * product still had it; undefined (left alone) when the form never
 * managed the product's website, or it already is so.
 */
export function storeWebsiteChange(
  product: Pick<StoreProduct, "website">,
  before: Website | null,
  after: Website | null,
  known: (website: Website) => boolean,
): Website | null | undefined {
  const same = (a: Website | null, b: Website | null) =>
    a?.connectionId === b?.connectionId && a?.projectId === b?.projectId;
  const now = product.website
    ? {
        connectionId: product.website.connectionId,
        projectId: product.website.projectId,
      }
    : null;
  if (after) return known(after) && !same(now, after) ? after : undefined;
  if (before && same(now, before)) return null;
  return undefined;
}
