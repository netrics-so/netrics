/**
 * Linking the same product across sources (#783): which resources of
 * different sources look like one product, by name. Used by the App
 * Portfolio's install wizard and install page; written for any resource
 * kind, so a template that links other sources (#879) reuses it.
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
}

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
function compactName(name: string, locale: string): string {
  return linkName(name, locale)
    .replace(/\.[\p{L}]{2,}$/u, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

/**
 * The website project to suggest for a product (#783): the one project
 * whose name reads the same as the product's (domain ending, case and
 * punctuation aside); null when none or several do.
 */
export function suggestedWebsite<T extends { name: string }>(
  productName: string,
  projects: readonly T[],
  locale: string,
): T | null {
  const target = compactName(productName, locale);
  if (!target) return null;
  const matches = projects.filter(
    (project) => compactName(project.name, locale) === target,
  );
  return matches.length === 1 ? matches[0]! : null;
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
    byName.set(name, [...(byName.get(name) ?? []), resource]);
  }
  return [...byName.values()].filter(
    (group) =>
      group.length > 1 &&
      new Set(group.map((resource) => resource.source)).size > 1,
  );
}
