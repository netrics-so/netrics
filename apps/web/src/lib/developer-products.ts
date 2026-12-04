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
  resources: { source: Source; resource: Resource }[];
}

/** The products, by name: each project some resource belongs to. */
export function productsOf(read: DeveloperProducts): Product[] {
  return read.projects
    .map((project) => ({
      projectId: project.id,
      name: project.name,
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

/** Every resource of a product, unlinked (the product's Unlink). */
export function productUnlink(
  product: Product,
): Pick<DeveloperProductsRequest, "unlink"> {
  return {
    unlink: product.resources.map(({ source, resource }) => ({
      connectionId: source.connectionId,
      resourceId: resource.id,
      projectId: product.projectId,
    })),
  };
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
const appKey = (app: { connectionId: string; appId: string }) =>
  `${app.connectionId}:${app.appId}`;

/** The App Portfolio product that holds exactly these apps, if any. */
export function storeProductOf(
  products: StoreTemplateProducts,
  apps: readonly { connectionId: string; appId: string }[],
): StoreProduct | null {
  const wanted = new Set(apps.map(appKey));
  return (
    products.products.find(
      (product) =>
        product.apps.length === wanted.size &&
        product.apps.every((app) => wanted.has(appKey(app))),
    ) ?? null
  );
}

/**
 * The App Portfolio change that makes `apps` one product named `name`
 * (#879): none when a product already holds exactly them under that name;
 * a rename when it holds them under another; else a new product of them
 * (with the client's id, so a retry links the same product). Only the
 * install's apps count; null when it has none of them.
 */
export function storeLinkChange(
  products: StoreTemplateProducts,
  apps: readonly { connectionId: string; appId: string }[],
  name: string,
  productId: string,
): { request: StoreTemplateLinksInput | null; productId: string } | null {
  const known = new Set(
    products.products.flatMap((product) => product.apps.map(appKey)),
  );
  const own = apps.filter((app) => known.has(appKey(app)));
  if (!own.length) return null;
  const current = storeProductOf(products, own);
  if (current && (current.productId.startsWith("product:") || own.length > 1))
    return {
      productId: current.productId,
      request:
        current.name === name
          ? null
          : {
              tables: products.tables,
              rename: [
                { productId: current.productId, from: current.name, name },
              ],
            },
    };
  return {
    productId,
    request: {
      tables: products.tables,
      link: [{ productId, name, apps: own }],
    },
  };
}

/**
 * The App Portfolio change that undoes a product's link (#879): the
 * product holding exactly its apps, unlinked with the apps as seen; null
 * when no linked product holds exactly them.
 */
export function storeUnlinkChange(
  products: StoreTemplateProducts,
  apps: readonly { connectionId: string; appId: string }[],
): StoreTemplateLinksInput | null {
  const current = apps.length ? storeProductOf(products, apps) : null;
  if (
    !current ||
    (current.apps.length === 1 &&
      current.productId === appKey(current.apps[0]!))
  )
    return null;
  return {
    tables: products.tables,
    unlink: [{ productId: current.productId, apps: current.apps }],
  };
}

/** The App Portfolio rename that follows a product's (#879). */
export function storeRenameChange(
  products: StoreTemplateProducts,
  apps: readonly { connectionId: string; appId: string }[],
  name: string,
): StoreTemplateLinksInput | null {
  const current = apps.length ? storeProductOf(products, apps) : null;
  if (!current || current.name === name) return null;
  if (
    current.apps.length === 1 &&
    current.productId === appKey(current.apps[0]!)
  )
    return null;
  return {
    tables: products.tables,
    rename: [{ productId: current.productId, from: current.name, name }],
  };
}
