"use client";

import { useEffect, useRef, useState } from "react";

import type {
  StoreTemplateLinksInput,
  StoreTemplateProducts,
} from "@netrics/contracts";

import {
  goneBy,
  kept,
  SAVED,
  useSaveConflict,
} from "@/components/data/editor/use-save-conflict";
import {
  apiErrorMessage,
  getStoreTemplateProducts,
  linkStoreTemplateProducts,
} from "@/lib/api";
import { useLocale } from "@/lib/i18n/client";
import { linkSuggestions } from "@/lib/product-links";
import { randomUuid } from "@/lib/uuid";

/*
 * The Products tab of an installed App Portfolio (plan Task 24; #783,
 * #987), apart from its markup: the products that link apps across
 * stores, and the apps of no link yet that belong together (on one
 * website domain, then of one name) as suggestions, ticked. One form:
 * untick a suggestion to leave it out, untick a linked product to unlink
 * it, and Save sends the whole change as one link request on the tables
 * it was made on. The app slides follow through the dashboard update the
 * changed apps offer.
 *
 * It knows nothing of the other two tabs (use-install-scope.ts,
 * use-product-identity.ts).
 *
 * Unsaved: a suggestion unticked or a link marked to unlink, the
 * person's own choices; the ticked suggestions are the page's proposal,
 * offered again on the next visit, so they alone guard nothing.
 *
 * A conflict: the tables changed since they were read (409
 * store_links_stale). The draft stays as it is and useSaveConflict asks:
 * "Load theirs" reads the products again (the draft goes), "Save mine
 * anyway" reads the tables again and sends the same change on them.
 */

type Product = StoreTemplateProducts["products"][number];
type App = Product["apps"][number];

/** Products per link request, and apps per product (its contract). */
export const LINK_MAX = 100;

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
  products: Pick<StoreTemplateProducts, "tables">,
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
 * Products in a stable order (the API's follows ids): by name, then by
 * store, then by id.
 */
export function byName(
  products: readonly Product[],
  locale: string,
): Product[] {
  const collator = new Intl.Collator(locale, { sensitivity: "base" });
  return [...products].sort(
    (a, b) =>
      collator.compare(a.name, b.name) ||
      collator.compare(
        a.apps[0]?.connectorId ?? "",
        b.apps[0]?.connectorId ?? "",
      ) ||
      (a.productId < b.productId ? -1 : a.productId > b.productId ? 1 : 0),
  );
}

/** A suggested link: apps of no link yet that seem to be one product. */
export type LinkSuggestion = {
  /** Its first app's key: what ticks it. */
  key: string;
  /** Its first app's name, which the new product takes. */
  name: string;
  apps: App[];
  /** On one website domain (else: of one name). */
  byDomain: boolean;
  /** More apps than one link takes: it cannot be ticked here. */
  tooLarge: boolean;
  /** Ticked, and within the LINK_MAX of one request. */
  chosen: boolean;
};

/** The suggestions of `products`, the ones the person left out unticked. */
export function suggestionsOf(
  products: StoreTemplateProducts,
  skipped: ReadonlySet<string>,
  locale: string,
): { suggestions: LinkSuggestion[]; wanted: number } {
  const suggested = linkSuggestions(
    byName(products.products, locale)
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
  // A link request makes at most LINK_MAX products of at most LINK_MAX
  // apps each: a larger group cannot be ticked, and past that many
  // products the rest wait for the next save.
  let room = LINK_MAX;
  let wanted = 0;
  const suggestions = suggested.map((group) => {
    const first = group.resources[0]!;
    const tooLarge = group.resources.length > LINK_MAX;
    const ticked = !tooLarge && !skipped.has(first.key);
    if (ticked) wanted += 1;
    const chosen = ticked && room > 0;
    if (chosen) room -= 1;
    return {
      key: first.key,
      name: first.name,
      apps: group.resources.map(
        ({ connectionId, appId, name, connectorId }) => ({
          connectionId,
          appId,
          name,
          connectorId,
        }),
      ),
      byDomain: group.by === "domain",
      tooLarge,
      chosen,
    };
  });
  return { suggestions, wanted };
}

/**
 * The draft's links and unlinks, checked against products read again
 * after a conflict: a link fits while each of its apps is still an app on
 * its own (no one linked it meanwhile), an unlink while the product still
 * has the apps the person saw. All fit: the request on the fresh tables
 * (the draft as shown, nothing of theirs undone). Else the names of what
 * changed, and nothing is sent.
 */
export function draftOnFresh(
  fresh: StoreTemplateProducts,
  links: readonly { productId: string; name: string; apps: readonly App[] }[],
  unlinks: readonly Pick<Product, "productId" | "name" | "apps">[],
): { request: StoreTemplateLinksInput } | { changed: string[] } {
  const alone = new Set(
    fresh.products
      .filter((product) => !isLinked(product))
      .map((product) => appKey(product.apps[0]!)),
  );
  const changed: string[] = [];
  for (const link of links)
    if (!link.apps.every((app) => alone.has(appKey(app))))
      changed.push(link.name);
  for (const unlink of unlinks) {
    const now = fresh.products.find(
      (product) => product.productId === unlink.productId,
    );
    const same =
      now &&
      now.apps.length === unlink.apps.length &&
      unlink.apps.every((app) =>
        now.apps.some((other) => appKey(other) === appKey(app)),
      );
    if (!same) changed.push(unlink.name);
  }
  return changed.length
    ? { changed }
    : { request: linkRequest(fresh, links, unlinks) };
}

export type ProductLinksInput = {
  workspaceId: string;
  requestId: string;
  /** The install's products as the page read them. */
  products: StoreTemplateProducts;
  /** The way out when the install is gone (Back to Templates). */
  leave: { label: string; onLeave: () => void };
  /**
   * What "Save mine anyway" says when the draft no longer fits the
   * products as they are now (someone linked or changed them).
   */
  changedText: (names: string[]) => string;
};

export function useProductLinks(input: ProductLinksInput) {
  const { workspaceId, requestId } = input;
  const locale = useLocale();
  const [data, setData] = useState(input.products);
  /** Suggestions the person unticked, by their first app's key. */
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  /** Linked products the person unticked: unlinked on save. */
  const [unlinked, setUnlinked] = useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The draft session: a new one after a save or "Load theirs".
  const [session, setSession] = useState(0);
  // A new product's id, chosen once per suggestion: a retry of the same
  // link (after a lost answer) links the same product, never a second.
  const productIds = useRef(new Map<string, string>());
  // Mounted: an answer after the tab was left changes nothing.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const productIdOf = (key: string) => {
    let productId = productIds.current.get(key);
    if (!productId) {
      productId = "product:" + randomUuid();
      productIds.current.set(key, productId);
    }
    return productId;
  };

  const linked = byName(data.products, locale).filter(isLinked);
  const { suggestions, wanted } = suggestionsOf(data, skipped, locale);
  const toLink = suggestions.filter((suggestion) => suggestion.chosen);
  const toUnlink = linked.filter((product) => unlinked.has(product.productId));
  const dirty = skipped.size > 0 || unlinked.size > 0;
  /** Something to send: a ticked suggestion or a product to unlink. */
  const changes = toLink.length + toUnlink.length;

  /** The draft's links, each with the id it keeps across retries. */
  const links = () =>
    toLink.map((suggestion) => ({
      productId: productIdOf(suggestion.key),
      name: suggestion.name,
      apps: suggestion.apps,
    }));
  /** The change as it stands, on the tables of `on`. */
  const request = (on: Pick<StoreTemplateProducts, "tables">) =>
    linkRequest(on, links(), toUnlink);

  /** The saved products, a fresh draft on them. */
  function settle(next: StoreTemplateProducts) {
    setData(next);
    setSkipped(new Set());
    setUnlinked(new Set());
    productIds.current.clear();
    setSession((value) => value + 1);
  }

  const conflict = useSaveConflict({
    key: `${requestId}:${session}`,
    isConflict: goneBy("store_links_stale"),
    isGone: goneBy("store_template_not_found"),
    errorText: (failure) => apiErrorMessage(failure, locale),
    leave: input.leave,
    // "Save mine anyway": the draft as shown, checked against the
    // products as they are now (draftOnFresh). It never moves an app out
    // of a product someone else made meanwhile: then nothing is sent and
    // the choice says what changed (Load theirs shows it).
    async overwrite(signal) {
      const fresh = await getStoreTemplateProducts(workspaceId, requestId);
      if (signal.aborted || !alive.current) return kept();
      const checked = draftOnFresh(fresh, links(), toUnlink);
      if ("changed" in checked) return kept(input.changedText(checked.changed));
      const next = await linkStoreTemplateProducts(
        workspaceId,
        requestId,
        checked.request,
      );
      if (signal.aborted || !alive.current) return kept();
      settle(next);
      return SAVED;
    },
    async load(signal) {
      const fresh = await getStoreTemplateProducts(workspaceId, requestId);
      if (!signal.aborted) settle(fresh);
    },
  });

  function toggleSuggestion(key: string, checked: boolean) {
    setError(null);
    setSkipped((current) => {
      const next = new Set(current);
      if (checked) next.delete(key);
      else next.add(key);
      return next;
    });
  }
  /** Keep a linked product (ticked) or unlink it on save (unticked). */
  function keepLink(productId: string, keep: boolean) {
    setError(null);
    setUnlinked((current) => {
      const next = new Set(current);
      if (keep) next.delete(productId);
      else next.add(productId);
      return next;
    });
  }

  const inFlight = useRef<Promise<boolean> | null>(null);
  /**
   * Save: the ticked suggestions linked and the unticked links undone, in
   * one request. True once saved (clean, on the products it answered);
   * false when nothing was to send, the tables changed meanwhile (the
   * conflict asks) or it failed (`error`, the draft kept).
   */
  function save(): Promise<boolean> {
    if (inFlight.current) return inFlight.current;
    if (!changes) return Promise.resolve(false);
    const run = (async () => {
      setSaving(true);
      setError(null);
      try {
        const result = await conflict.guard(() =>
          linkStoreTemplateProducts(workspaceId, requestId, request(data)),
        );
        if (result.status !== "done" || !alive.current) return false;
        settle(result.value);
        return true;
      } catch (cause) {
        if (alive.current) setError(apiErrorMessage(cause, locale));
        return false;
      } finally {
        setSaving(false);
        inFlight.current = null;
      }
    })();
    inFlight.current = run;
    return run;
  }

  return {
    products: data,
    /** The products that link apps, each to keep or to unlink. */
    linked,
    /** Whether a linked product stays linked on save. */
    keeps: (productId: string) => !unlinked.has(productId),
    keepLink,
    suggestions,
    toggleSuggestion,
    /** Ticked suggestions past one request's LINK_MAX: saved after. */
    overflow: wanted > LINK_MAX ? { count: wanted, max: LINK_MAX } : null,
    /** How many products a save links and unlinks. */
    linking: toLink.length,
    unlinking: toUnlink.length,
    conflict,
    dirty,
    saving,
    error,
    save,
  };
}

export type ProductLinks = ReturnType<typeof useProductLinks>;
