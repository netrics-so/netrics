import { linkSuggestions } from "@/lib/product-links";

/*
 * The App Portfolio install wizard's steps (stage 3, plan Task 22; spec
 * "Templates"), pure: which step a URL opens, the URL of a step, what is
 * still missing before the install, where a refused install's error
 * belongs, and the page of apps a picker shows.
 *
 * The step lives in the URL (`?step=`, packages/ui README "Wizard") and
 * never resolves ahead of what is filled in (Review Focus 4): the choices
 * live in memory only, so a reload steps back to where they start again.
 */

export const STORE_INSTALL_STEPS = [
  "sources",
  "scope",
  "products",
  "review",
  "done",
] as const;
export type StoreInstallStep = (typeof STORE_INSTALL_STEPS)[number];

const isStep = (value: string | undefined): value is StoreInstallStep =>
  (STORE_INSTALL_STEPS as readonly (string | undefined)[]).includes(value);

/**
 * The step a URL opens: never ahead of what is filled in; "done" only once
 * installed (and then always, so the wizard never offers the install
 * again); unknown → "sources". `sources`: the ready sources chosen, once
 * the Sources step was confirmed in this visit; `scopeChosen`: the Scope
 * step was confirmed and still holds.
 */
export function resolveStoreStep(
  param: string | undefined,
  state: { sources: number; scopeChosen: boolean; installed: boolean },
): StoreInstallStep {
  if (state.installed) return "done";
  if (!isStep(param) || param === "sources" || state.sources === 0)
    return "sources";
  if (param === "scope" || !state.scopeChosen) return "scope";
  return param === "done" ? "review" : param;
}

/** A step's URL on the wizard's page; `?connection=` stays. */
export function storeStepHref(
  base: string,
  step: StoreInstallStep,
  connection: string | null,
): string {
  const query = new URLSearchParams({ step });
  if (connection) query.set("connection", connection);
  return `${base}?${query.toString()}`;
}

/**
 * The wizard's "Link the same product" suggestions (#783, #987): apps of
 * no group yet, on one website domain first, then of one name.
 */
export function wizardSuggestions<
  T extends {
    key: string;
    name: string;
    connectorId: string;
    domains: string[];
  },
>(apps: readonly T[], assigned: ReadonlySet<string>, locale: string): T[][] {
  return linkSuggestions(
    apps
      .filter((app) => !assigned.has(app.key))
      .map((app) => ({ ...app, source: app.connectorId })),
    locale,
  ).map((group) => group.resources);
}

/** A product link of the wizard: a name and the apps it joins. */
export type ProductGroup = { id: string; name: string; keys: string[] };

/** Something the install cannot be sent without, and its step. */
export type MissingItem =
  | { kind: "name"; step: "sources" }
  | {
      /** No name; no apps; an app that an earlier link has too. */
      kind: "groupName" | "groupApps" | "groupShared";
      step: "products";
      groupId: string;
      /** The link's place, from 1, for "Name product link 2". */
      index: number;
    };

/**
 * What is still missing before the install, in step order: a blank
 * dashboard name, a product link without a name or without apps, or with
 * an app an earlier link has too (the server refuses an app in two). The
 * review lists them ("Before you continue"), each a link to its field.
 */
export function missingItems(state: {
  name: string;
  groups: readonly ProductGroup[];
}): MissingItem[] {
  const items: MissingItem[] = [];
  const seen = new Set<string>();
  if (!state.name.trim()) items.push({ kind: "name", step: "sources" });
  state.groups.forEach((group, at) => {
    if (!group.name.trim())
      items.push({
        kind: "groupName",
        step: "products",
        groupId: group.id,
        index: at + 1,
      });
    if (!group.keys.length)
      items.push({
        kind: "groupApps",
        step: "products",
        groupId: group.id,
        index: at + 1,
      });
    else if (group.keys.some((key) => seen.has(key)))
      items.push({
        kind: "groupShared",
        step: "products",
        groupId: group.id,
        index: at + 1,
      });
    for (const key of group.keys) seen.add(key);
  });
  return items;
}

/** The field of a step a refused install points at. */
export type InstallErrorField = "sources" | "scope" | "products";

/**
 * Where an install the server refused belongs: a source it cannot use
 * (setup unfinished, deleted) at Sources, an app outside the chosen
 * sources at Scope, an app in two links at Products. Null: any other
 * failure, said on the review with every choice kept.
 */
export function installErrorPlace(
  code: string,
): { step: StoreInstallStep; field: InstallErrorField } | null {
  switch (code) {
    case "connection_setup_pending":
    case "connection_not_found":
    case "store_connector_required":
      return { step: "sources", field: "sources" };
    case "store_scope_invalid":
      return { step: "scope", field: "scope" };
    case "store_mapping_duplicate":
      return { step: "products", field: "products" };
    default:
      return null;
  }
}

/** How many apps a picker shows at a time ("Show 50 more"). */
export const APPS_PAGE = 50;

/** Lower case without accents, so "grosse" finds "Größe". */
function folded(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/ß/g, "ss")
    .toLocaleLowerCase();
}

/**
 * The apps a picker shows: those the search finds (by name, app id or
 * account), `pages` pages of APPS_PAGE, and how many it found.
 */
export function pageOfApps<
  T extends { name: string; appId: string; account: string },
>(
  apps: readonly T[],
  search: string,
  pages: number,
): {
  shown: T[];
  total: number;
} {
  const query = folded(search.trim());
  const found = query
    ? apps.filter((app) =>
        folded(`${app.name} ${app.appId} ${app.account}`).includes(query),
      )
    : apps;
  return {
    shown: found.slice(0, Math.max(1, pages) * APPS_PAGE),
    total: found.length,
  };
}
