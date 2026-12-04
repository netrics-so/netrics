import type {
  ConnectionContext,
  ConnectorRuntime,
} from "@netrics/connector-sdk";
import { z } from "zod";

/**
 * The listing's contact website (#987), read through the Google Play
 * Developer API's edits, strictly read-only: an edit is opened, its
 * details read, and the edit deleted again; nothing is ever committed.
 * It needs the `androidpublisher` scope, an optional scope of the
 * connection: a grant made before it was asked for has no domains (the
 * name match is used), and the connection keeps working.
 */
export const PUBLISHER_HOST = "androidpublisher.googleapis.com";
export const PUBLISHER_SCOPE =
  "https://www.googleapis.com/auth/androidpublisher";
/** Apps whose website one discovery reads at most (three requests each). */
export const MAX_WEBSITE_APPS = 25;
/** Apps read at once. */
const CONCURRENCY = 5;

const editSchema = z.object({ id: z.string().min(1).max(200) });
const detailsSchema = z.object({ contactWebsite: z.string().optional() });

/** The grant lacks the scope (or is refused outright): stop asking. */
class ScopeMissing extends Error {}

function refusedScope(status: number, body: string): boolean {
  return (
    status === 401 ||
    (status === 403 &&
      /SCOPE_INSUFFICIENT|insufficient(?:Permissions|_scope)|scope/i.test(body))
  );
}

/**
 * Package name → the listing's contact website, or null when it names
 * none; apps that could not be read (no access, an error) are left out.
 * Null as a whole when the grant lacks the scope. At most
 * MAX_WEBSITE_APPS apps, in the order given.
 */
export async function contactWebsites(
  context: ConnectionContext,
  runtime: ConnectorRuntime,
  packages: readonly string[],
): Promise<Map<string, string | null> | null> {
  const token = context.credentials.accessToken;
  if (typeof token !== "string" || !token.trim()) return null;
  const headers = {
    authorization: `Bearer ${token}`,
    accept: "application/json",
  };
  const base = (pkg: string) =>
    `https://${PUBLISHER_HOST}/androidpublisher/v3/applications/${encodeURIComponent(pkg)}/edits`;
  const read = async (pkg: string): Promise<string | null | undefined> => {
    const opened = await runtime.fetch(base(pkg), {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: "{}",
    });
    if (opened.status !== 200) {
      if (refusedScope(opened.status, opened.text())) throw new ScopeMissing();
      return undefined;
    }
    const edit = editSchema.safeParse(opened.json());
    if (!edit.success) return undefined;
    const url = `${base(pkg)}/${encodeURIComponent(edit.data.id)}`;
    try {
      const details = await runtime.fetch(`${url}/details`, {
        method: "GET",
        headers,
      });
      if (details.status !== 200) return undefined;
      const parsed = detailsSchema.safeParse(details.json());
      return parsed.success ? (parsed.data.contactWebsite ?? null) : undefined;
    } finally {
      // Discard the edit; it is never committed.
      await runtime
        .fetch(url, { method: "DELETE", headers })
        .catch(() => undefined);
    }
  };
  const websites = new Map<string, string | null>();
  const queue = packages.slice(0, MAX_WEBSITE_APPS);
  try {
    for (let start = 0; start < queue.length; start += CONCURRENCY) {
      const batch = queue.slice(start, start + CONCURRENCY);
      const results = await Promise.all(batch.map((pkg) => read(pkg)));
      batch.forEach((pkg, index) => {
        const website = results[index];
        if (website !== undefined) websites.set(pkg, website);
      });
    }
  } catch (error) {
    if (error instanceof ScopeMissing) return null;
    throw error;
  }
  return websites;
}

/** A website URL's host as the app's domain; none for anything else. */
export function websiteDomains(
  website: string | null | undefined,
): string[] | undefined {
  if (website === undefined) return undefined;
  if (website === null) return [];
  try {
    const url = new URL(
      /^[a-z][a-z0-9+.-]*:\/\//i.test(website) ? website : `https://${website}`,
    );
    return url.protocol === "https:" || url.protocol === "http:"
      ? [url.hostname]
      : [];
  } catch {
    return [];
  }
}
