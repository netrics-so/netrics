"use client";
import Link from "next/link";
import { useId, useState } from "react";
import type {
  StoreTemplateLinksRequest,
  StoreTemplateProducts,
} from "@netrics/contracts";
import { apiErrorMessage, linkStoreTemplateProducts } from "@/lib/api";
import { useLocale, useT } from "@/lib/i18n/client";
import { sameNameSuggestions } from "@/lib/product-links";

type Product = StoreTemplateProducts["products"][number];
type App = Product["apps"][number];
const appKey = (app: Pick<App, "connectionId" | "appId">) =>
  app.connectionId + ":" + app.appId;

/** A product the mapping table links (not an app on its own). */
export const isLinked = (product: Product) =>
  !(
    product.apps.length === 1 && product.productId === appKey(product.apps[0]!)
  );

/**
 * The products a link request keeps: every linked product as it is, plus
 * `added` (groups of apps, each named after its first app).
 */
export function linkRequest(
  products: readonly Product[],
  added: readonly (readonly App[])[],
  without: string | null = null,
): StoreTemplateLinksRequest {
  return {
    products: [
      ...products
        .filter((product) => isLinked(product) && product.productId !== without)
        .map((product) => ({
          productId: product.productId,
          name: product.name,
          apps: product.apps.map(({ connectionId, appId }) => ({
            connectionId,
            appId,
          })),
        })),
      ...added.map((apps) => ({
        name: apps[0]!.name,
        apps: apps.map(({ connectionId, appId }) => ({ connectionId, appId })),
      })),
    ],
  };
}

/**
 * The install wizard's "Link the same product across stores" on the
 * install page (#783): the linked products, and the apps of the same name
 * in different stores as suggestions, ticked, so one click confirms them.
 * Saved on their own, like the app identity; the app slides follow through
 * the dashboard update the changed apps offer.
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
  onLinked: (products: StoreTemplateProducts) => void;
}) {
  const t = useT("storeTemplate"),
    locale = useLocale(),
    id = useId();
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set()),
    [pending, setPending] = useState(false),
    [error, setError] = useState<string | null>(null),
    [linked, setLinked] = useState(false);
  const store = (app: App) =>
    `${app.connectorId === "google-play" ? t("googlePlay") : t("appStoreConnect")} · ${
      accounts.get(app.connectionId) ?? app.connectionId
    }`;
  const groups = products.products.filter(isLinked);
  const suggestions = sameNameSuggestions(
    products.products
      .filter((product) => !isLinked(product))
      .map((product) => {
        const app = product.apps[0]!;
        return { ...app, key: appKey(app), source: app.connectorId };
      }),
    locale,
  );
  const chosen = suggestions.filter((group) => !skipped.has(group[0]!.key));
  const notEditable = groups.some((product) => product.notEditable);
  const dataLink = (
    <p className="help">
      <Link href={`/workspaces/${workspaceId}/data`}>
        {t("editMappingLink")}
      </Link>
    </p>
  );
  async function save(body: StoreTemplateLinksRequest) {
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
      setLinked(true);
      onLinked(next);
    } catch (cause) {
      setError(apiErrorMessage(cause, locale));
    } finally {
      setPending(false);
    }
  }
  if (fixedApp || notEditable)
    return (
      <section className="card stack store-product-links">
        <h2>{t("links")}</h2>
        <p className="muted">
          {fixedApp ? t("linksFixedApp") : t("linksNotEditable")}
        </p>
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
                disabled={busy}
                aria-label={t("unlinkNamed", { name: product.name })}
                onClick={() =>
                  void save(
                    linkRequest(products.products, [], product.productId),
                  )
                }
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
            const key = group[0]!.key;
            return (
              <label className="checkbox-row" key={key}>
                <input
                  type="checkbox"
                  checked={!skipped.has(key)}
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
                  {t("suggestion", { name: group[0]!.name })}
                  <small className="help">
                    {group.map((app) => store(app)).join(" · ")}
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
            onClick={() => void save(linkRequest(products.products, chosen))}
          >
            {pending
              ? t("linking")
              : t("linkConfirm", { count: chosen.length })}
          </button>
        </div>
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
