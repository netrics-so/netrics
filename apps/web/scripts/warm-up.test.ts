import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterEach, describe, expect, it } from "vitest";

import { waitQuiet, warmUp } from "./warm-up.ts";

/*
 * The development-mode journeys' warm-up (#1260): it must know that it
 * is signed in (a sign-up that sets no session cookie, or a page that
 * sends it to sign-in, would pass as "below 500"), and it must not give
 * up on a next dev that never goes quiet without saying so.
 */

const servers: Server[] = [];
afterEach(async () => {
  await Promise.all(
    servers
      .splice(0)
      .map((server) => new Promise((resolve) => server.close(resolve))),
  );
});

type Answer = {
  status: number;
  headers?: Record<string, string>;
  body?: string;
};

/** A stand-in for next dev in front of the API, answering as `routes` say. */
async function fake(
  routes: (method: string, url: string) => Answer,
): Promise<string> {
  const server = createServer((request, response) => {
    request.resume();
    request.on("end", () => {
      const answer = routes(request.method ?? "GET", request.url ?? "/");
      response.writeHead(answer.status, answer.headers ?? {});
      response.end(answer.body ?? "");
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const workspace: Answer = {
  status: 200,
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ workspace: { id: "w1" } }),
};
const quiet = () => "";

describe("warm-up (#1260)", () => {
  it("fails when the sign-up sets no session cookie", async () => {
    const web = await fake((method, url) =>
      method === "POST" && url === "/v1/workspaces"
        ? workspace
        : { status: 200, body: "{}" },
    );
    await expect(warmUp(web, quiet)).rejects.toThrow(/session cookie/);
  });

  it("fails when a route sends the warm-up to sign-in", async () => {
    const web = await fake((method, url): Answer => {
      if (url === "/api/auth/sign-up/email")
        return {
          status: 200,
          headers: {
            "set-cookie": "better-auth.session_token=abc; Path=/; HttpOnly",
          },
          body: "{}",
        };
      if (method === "POST" && url === "/v1/workspaces") return workspace;
      return { status: 307, headers: { location: "/login" } };
    });
    await expect(warmUp(web, quiet)).rejects.toThrow(
      /\/workspaces\/\{w\}\/dashboards .*sign-in/,
    );
  });

  it("signs in and requests every route", async () => {
    const seen: string[] = [];
    const web = await fake((method, url): Answer => {
      seen.push(`${method} ${url}`);
      if (url === "/api/auth/sign-up/email")
        return {
          status: 200,
          headers: {
            "set-cookie": "better-auth.session_token=abc; Path=/; HttpOnly",
          },
          body: "{}",
        };
      if (method === "POST" && url === "/v1/workspaces") return workspace;
      return { status: 200, body: "<html></html>" };
    });
    const took = await warmUp(web, quiet, { quietMs: 10, ms: 1_000 });
    expect(took).toHaveLength(8);
    expect(seen).toContain("GET /workspaces/w1/team");
  });
});

describe("waitQuiet (#1260)", () => {
  it("throws, naming the wait, when the output never stops growing", async () => {
    let output = "";
    const timer = setInterval(() => (output += "✓ Compiled in 1ms\n"), 20);
    try {
      await expect(waitQuiet(() => output, 500, 1_200)).rejects.toThrow(
        /not quiet for 0\.5 s within 1\.2 s/,
      );
    } finally {
      clearInterval(timer);
    }
  });

  it("returns once the output has been quiet long enough", async () => {
    await expect(waitQuiet(() => "", 300, 2_000)).resolves.toBeUndefined();
  });
});
