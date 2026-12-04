"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import type {
  StoreTemplateLinksInput,
  StoreTemplateProducts,
} from "@netrics/contracts";
import {
  ApiError,
  apiErrorMessage,
  getStoreTemplateProducts,
  linkStoreTemplateProducts,
} from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";
import { randomUuid } from "@/lib/uuid";
import { linkSuggestions } from "@/lib/product-links";

type Product = StoreTemplateProducts["products"][number];
/** Products per link request, and apps per product (its contract). */
export const LINK_MAX = 100;
type App = Product["apps"][number];
const appKey = (app: Pick<App, "connectionId" | "appId">) =>
  app.connectionId + ":" + app.appId;

/** A product the mapping table links (not an app on its own). */
export const isLinked = (product: Product) =>
  !(
    product.apps.length === 1 && product.productId === appKey(product.apps[0]!)
  );

/**
 * A link change made on the tables `products` was read from: new products
 * of apps (`link`, each named after its first app, with the id the client
 * chose, so a retry links the same product) and products to unlink, each
 * with the apps the owner saw in it (a product with others since is
 * refused, to be reviewed again). Nothing else is sent: the other products
 * stay as they are.
 */
export function linkRequest(
  products: StoreTemplateProducts,
  link: readonly { productId: string; apps: readonly App[] }[],
  unlink: readonly Pick<Product, "productId" | "apps">[] = [],
): StoreTemplateLinksInput {
  return {
    tables: products.tables,
    link: link.map(({ productId, apps }) => ({
      productId,
      name: apps[0]!.name,
      apps: apps.map(({ connectionId, appId }) => ({ connectionId, appId })),
    })),
    unlink: unlink.map(({ productId, apps }) => ({
      productId,
      apps: apps.map(({ connectionId, appId }) => ({ connectionId, appId })),
    })),
  };
}

/**
 * The install wizard's "Link the same product across stores" on the
 * install page (#783): the linked products, and the apps of the same name
 * in different stores as suggestions, ticked, so one click confirms them.
 * Saved on their own, like the app identity; the app slides follow through
 * the dashboard update the changed apps offer. A change made on tables
 * edited meanwhile is refused: the section reads them again and says so.
 */
export function StoreProductLinks({
  workspaceId,
  requestId,
  products,
  accounts,
  fixedApp,
  blocked,
  updatePath,
  onLinked,
  onPending,
}: {
  workspaceId: string;
  requestId: string;
  products: StoreTemplateProducts;
  /** Connection names by id, to tell the stores' accounts apart. */
  accounts: ReadonlyMap<string, string>;
  /** The dashboard shows one app: its filter names the product. */
  fixedApp: boolean;
  /** Why linking waits (unsaved changes beside it); null: it does not. */
  blocked: string | null;
  /** Where the dashboard update is reviewed once the links changed. */
  updatePath: string;
  /** The products after a link, or read again after a refused one. */
  onLinked: (products: StoreTemplateProducts) => void;
  /** Whether a link is being saved, for the identity beside it. */
  onPending?: (pending: boolean) => void;
}) {
  const t = useT("storeTemplate"),
    locale = useLocale(),
    id = useId();
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set()),
    [pending, setPending] = useState(false),
    [error, setError] = useState<string | null>(null),
    [linked, setLinked] = useState(false);
  // A new product's id, chosen once per suggestion: a retry of the same
  // link (after a lost answer) links the same product, never a second.
  const productIds = useRef(new Map<string, string>());
  const productIdOf = (key: string) => {
    let productId = productIds.current.get(key);
    if (!productId) {
      productId = "product:" + randomUuid();
      productIds.current.set(key, productId);
    }
    return productId;
  };
  useEffect(() => {
    onPending?.(pending);
  }, [pending, onPending]);
  const store = (app: App) =>
    `${app.connectorId === "google-play" ? t("googlePlay") : t("appStoreConnect")} · ${
      accounts.get(app.connectionId) ?? app.connectionId
    }`;
  const groups = products.products.filter(isLinked);
  // Apps on the same website domain first, then of the same name (#987).
  const suggested = linkSuggestions(
    products.products
      .filter((product) => !isLinked(product))
      .map((product) => {
        const app = product.apps[0]!;
        return {
          ...app,
          key: appKey(app),
          source: app.connectorId,
          domains: products.domains[appKey(app)] ?? [],
        };
      }),
    locale,
  );
  const suggestions = suggested.map((group) => group.resources);
  const byDomain = new Set(
    suggested
      .filter((group) => group.by === "domain")
      .map((group) => group.resources[0]!.key),
  );
  // A link request makes at most LINK_MAX products of at most LINK_MAX
  // apps each: a larger group cannot be ticked, and past that many
  // products the rest wait for the next link.
  const wanted = suggestions.filter(
    (group) => group.length <= LINK_MAX && !skipped.has(group[0]!.key),
  );
  const chosen = wanted.slice(0, LINK_MAX);
  const chosenKeys = new Set(chosen.map((group) => group[0]!.key));
  const dataLink = (
    <p className="help">
      <Link href={`/workspaces/${workspaceId}/data`}>
        {t("editMappingLink")}
      </Link>
    </p>
  );
  async function save(body: StoreTemplateLinksInput) {
    setPending(true);
    setError(null);
    setLinked(false);
    try {
      const next = await linkStoreTemplateProducts(
        workspaceId,
        requestId,
        body,
      );
      setSkipped(new Set());
      productIds.current.clear();
      setLinked(true);
      onLinked(next);
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "store_links_stale") {
        // Someone changed the tables: show them as they are now.
        setError(t("linksStale"));
        const fresh = await getStoreTemplateProducts(
          workspaceId,
          requestId,
        ).catch(() => null);
        if (fresh) onLinked(fresh);
      } else setError(apiErrorMessage(cause, locale));
    } finally {
      setPending(false);
    }
  }
  if (fixedApp)
    return (
      <section className="card stack store-product-links">
        <h2>{t("links")}</h2>
        <p className="muted">{t("linksFixedApp")}</p>
        {dataLink}
      </section>
    );
  const busy = pending || blocked !== null;
  return (
    <section
      className="card stack store-product-links"
      aria-labelledby={`${id}-title`}
    >
      <h2 id={`${id}-title`}>{t("links")}</h2>
      <p className="muted">{t("linksHelp")}</p>
      {groups.length ? (
        <ul className="store-product-links-list">
          {groups.map((product) => (
            <li key={product.productId}>
              <span>
                <strong>{product.name}</strong>
                <small className="help">
                  {product.apps
                    .map((app) => `${app.name} (${store(app)})`)
                    .join(" · ")}
                </small>
              </span>
              <button
                type="button"
                disabled={busy || product.notEditable !== null}
                aria-label={t("unlinkNamed", { name: product.name })}
                onClick={() => void save(linkRequest(products, [], [product]))}
              >
                {t("unlink")}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">{t("linksNone")}</p>
      )}
      {suggestions.length ? (
        <fieldset className="stack" disabled={busy}>
          <legend>{t("linkSuggestions")}</legend>
          {suggestions.map((group) => {
            const key = group[0]!.key,
              tooLarge = group.length > LINK_MAX;
            return (
              <label className="checkbox-row" key={key}>
                <input
                  type="checkbox"
                  checked={chosenKeys.has(key)}
                  disabled={tooLarge}
                  onChange={(event) =>
                    setSkipped((current) => {
                      const next = new Set(current);
                      if (event.target.checked) next.delete(key);
                      else next.add(key);
                      return next;
                    })
                  }
                />
                <span>
                  {t(byDomain.has(key) ? "suggestionDomain" : "suggestion", {
                    name: group[0]!.name,
                  })}
                  <small className="help">
                    {tooLarge
                      ? t("linkTooManyApps", {
                          count: group.length,
                          max: LINK_MAX,
                        })
                      : group.map((app) => store(app)).join(" · ")}
                  </small>
                </span>
              </label>
            );
          })}
        </fieldset>
      ) : (
        <p className="muted">{t("linksNoSuggestions")}</p>
      )}
      {suggestions.length ? (
        <div className="actions">
          <button
            type="button"
            className="primary"
            disabled={busy || !chosen.length}
            onClick={() =>
              void save(
                linkRequest(
                  products,
                  chosen.map((apps) => ({
                    productId: productIdOf(apps[0]!.key),
                    apps,
                  })),
                ),
              )
            }
          >
            {pending
              ? t("linking")
              : t("linkConfirm", { count: chosen.length })}
          </button>
        </div>
      ) : null}
      {wanted.length > LINK_MAX ? (
        <p className="help">
          {t("linksTooMany", { count: wanted.length, max: LINK_MAX })}
        </p>
      ) : null}
      {blocked ? <p className="help">{blocked}</p> : null}
      {linked ? (
        <p className="notice" role="status">
          {t("linked")} <Link href={updatePath}>{t("linkedReview")}</Link>
        </p>
      ) : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
      {dataLink}
    </section>
  );
}
