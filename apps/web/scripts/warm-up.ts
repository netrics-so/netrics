/**
 * Before the development-mode journeys start (#1241): every route they
 * open is requested once, signed in, so that next dev has compiled it and
 * no journey races a first compile; then the runner waits until next dev
 * has been quiet for a moment (its start rewrites next-env.d.ts, and a
 * compile can still be settling). A route that answers 500 or more fails
 * the warm-up with its name.
 */
import { randomUUID } from "node:crypto";

/** A route of the journeys, `{w}` standing for the workspace's id. */
export const WARM_ROUTES = [
  "/workspaces/{w}/dashboards",
  "/workspaces/{w}/dashboards/{none}",
  "/workspaces/{w}/sources",
  "/workspaces/{w}/connections/{none}",
  "/workspaces/{w}/data",
  "/workspaces/{w}/team",
  "/workspaces/{w}/settings/projects",
  "/workspaces/{w}/settings",
];

/** Signs up on `web` (the API behind it) and answers a session cookie and a workspace. */
async function session(
  web: string,
): Promise<{ cookie: string; workspaceId: string }> {
  const id = randomUUID();
  const headers = { origin: web, "content-type": "application/json" };
  const signUp = await fetch(`${web}/api/auth/sign-up/email`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      name: "Warm-up",
      email: `dev-warm-up-${id}@example.com`,
      password: `dev-warm-up-${id}`,
    }),
    redirect: "manual",
  });
  if (!signUp.ok) throw new Error(`warm-up: sign-up answered ${signUp.status}`);
  const cookie = signUp.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  const created = await fetch(`${web}/v1/workspaces`, {
    method: "POST",
    headers: { ...headers, cookie },
    body: JSON.stringify({ name: "Warm-up" }),
  });
  if (!created.ok)
    throw new Error(`warm-up: a workspace answered ${created.status}`);
  const body = (await created.json()) as { workspace: { id: string } };
  return { cookie, workspaceId: body.workspace.id };
}

/** Waits until `output()` has not grown for `quietMs` (at most `ms`). */
export async function waitQuiet(
  output: () => string,
  quietMs = 3_000,
  ms = 60_000,
): Promise<void> {
  const until = Date.now() + ms;
  let length = output().length;
  let since = Date.now();
  while (Date.now() < until) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    const now = output().length;
    if (now !== length) {
      length = now;
      since = Date.now();
    } else if (Date.now() - since >= quietMs) return;
  }
}

/**
 * Requests every route once on `web` and waits for next dev to settle.
 * Answers what each route took, for the log.
 */
export async function warmUp(
  web: string,
  output: () => string,
): Promise<string[]> {
  const { cookie, workspaceId } = await session(web);
  const took: string[] = [];
  for (const route of WARM_ROUTES) {
    const url = route
      .replace("{w}", workspaceId)
      .replace("{none}", "00000000-0000-4000-8000-000000000000");
    const start = Date.now();
    const response = await fetch(`${web}${url}`, {
      headers: { cookie },
      redirect: "manual",
      signal: AbortSignal.timeout(180_000),
    });
    await response.arrayBuffer();
    if (response.status >= 500)
      throw new Error(`warm-up: ${route} answered ${response.status}`);
    took.push(`${route} ${response.status} ${Date.now() - start} ms`);
  }
  await waitQuiet(output);
  return took;
}
