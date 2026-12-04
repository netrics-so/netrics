import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

// The package layering rule in eslint.config.mjs (#39), exercised on source
// text placed in each package.
const eslint = new ESLint();

async function layeringErrors(filePath: string, source: string) {
  const [result] = await eslint.lintText(source, { filePath });
  return (result?.messages ?? []).filter(
    (message) => message.ruleId === "no-restricted-imports",
  );
}

describe("route files", () => {
  it.each([
    'import { eq } from "drizzle-orm";\nexport { eq };\n',
    'import { schema } from "@netrics/database";\nexport { schema };\n',
  ])("reject raw queries: %s", async (source) => {
    const errors = await layeringErrors("apps/server/src/routes/x.ts", source);
    expect(errors).toHaveLength(1);
    expect(errors[0]!.message).toContain("@netrics/database");
  });
});

describe("package layering", () => {
  it.each([
    ["packages/domain/src/x.ts", "@netrics/contracts"],
    ["packages/contracts/src/x.ts", "@netrics/database"],
    ["packages/connector-runtime/src/x.ts", "@netrics/connectors"],
    ["packages/connector-sdk/src/x.ts", "@netrics/connector-runtime"],
    ["packages/database/src/x.ts", "@netrics/connector-runtime"],
    ["packages/connectors/src/x.ts", "@netrics/connector-runtime"],
  ])("rejects %s importing %s", async (filePath, module) => {
    const errors = await layeringErrors(
      filePath,
      `import * as dep from "${module}";\nexport { dep };\n`,
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]!.message).toContain("PACKAGE_LAYERS");
  });

  it.each([
    ["packages/contracts/src/x.ts", "@netrics/domain"],
    ["packages/connectors/src/x.ts", "@netrics/connector-sdk"],
    ["packages/connectors/src/x.ts", "@netrics/connector-sdk/testing"],
    ["packages/connector-runtime/src/x.test.ts", "@netrics/connectors"],
    ["apps/server/src/x.ts", "@netrics/connectors"],
    ["apps/server/src/routes/x.ts", "@netrics/contracts"],
  ])("allows %s importing %s", async (filePath, module) => {
    const errors = await layeringErrors(
      filePath,
      `import * as dep from "${module}";\nexport { dep };\n`,
    );
    expect(errors).toEqual([]);
  });
});

// Every web→API request goes through apiFetch (#155).
describe("web → API calls", () => {
  async function restrictedSyntax(filePath: string, source: string) {
    const [result] = await eslint.lintText(source, { filePath });
    return (result?.messages ?? []).filter(
      (message) => message.ruleId === "no-restricted-syntax",
    );
  }

  it.each([
    'const base = "http://api:3001";\nexport const r = fetch(`${base}/v1/me`);\n',
    'export const r = fetch(new URL("/v1/me", "http://api:3001"));\n',
    'export const r = fetch("http://api:3001/v1/me");\n',
    'export const r = fetch("//api:3001/v1/me");\n',
    "export const u = process.env.NETRICS_API_URL;\n",
    'export const u = process.env["NETRICS_API_URL"];\n',
  ])("rejects a direct API call outside the helper: %s", async (source) => {
    const errors = await restrictedSyntax("apps/web/src/lib/x.ts", source);
    expect(errors).toHaveLength(1);
    expect(errors[0]!.message).toContain("apiFetch");
  });

  it.each([
    'export const r = fetch("/v1/me", { method: "DELETE" });\n',
    'const id = "w";\nexport const r = fetch(`/v1/workspaces/${id}`);\n',
    "export const f = (path: string) => fetch(path);\n",
  ])("allows same-origin browser fetches: %s", async (source) => {
    expect(await restrictedSyntax("apps/web/src/lib/x.tsx", source)).toEqual(
      [],
    );
  });

  // A server-side call that forwards only the cookie answers in the wrong
  // language (#770); forwardedHeaders carries both (#790).
  it.each([
    // The pages before #770.
    'import { headers } from "next/headers";\nexport async function page() {\n  const cookieHeader = (await headers()).get("cookie") ?? "";\n  return cookieHeader;\n}\n',
    // The fetchers before #770.
    'declare function apiFetch(path: string, init: object): Promise<Response>;\nexport const get = (cookieHeader: string) =>\n  apiFetch("/v1/me", { headers: { cookie: cookieHeader } });\n',
    "export const h = (value: string) => ({ Cookie: value });\n",
    'export const h = (value: string) => ({ "cookie": value });\n',
    'export const h = (value: string) => new Headers([["cookie", value]]);\n',
    'export function h(value: string) {\n  const headers = new Headers();\n  headers.set("cookie", value);\n  return headers;\n}\n',
    'export function h(value: string) {\n  const headers = new Headers();\n  headers.append("Cookie", value);\n  return headers;\n}\n',
  ])("rejects a hand-built cookie header: %s", async (source) => {
    for (const filePath of [
      "apps/web/src/lib/x.ts",
      "apps/web/src/app/x/page.tsx",
    ]) {
      const errors = await restrictedSyntax(filePath, source);
      expect(errors).toHaveLength(1);
      expect(errors[0]!.message).toContain("forwardedHeaders");
    }
  });

  it.each([
    'import { headers } from "next/headers";\nimport { forwardedHeaders } from "@/lib/api-fetch";\nexport const forwarded = async () => forwardedHeaders(await headers());\n',
    // Response cookies are another matter (the /v1 proxy).
    'export const h = (upstream: Response, out: Headers) => {\n  for (const cookie of upstream.getSetCookie()) out.append("set-cookie", cookie);\n};\n',
    'export const language = (incoming: Headers) => incoming.get("accept-language");\n',
  ])("allows forwarded headers and response cookies: %s", async (source) => {
    expect(await restrictedSyntax("apps/web/src/lib/x.ts", source)).toEqual([]);
  });

  it("allows the helper itself to read the cookie header", async () => {
    const errors = await restrictedSyntax(
      "apps/web/src/lib/api-fetch.ts",
      'export const c = (incoming: Headers) => incoming.get("cookie");\n',
    );
    expect(errors).toEqual([]);
  });

  it("allows the helper itself to read NETRICS_API_URL", async () => {
    const errors = await restrictedSyntax(
      "apps/web/src/lib/api-fetch.ts",
      "export const u = process.env.NETRICS_API_URL;\n",
    );
    expect(errors).toEqual([]);
  });
});

// Questions are asked in the app's own dialog (#798).
describe("web confirmations", () => {
  it.each([
    'export const ok = () => window.confirm("Delete?");\n',
    'export const ok = () => confirm("Delete?");\n',
    'export const say = () => window.alert("Done");\n',
    'export const name = () => window.prompt("Name");\n',
  ])("rejects a native browser dialog: %s", async (source) => {
    for (const filePath of [
      "apps/web/src/lib/x.ts",
      "apps/web/src/components/x.tsx",
    ]) {
      const [result] = await eslint.lintText(source, { filePath });
      expect(result?.messages.map((message) => message.ruleId)).toEqual([
        "no-alert",
      ]);
    }
  });

  it("allows a question asked through the app's dialog", async () => {
    const [result] = await eslint.lintText(
      "declare const steps: { confirm(): Promise<boolean> };\nexport const ok = () => steps.confirm();\n",
      { filePath: "apps/web/src/components/x.tsx" },
    );
    expect(result?.messages).toEqual([]);
  });
});

describe("secure-context-only browser APIs (#993)", () => {
  const restricted = async (filePath: string, source: string) => {
    const [result] = await eslint.lintText(source, { filePath });
    return (result?.messages ?? []).filter(
      (message) =>
        message.ruleId === "no-restricted-properties" ||
        message.ruleId === "netrics/no-navigator-clipboard",
    );
  };

  it.each([
    "export const id = () => crypto.randomUUID();\n",
    "export const id = () => globalThis.crypto.randomUUID();\n",
    "export const { randomUUID } = crypto;\n",
    "export const digest = () => window.crypto.subtle;\n",
    'export const copy = () => navigator.clipboard.writeText("x");\n',
    'export const copy = () => window.navigator.clipboard.writeText("x");\n',
    'export const copy = () => globalThis.navigator.clipboard.writeText("x");\n',
    'export const copy = () => navigator?.clipboard?.writeText("x");\n',
    'export const copy = () => window.navigator["clipboard"];\n',
    "export const { clipboard } = window.navigator;\n",
  ])("rejects in browser code: %s", async (source) => {
    for (const filePath of [
      "apps/web/src/lib/x.ts",
      "apps/web/src/components/x.tsx",
      "apps/web/src/app/workspaces/[workspaceId]/x/form.tsx",
    ]) {
      const errors = await restricted(filePath, source);
      expect(errors).toHaveLength(1);
      expect(errors[0]?.message).toMatch(/randomUuid\(\)|copyText\(\)/);
    }
  });

  it.each([
    "apps/web/src/lib/uuid.ts",
    "apps/web/src/app/v1/[...path]/route.ts",
    "apps/web/src/proxy.ts",
    "apps/web/src/lib/x.test.ts",
    "apps/server/src/x.ts",
  ])("allows them where they do not run in a browser: %s", async (filePath) => {
    expect(
      await restricted(
        filePath,
        "export const id = () => crypto.randomUUID();\n",
      ),
    ).toEqual([]);
  });

  it("allows a clipboard that is not the browser's", async () => {
    expect(
      await restricted(
        "apps/web/src/components/x.tsx",
        "declare const widgets: { clipboard: string | null };\nexport const c = widgets.clipboard;\n",
      ),
    ).toEqual([]);
  });

  it.each(["apps/web/src/lib/clipboard.ts", "apps/web/src/lib/x.test.ts"])(
    "allows the clipboard where copyText lives and in tests: %s",
    async (filePath) => {
      expect(
        await restricted(
          filePath,
          'export const copy = () => window.navigator.clipboard.writeText("x");\n',
        ),
      ).toEqual([]);
    },
  );
});
