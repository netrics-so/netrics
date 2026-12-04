/**
 * Web domains of connection resources (#987): a Vercel project's production
 * domains, an app's seller website, a Search Console property, a health
 * check's URL. Stored per resource, they suggest which resources of
 * different sources belong to one product, before names do. A suggestion is
 * never a link by itself; the owner confirms it.
 */

/** Domains kept per resource. */
export const RESOURCE_DOMAINS_MAX = 20;

/**
 * Hosts many unrelated products share (store pages, code hosts, social
 * profiles, site builders): a seller website there says nothing about which
 * product it is, so it is never stored as a resource's domain.
 */
const SHARED_HOSTS = new Set([
  "apps.apple.com",
  "itunes.apple.com",
  "play.google.com",
  "sites.google.com",
  "github.com",
  "gitlab.com",
  "bitbucket.org",
  "facebook.com",
  "instagram.com",
  "linkedin.com",
  "twitter.com",
  "x.com",
  "youtube.com",
  "tiktok.com",
  "medium.com",
  "notion.site",
  "linktr.ee",
]);

const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/;

/**
 * A domain as resources store and compare it: the host of a URL or a bare
 * host name, lowercased (international names in their ASCII form), without
 * a trailing dot or a leading "www.". Null for anything that is not a
 * public host name: an IP address, a single label ("localhost"), a shared
 * host (SHARED_HOSTS), or text that is no host at all.
 */
export function normalizeDomain(value: string): string | null {
  const text = value.trim();
  if (!text || text.length > 2048) return null;
  let host: string;
  try {
    host = new URL(
      /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`,
    ).hostname;
  } catch {
    return null;
  }
  host = host.toLowerCase().replace(/\.$/, "");
  if (host.startsWith("www.")) host = host.slice(4);
  if (host.length > 253 || host.startsWith("[")) return null;
  const labels = host.split(".");
  if (labels.length < 2 || !labels.every((label) => LABEL.test(label)))
    return null;
  // An IPv4 address: its last label is all digits (no top-level domain is).
  if (/^\d+$/.test(labels[labels.length - 1]!)) return null;
  if (SHARED_HOSTS.has(host)) return null;
  return host;
}

/**
 * The stored form of a resource's reported domains: each normalized once,
 * in the order reported, at most RESOURCE_DOMAINS_MAX.
 */
export function normalizeDomains(values: readonly string[]): string[] {
  const domains: string[] = [];
  for (const value of values) {
    const domain = normalizeDomain(value);
    if (domain && !domains.includes(domain)) domains.push(domain);
    if (domains.length === RESOURCE_DOMAINS_MAX) break;
  }
  return domains;
}

/**
 * Whether two normalized domains are one site: equal, or one a subdomain of
 * the other ("api.focus.app" and "focus.app"). Two subdomains of a shared
 * parent ("a.vercel.app", "b.vercel.app") are not.
 */
export function sameSite(a: string, b: string): boolean {
  return a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`);
}

/** Whether any domain of one list is one site with any of the other. */
export function domainsMatch(
  a: readonly string[] | null | undefined,
  b: readonly string[] | null | undefined,
): boolean {
  if (!a?.length || !b?.length) return false;
  return a.some((left) => b.some((right) => sameSite(left, right)));
}
