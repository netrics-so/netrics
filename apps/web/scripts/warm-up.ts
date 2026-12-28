/**
 * Before the development-mode journeys start (#1241): every route they
 * open is requested once, signed in, so that next dev has compiled it and
 * no journey races a first compile; then the runner waits until next dev
 * has been quiet for a moment (its start rewrites next-env.d.ts, and a
 * compile can still be settling). A route that answers 500 or more fails
 * the warm-up with its name.
 *
 * It knows that it is signed in: a sign-up that sets no session cookie
 * fails it, and so does a route that sends it to sign-in (a redirect
 * would otherwise pass as "below 500" without rendering the page). And
 * a next dev that does not go quiet within the wait fails it, saying so,
 * instead of letting the journeys start on a server still compiling.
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
  const cookies = signUp.headers
    .getSetCookie()
    .map((value) => value.split(";")[0]!);
  // better-auth's session cookie (`__Secure-` in front of it over HTTPS).
  if (
    !cookies.some((value) => /^(__Secure-)?[\w.-]*session_token=./.test(value))
  )
    throw new Error(
      "warm-up: the sign-up answered without a session cookie, so the routes would not render signed in",
    );
  const cookie = cookies.join("; ");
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

/**
 * Waits until `output()` has not grown for `quietMs`; throws when that
 * did not happen within `ms`.
 */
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
  throw new Error(
    `warm-up: next dev was not quiet for ${quietMs / 1000} s within ${ms / 1000} s (it kept printing: compiling or reloading)`,
  );
}

/**
 * Requests every route once on `web` and waits for next dev to settle.
 * Answers what each route took, for the log.
 */
export async function warmUp(
  web: string,
  output: () => string,
  quiet: { quietMs?: number; ms?: number } = {},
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
    const location = response.headers.get("location") ?? "";
    if (
      /^\/(login|signup|setup)\b|\/\/[^/]+\/(login|signup|setup)\b/.test(
        location,
      )
    )
      throw new Error(
        `warm-up: ${route} answered ${response.status} to sign-in (${location.split("?")[0]}): not signed in`,
      );
    took.push(`${route} ${response.status} ${Date.now() - start} ms`);
  }
  await waitQuiet(output, quiet.quietMs, quiet.ms);
  return took;
}
