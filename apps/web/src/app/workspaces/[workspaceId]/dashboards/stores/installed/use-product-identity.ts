"use client";

import { useEffect, useRef, useState } from "react";

import type {
  StoreProductPricing,
  StoreTemplateProducts,
} from "@netrics/contracts";

import {
  apiErrorMessage,
  fetchResourceIcon,
  getStoreTemplateProducts,
  retryStoreTemplateIcons,
  saveStoreTemplateProducts,
} from "@/lib/api";
import { useLocale } from "@/lib/i18n/client";
import { suggestedWebsite } from "@/lib/product-links";

/*
 * The Identity tab of an installed App Portfolio (plan Task 24; #708,
 * #740), apart from its markup: each product's icon, paid or free and
 * linked website, for the app slides, saved on their own (no review).
 *
 * It knows nothing of the other two tabs (use-install-scope.ts,
 * use-product-links.ts).
 *
 * Unsaved: a product whose choice differs from what it has. The save
 * sends only those (PUT …/products); the endpoint keeps no version, so
 * nothing conflicts: the last save of a product's choices wins. Getting
 * an icon and retrying the missing icons answer the products again,
 * every unsaved choice kept.
 */

type Product = StoreTemplateProducts["products"][number];

/** A product's choice: paid or free, and `<connectionId>|<projectId>` or "". */
export type IdentityChoice = { pricing: StoreProductPricing; website: string };

/** A website project as the pickers offer it. */
export type WebsiteOption = {
  /** `<connectionId>|<projectId>`. */
  value: string;
  name: string;
  /** The Vercel source's name: tells two projects of one name apart. */
  account: string;
  domains: string[];
};

export const websiteValue = (website: Product["website"]) =>
  website ? `${website.connectionId}|${website.projectId}` : "";

export type ProductIdentityInput = {
  workspaceId: string;
  requestId: string;
  /** The install's products as the page read them. */
  products: StoreTemplateProducts;
};

export function useProductIdentity(input: ProductIdentityInput) {
  const { workspaceId, requestId } = input;
  const locale = useLocale();
  const [data, setData] = useState(input.products);
  // A Map: product ids are free text (the editable Products table), and
  // ids like "constructor" or "__proto__" would hit a plain object's
  // inherited properties.
  const [choices, setChoices] = useState<ReadonlyMap<string, IdentityChoice>>(
    () => new Map(),
  );
  /** "icons", `icon:<productId>`, or null. */
  const [pending, setPending] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Mounted: an answer after the tab was left changes nothing.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  /** "icons" or an icon fetch on its way: one at a time, also in one frame. */
  const busy = useRef(false);

  const dirty = choices.size > 0;
  const choiceOf = (product: Product): IdentityChoice =>
    choices.get(product.productId) ?? {
      pricing: product.pricing,
      website: websiteValue(product.website),
    };

  /** A product's choice changed; back to its own, it is no change. */
  function choose(product: Product, choice: Partial<IdentityChoice>) {
    setError(null);
    setChoices((current) => {
      const next = { ...choiceOf(product), ...choice };
      const rest = new Map(current);
      if (
        next.pricing === product.pricing &&
        next.website === websiteValue(product.website)
      )
        rest.delete(product.productId);
      else rest.set(product.productId, next);
      return rest;
    });
  }

  const websites: WebsiteOption[] = data.websites.flatMap((website) =>
    website.projects.map((project) => ({
      value: `${website.connectionId}|${project.id}`,
      name: project.name,
      account: website.name,
      domains: data.domains[`${website.connectionId}:${project.id}`] ?? [],
    })),
  );
  /**
   * A project on the product's apps' website domain, else named like the
   * product (#783, #987); null without one, or for a product that has a
   * website chosen or cannot be changed.
   */
  function suggestionFor(
    product: Product,
  ): (WebsiteOption & { by: "domain" | "name" }) | null {
    if (choiceOf(product).website || product.notEditable) return null;
    return suggestedWebsite(product.name, websites, locale, {
      product: product.apps.flatMap(
        (app) => data.domains[`${app.connectionId}:${app.appId}`] ?? [],
      ),
      of: (project) => project.domains,
    });
  }
  /** Whether the chosen website is still one of the listed projects. */
  const websiteKnown = (value: string) =>
    !value || websites.some((option) => option.value === value);

  // The rows in a stable order (the API's follows ids): by name, then
  // by store, so an app's two listings stand together.
  const collator = new Intl.Collator(locale, { sensitivity: "base" });
  const rows = [...data.products].sort(
    (a, b) =>
      collator.compare(a.name, b.name) ||
      collator.compare(
        a.apps[0]?.connectorId ?? "",
        b.apps[0]?.connectorId ?? "",
      ) ||
      (a.productId < b.productId ? -1 : a.productId > b.productId ? 1 : 0),
  );

  // Apps without an icon although one can be fetched: the fetch at
  // install or update failed (#740).
  const iconsMissing = data.products.filter(
    (product) => !product.icon && product.iconSource,
  ).length;

  async function loadIcon(product: Product) {
    if (!product.iconSource || busy.current || inFlight.current) return;
    busy.current = true;
    setPending("icon:" + product.productId);
    setError(null);
    try {
      await fetchResourceIcon(
        workspaceId,
        product.iconSource.connectionId,
        product.iconSource.resourceId,
      );
      const next = await getStoreTemplateProducts(workspaceId, requestId);
      if (alive.current) setData(next);
    } catch (cause) {
      if (alive.current) setError(apiErrorMessage(cause, locale));
    } finally {
      busy.current = false;
      if (alive.current) setPending(null);
    }
  }
  async function retryIcons() {
    if (busy.current || inFlight.current) return;
    busy.current = true;
    setPending("icons");
    setError(null);
    try {
      const next = await retryStoreTemplateIcons(workspaceId, requestId);
      if (alive.current) setData(next);
    } catch (cause) {
      if (alive.current) setError(apiErrorMessage(cause, locale));
    } finally {
      busy.current = false;
      if (alive.current) setPending(null);
    }
  }

  const inFlight = useRef<Promise<boolean> | null>(null);
  /**
   * Save: the changed products' choices. True once saved (clean, on the
   * products it answered); false when nothing changed or it failed
   * (`error`, every choice kept).
   */
  function save(): Promise<boolean> {
    if (inFlight.current) return inFlight.current;
    if (!choices.size) return Promise.resolve(false);
    const sent = choices;
    const run = (async () => {
      setSaving(true);
      setError(null);
      try {
        const next = await saveStoreTemplateProducts(workspaceId, requestId, {
          products: [...sent].map(([productId, choice]) => {
            const cut = choice.website.indexOf("|");
            return {
              productId,
              pricing: choice.pricing,
              website: choice.website
                ? {
                    connectionId: choice.website.slice(0, cut),
                    projectId: choice.website.slice(cut + 1),
                  }
                : null,
            };
          }),
        });
        if (!alive.current) return false;
        setData(next);
        // Choices made while it was on its way stay unsaved.
        setChoices((current) => {
          const rest = new Map(current);
          for (const [productId, choice] of sent)
            if (rest.get(productId) === choice) rest.delete(productId);
          return rest;
        });
        return true;
      } catch (cause) {
        if (alive.current) setError(apiErrorMessage(cause, locale));
        return false;
      } finally {
        inFlight.current = null;
        if (alive.current) setSaving(false);
      }
    })();
    inFlight.current = run;
    return run;
  }

  return {
    products: data,
    /** The products in the table's order: by name, then by store. */
    rows,
    choiceOf,
    choose,
    websites,
    websiteKnown,
    suggestionFor,
    iconsMissing,
    loadIcon,
    retryIcons,
    /** "icons", `icon:<productId>`, or null. */
    pending,
    dirty,
    saving,
    error,
    save,
  };
}

export type ProductIdentity = ReturnType<typeof useProductIdentity>;
