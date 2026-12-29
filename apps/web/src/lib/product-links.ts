import { domainsMatch } from "@netrics/domain";

/**
 * Linking the same product across sources (#783, #879): which resources of
 * different sources look like one product. A domain match (#987: a
 * website's domains, an app's seller website, a health check's host) comes
 * before a name match, and either only when it is unambiguous. Used by the
 * App Portfolio's install wizard and install page and by the Developer
 * Portfolio's add-a-product flow; written for any resource kind. A
 * suggestion is never a link by itself; the owner confirms it.
 */

/** A resource that can be linked: its key, name and source. */
export interface LinkableResource {
  /** Unique among the resources, e.g. `<connectionId>:<appId>`. */
  key: string;
  name: string;
  /**
   * What kind of source it comes from (a connector id): a suggestion links
   * resources of at least two different sources.
   */
  source: string;
  /** Its web domains, normalized (#987); none when unknown. */
  domains?: readonly string[];
}

/** Why a resource is suggested: its domain, or else its name. */
export type SuggestedBy = "domain" | "name";

/** A name as suggestions compare it: case, width and spacing ignored. */
export function linkName(name: string, locale: string): string {
  return name
    .normalize("NFKC")
    .trim()
    .replace(/\s+/gu, " ")
    .toLocaleLowerCase(locale);
}

/**
 * A name reduced to its letters and digits, without a web domain's ending:
 * "Focus App", "focus-app" and "focusapp.com" all read "focusapp".
 */
export function compactName(name: string, locale: string): string {
  return linkName(name, locale)
    .replace(/\.[\p{L}]{2,}$/u, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

/**
 * The website project to suggest for a product (#783, #987): the one
 * project whose domains match the product's (its apps' seller websites),
 * else the one whose name reads the same as the product's (domain ending,
 * case and punctuation aside); null when none or several do.
 */
export function suggestedWebsite<T extends { name: string }>(
  productName: string,
  projects: readonly T[],
  locale: string,
  domains?: {
    /** The product's domains. */
    product: readonly string[];
    /** A project's domains. */
    of: (project: T) => readonly string[];
  },
): (T & { by: SuggestedBy }) | null {
  if (domains?.product.length) {
    const matches = projects.filter((project) =>
      domainsMatch(domains.product, domains.of(project)),
    );
    if (matches.length === 1) return { ...matches[0]!, by: "domain" };
  }
  const target = compactName(productName, locale);
  if (!target) return null;
  const matches = projects.filter(
    (project) => compactName(project.name, locale) === target,
  );
  return matches.length === 1 ? { ...matches[0]!, by: "name" } : null;
}

/** A domain and its parent domains of two labels or more. */
function siteKeys(domain: string): string[] {
  const labels = domain.split(".");
  const keys: string[] = [];
  for (let start = 0; start <= labels.length - 2; start += 1)
    keys.push(labels.slice(start).join("."));
  return keys;
}

const AMBIGUOUS = Symbol("ambiguous");
/** Per source: its one resource, or ambiguous when it has several. */
type BySource<T> = Map<string, T | typeof AMBIGUOUS>;
function note<T extends LinkableResource>(into: BySource<T>, resource: T) {
  const current = into.get(resource.source);
  into.set(
    resource.source,
    current === undefined || current === resource ? resource : AMBIGUOUS,
  );
}
function merge<T>(into: BySource<T>, from: BySource<T> | undefined) {
  for (const [source, entry] of from ?? []) {
    const current = into.get(source);
    into.set(
      source,
      current === undefined || current === entry ? entry : AMBIGUOUS,
    );
  }
}

/**
 * Same-product suggestions (#783, #987): groups of resources from at least
 * two different sources, in the order their first resource comes. A group
 * of resources whose domains match comes first: each source's one resource
 * on that site (a source with several is left out, as ambiguous). The
 * resources no domain group took are then grouped by the same name.
 *
 * Domains are indexed once, by each domain and by each parent domain, with
 * one resource or "ambiguous" per source, so many apps on one seller
 * domain cost one pass, not one comparison per pair.
 */
export function linkSuggestions<T extends LinkableResource>(
  resources: readonly T[],
  locale: string,
): { resources: T[]; by: SuggestedBy }[] {
  // On a domain exactly; below a domain (its subdomains).
  const on = new Map<string, BySource<T>>(),
    below = new Map<string, BySource<T>>();
  const at = (index: Map<string, BySource<T>>, key: string) => {
    let entry = index.get(key);
    if (!entry) index.set(key, (entry = new Map()));
    return entry;
  };
  for (const resource of resources)
    for (const domain of resource.domains ?? []) {
      note(at(on, domain), resource);
      for (const parent of siteKeys(domain).slice(1))
        note(at(below, parent), resource);
    }
  const position = new Map(
    resources.map((resource, index) => [resource, index]),
  );
  const groups: { resources: T[]; by: SuggestedBy }[] = [];
  const taken = new Set<string>();
  // Every resource on the same site as `resource`, one per source (or
  // ambiguous): on one of its domains or their parents, or below one.
  const matchingOf = (resource: T): BySource<T> => {
    const matching: BySource<T> = new Map();
    for (const domain of resource.domains ?? []) {
      for (const key of siteKeys(domain)) merge(matching, on.get(key));
      merge(matching, below.get(domain));
    }
    return matching;
  };
  for (const resource of resources) {
    if (taken.has(resource.key) || !resource.domains?.length) continue;
    const matching = matchingOf(resource);
    if (matching.get(resource.source) !== resource) continue;
    const group = [...matching.values()].filter(
      (entry): entry is T => entry !== AMBIGUOUS,
    );
    if (group.length < 2 || group.some((member) => taken.has(member.key)))
      continue;
    // Unambiguous from every member's side too: each sees exactly this
    // group in the group's sources (a member on a broader site may see
    // several resources of a source the seed sees one of).
    if (
      !group.every((member) => {
        const seen = matchingOf(member);
        return group.every((other) => seen.get(other.source) === other);
      })
    )
      continue;
    for (const member of group) taken.add(member.key);
    groups.push({
      resources: group.sort((a, b) => position.get(a)! - position.get(b)!),
      by: "domain",
    });
  }
  for (const group of sameNameSuggestions(
    resources.filter((resource) => !taken.has(resource.key)),
    locale,
  ))
    groups.push({ resources: group, by: "name" });
  return groups;
}

/**
 * Same-name suggestions: groups of resources with the same name from at
 * least two different sources, in the order their first resource comes.
 * A suggestion is never a link by itself; the owner confirms it.
 */
export function sameNameSuggestions<T extends LinkableResource>(
  resources: readonly T[],
  locale: string,
): T[][] {
  const byName = new Map<string, T[]>();
  for (const resource of resources) {
    const name = linkName(resource.name, locale);
    if (!name) continue;
    const group = byName.get(name);
    if (group) group.push(resource);
    else byName.set(name, [resource]);
  }
  return [...byName.values()].filter(
    (group) =>
      group.length > 1 &&
      new Set(group.map((resource) => resource.source)).size > 1,
  );
}

/** A resource a product can take from one of its sources (#879). */
export interface ProductCandidate {
  id: string;
  name: string;
  domains: readonly string[];
}

/**
 * The resource to suggest from each source for a product (#879, #987),
 * by source id. The product's domains are those of the resources the owner
 * chose (`chosen`, a source chosen as "none" included as null, which is
 * never suggested over) and of the suggestions made so far; a source's
 * one resource whose domains match them is suggested, else its one
 * resource named like the product. Repeated until nothing changes, so a
 * website chosen or named like the product brings its health check and
 * Search Console property along.
 */
export function productSuggestions<T extends ProductCandidate>(
  productName: string,
  sources: readonly { id: string; resources: readonly T[] }[],
  chosen: ReadonlyMap<string, T | null>,
  locale: string,
): Map<string, { resource: T; by: SuggestedBy }> {
  const target = compactName(productName, locale);
  const suggested = new Map<string, { resource: T; by: SuggestedBy }>();
  for (let round = 0; round <= sources.length; round += 1) {
    let changed = false;
    for (const source of sources) {
      if (chosen.has(source.id)) continue;
      // The other sources' domains: a suggestion never feeds itself.
      const domains = [
        ...[...chosen.values()].flatMap((resource) => resource?.domains ?? []),
        ...[...suggested]
          .filter(([id]) => id !== source.id)
          .flatMap(([, { resource }]) => resource.domains),
      ];
      const byDomain = domains.length
        ? source.resources.filter((resource) =>
            domainsMatch(domains, resource.domains),
          )
        : [];
      const byName = target
        ? source.resources.filter(
            (resource) => compactName(resource.name, locale) === target,
          )
        : [];
      const next =
        byDomain.length === 1
          ? { resource: byDomain[0]!, by: "domain" as const }
          : byName.length === 1
            ? { resource: byName[0]!, by: "name" as const }
            : null;
      const current = suggested.get(source.id);
      if (
        next?.resource.id !== current?.resource.id ||
        next?.by !== current?.by
      ) {
        changed = true;
        if (next) suggested.set(source.id, next);
        else suggested.delete(source.id);
      }
    }
    if (!changed) break;
  }
  return suggested;
}

/**
 * An App Portfolio's products in a stable order (the API's follows ids):
 * by name, then by store, then by id, so an app's two listings stand
 * together. The Products and Identity tabs list them so.
 */
export function byName<
  P extends {
    name: string;
    productId: string;
    apps: readonly { connectorId: string }[];
  },
>(products: readonly P[], locale: string): P[] {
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
