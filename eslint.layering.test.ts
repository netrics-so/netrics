import { readdirSync, readFileSync } from "node:fs";
import { sep } from "node:path";

import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

import { SHADOW_TOKENS } from "./eslint.config.mjs";
import {
  STUDIO_DEPTH,
  STUDIO_FOLDERS,
  WEB_RESTRICTED_IMPORT_PATHS,
} from "./eslint.config.mjs";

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

// New admin code uses the tokens of @netrics/ui (ADR 0033): the package
// and all of apps/web/src but its dashboard-surface parts
// (DASHBOARD_SURFACES_WEB in eslint.config.mjs).
describe("tokens only, outside the dashboard surfaces", () => {
  async function tokenErrors(filePath: string, source: string) {
    const [result] = await eslint.lintText(source, { filePath });
    return (result?.messages ?? [])
      .filter((message) => message.message.includes("token"))
      .map((message) => message.message);
  }

  it.each([
    'export const a = "#fff";\n',
    'export const a = "bg-[#1a2b3c] p-2";\n',
    'export const a = "color: rgb(0 0 0)";\n',
    "export const a = `fill-[oklch(0.5_0.1_200)]`;\n",
    'export const a = "hsla(0, 0%, 0%, .5)";\n',
    'export const a = "p-2 bg-[red]";\n',
    'export const a = "hover:text-[color:var(--x)]";\n',
    'export const a = "border-[papayawhip]";\n',
  ])("rejects the colour in %s", async (source) => {
    for (const file of [
      "packages/ui/src/components/x.tsx",
      "packages/ui/src/lib/x.ts",
      "apps/web/src/components/shell/x.tsx",
      "apps/web/src/components/shell/x.ts",
      "apps/web/src/app/gallery/sections/x.tsx",
      // Rebuilt on @netrics/ui: the workspace layout and the Overview.
      "apps/web/src/app/workspaces/[workspaceId]/layout.tsx",
      "apps/web/src/app/workspaces/[workspaceId]/(overview)/page.tsx",
      // Rebuilt in stage 2: the Connected list.
      "apps/web/src/app/workspaces/[workspaceId]/sources/page.tsx",
      // The connection page's frame and Overview.
      "apps/web/src/app/workspaces/[workspaceId]/connections/[connectionId]/page.tsx",
      "apps/web/src/app/workspaces/[workspaceId]/connections/[connectionId]/tabs/overview.tsx",
      // Its Settings tab (Task 16) and the custom API login in it.
      "apps/web/src/app/workspaces/[workspaceId]/connections/[connectionId]/tabs/settings.tsx",
      "apps/web/src/app/workspaces/[workspaceId]/connections/finish-setup.tsx",
      "apps/web/src/components/custom-api/connection-login.tsx",
      // Its key panels (Task 17).
      "apps/web/src/app/workspaces/[workspaceId]/connections/[connectionId]/signed-key-panel.tsx",
      "apps/web/src/app/workspaces/[workspaceId]/connections/[connectionId]/app-store-analytics-panel.tsx",
      "apps/web/src/app/workspaces/[workspaceId]/connections/[connectionId]/app-store-reviews-panel.tsx",
      // Its provider panels and the update review (Task 18): nothing of
      // the connection page is legacy any more.
      "apps/web/src/app/workspaces/[workspaceId]/connections/[connectionId]/add-ad-account-panel.tsx",
      "apps/web/src/app/workspaces/[workspaceId]/connections/[connectionId]/custom-api-update/page.tsx",
      "apps/web/src/app/workspaces/[workspaceId]/connections/search-console-settings.tsx",
      "apps/web/src/app/workspaces/[workspaceId]/connections/store-connection-settings.tsx",
      "apps/web/src/app/workspaces/[workspaceId]/connections/new/apple-ads-setup.tsx",
      "apps/web/src/components/custom-api/connection-update-review.tsx",
      // The custom API builder's frame and the new custom API's page
      // (Task 21).
      "apps/web/src/components/custom-api/builder.tsx",
      "apps/web/src/app/workspaces/[workspaceId]/custom-apis/new/page.tsx",
      // Its Basics, Login and Request steps (Task 22).
      "apps/web/src/components/custom-api/step-basics.tsx",
      "apps/web/src/components/custom-api/step-login.tsx",
      "apps/web/src/components/custom-api/step-request.tsx",
      "apps/web/src/components/custom-api/request-body.tsx",
      "apps/web/src/components/custom-api/read-only-confirm.tsx",
      // Its Response, Paging and Review steps and the test panel (Task 23):
      // nothing of components/custom-api is legacy any more.
      "apps/web/src/components/custom-api/step-response.tsx",
      "apps/web/src/components/custom-api/step-paging.tsx",
      "apps/web/src/components/custom-api/step-schedule.tsx",
      "apps/web/src/components/custom-api/field-mapping.tsx",
      "apps/web/src/components/custom-api/json-tree.tsx",
      "apps/web/src/components/custom-api/test-panel.tsx",
      // Add source (Task 19): the wizard, its page and the connector grid.
      "apps/web/src/app/workspaces/[workspaceId]/connections/new/page.tsx",
      "apps/web/src/app/workspaces/[workspaceId]/connections/new/new-connection-wizard.tsx",
      "apps/web/src/app/workspaces/[workspaceId]/connections/new/step-choose.tsx",
      "apps/web/src/components/sources/connector-grid.tsx",
      // A folder that did not exist when the list was made: covered.
      "apps/web/src/app/workspaces/[workspaceId]/reports/page.tsx",
      "apps/web/src/app/reports/page.tsx",
      "apps/web/src/components/reports/x.tsx",
    ])
      expect(await tokenErrors(file, source), file).toEqual([
        expect.stringContaining("colour token"),
      ]);
  });

  it("holds every file of the Studio's chrome to the tokens (stage 5)", async () => {
    const source = 'export const a = "#fff";\n';
    // The whole of components/studio-editor, its region folders and the
    // files one level up: no part of it is a dashboard surface any more.
    for (const file of [
      "apps/web/src/components/studio-editor/context/x.ts",
      "apps/web/src/components/studio-editor/x.tsx",
    ])
      expect(await tokenErrors(file, source), file).toEqual([
        expect.stringContaining("colour token"),
      ]);
  });

  it("rejects a colour in an inline style, but not a token", async () => {
    const file = "apps/web/src/components/reports/x.tsx";
    for (const value of ['"red"', '"white"', '"hotpink"'])
      expect(
        await tokenErrors(
          file,
          `export const A = () => <p style={{ color: ${value} }} />;\n`,
        ),
        value,
      ).toHaveLength(1);
    for (const value of ['"var(--ink)"', '"transparent"', '"currentColor"'])
      expect(
        await tokenErrors(
          file,
          `export const A = () => <p style={{ backgroundColor: ${value} }} />;\n`,
        ),
        value,
      ).toEqual([]);
  });

  // A link's fragment can spell a hex colour ("#add", "#fade"): it is
  // not one where only a fragment can stand, after a path or query, or as
  // a link's target or a hash.
  it.each([
    'export const A = () => <a href="#add">Add</a>;\n',
    'export const A = () => <Link href="/sources#add" to="#fade" />;\n',
    'export const a = "/workspaces/w/sources?tab=sync#bad";\n',
    "export const a = `/sources/${1}#add`;\n",
    'export const a = { hash: "#cafe", href: "#bed" };\n',
    'export const a = new URL("https://example.com/a#dead");\n',
  ])("takes the fragment in %s for no colour", async (source) => {
    expect(
      await tokenErrors("apps/web/src/components/shell/x.tsx", source),
    ).toEqual([]);
  });

  it.each([
    'export const a = "#add";\n',
    'export const a = "border-[#fade] p-2";\n',
    'export const a = "1px solid #bad";\n',
    'export const a = "linear-gradient(#cafe,#fff)";\n',
    'export const A = () => <p title="#add" />;\n',
    "export const a = `bg-[#add] ${1}`;\n",
    "export const a = `${1} border-[#fade]`;\n",
    // A gradient's or a chart's stops are colours, whatever the key.
    'export const a = { from: "transparent", to: "#000" };\n',
  ])("still takes the colour in %s for one", async (source) => {
    expect(
      await tokenErrors("apps/web/src/components/shell/x.tsx", source),
    ).toEqual([expect.stringContaining("colour token")]);
  });

  it.each([
    ['export const a = "min-[800px]:grid";\n', "breakpoint token"],
    ['export const a = "p-2 max-[1100px]:hidden";\n', "breakpoint token"],
    ['export const a = "transition duration-150";\n', "motion token"],
    ['export const a = "duration-[320ms]";\n', "motion token"],
  ])("rejects %s", async (source, token) => {
    for (const file of [
      "packages/ui/src/components/x.tsx",
      "apps/web/src/app/reports/page.tsx",
    ])
      expect(await tokenErrors(file, source), file).toEqual([
        expect.stringContaining(token),
      ]);
  });

  it.each([
    'export const a = "aria-[current]:shadow-xs";\n',
    'export const a = "p-2 shadow-sm";\n',
    'export const a = "hover:shadow-lg!";\n',
    'export const a = "rounded-card shadow";\n',
    'export const a = "hover:shadow p-2";\n',
    'export const a = "shadow!";\n',
    'export const a = "shadow-layer shadow-ink/20";\n',
  ])("rejects the shadow that is not a token in %s", async (source) => {
    for (const file of [
      "packages/ui/src/components/x.tsx",
      "apps/web/src/components/shell/x.tsx",
    ])
      expect(await tokenErrors(file, source), file).toEqual([
        expect.stringContaining("shadow token"),
      ]);
  });

  it("says that a shadow colour is not one", async () => {
    expect(
      await tokenErrors(
        "apps/web/src/components/shell/x.tsx",
        'export const a = "shadow-ink/20";\n',
      ),
    ).toEqual([expect.stringContaining("no shadow colour")]);
  });

  it("allows the shadow tokens, none and an arbitrary shadow", async () => {
    const source = `export const a = "${[
      ...SHADOW_TOKENS.map((name) => `aria-[current]:shadow-${name}`),
      "shadow-none",
      "shadow-[inset_0_0_0_1px_var(--line)]",
      "drop-shadow-none",
    ].join(" ")}";\n`;
    expect(
      await tokenErrors("apps/web/src/components/shell/x.tsx", source),
    ).toEqual([]);
  });

  it("knows the shadow tokens of the theme", () => {
    const theme = readFileSync("packages/ui/src/styles/styles.css", "utf8");
    expect(
      [...theme.matchAll(/^\s*--shadow-([a-z]+):/gm)].map((match) => match[1]),
    ).toEqual(SHADOW_TOKENS);
  });

  it("keeps the other rules of the files it reaches (.tsx and .ts)", async () => {
    const [tsx] = await eslint.lintText(
      'export function A() {\n  return <p className="bg-[red]">Hello there</p>;\n}\n',
      { filePath: "apps/web/src/components/shell/x.tsx" },
    );
    expect(tsx?.messages.map((message) => message.message).sort()).toEqual([
      expect.stringContaining("colour token"),
      expect.stringContaining("message catalog"),
    ]);
    const [ts] = await eslint.lintText(
      'export const a = "#fff";\nexport const r = fetch("http://api:3001/v1/me");\n',
      { filePath: "apps/web/src/components/shell/x.ts" },
    );
    expect(ts?.messages.map((message) => message.message).sort()).toEqual([
      expect.stringContaining("apiFetch"),
      expect.stringContaining("colour token"),
    ]);
  });

  it.each([
    'export const a = "bg-surface text-ink-muted rounded-card";\n',
    'export const a = "var(--ink)";\n',
    'export const a = "#main";\n',
    'export const a = "item #12";\n',
    'export const a = "phone:grid max-phone:hidden duration-fast";\n',
    'export const a = "text-[13px] border-[1.5px] bg-transparent";\n',
    'export const a = "max-w-[min(20rem,100%)] min-h-[38px]";\n',
  ])("allows %s", async (source) => {
    expect(
      await tokenErrors("packages/ui/src/components/x.tsx", source),
    ).toEqual([]);
  });

  it.each([
    "apps/web/src/components/studio/x.ts",
    "apps/web/src/messages/settings/en.ts",
  ])("leaves the dashboard and catalog file %s alone", async (file) => {
    expect(await tokenErrors(file, 'export const a = "#fff";\n')).toEqual([]);
  });

  it("no page reads DataTable's markup: it asks the table's ref", () => {
    // The row link's slot, its hidden copies, the row action and the row
    // key are the package's; a page uses DataTableHandle (rowKeys,
    // rowControl) and the app's useRowFocusAfterRemoval instead.
    const internal =
      /data-slot="data-table-|data-row-action|data-row-key|:not\(\[aria-hidden="true"\]\)/;
    const scanned = (
      readdirSync("apps/web/src", { recursive: true }) as string[]
    )
      .map((file) => file.split(sep).join("/"))
      .filter(
        (file) => /\.(ts|tsx)$/.test(file) && !/\.test\.tsx?$/.test(file),
      );
    // It sees what it guards: the files that ask the table's ref, and the
    // markup the old readers used.
    expect(scanned).toEqual(
      expect.arrayContaining([
        "components/data/use-list-return.ts",
        "components/data/model/use-item-flyout.tsx",
      ]),
    );
    expect(scanned.length).toBeGreaterThan(500);
    expect(
      internal.test(
        `row.querySelector('[data-slot="data-table-link"]:not([aria-hidden="true"])')`,
      ),
    ).toBe(true);
    const readers = scanned
      .filter((file) =>
        internal.test(readFileSync(`apps/web/src/${file}`, "utf8")),
      )
      .sort();
    expect(readers).toEqual([]);
  });

  it("knows every stylesheet in apps/web: no new page CSS", () => {
    const sheets = (
      readdirSync("apps/web/src", { recursive: true }) as string[]
    )
      .filter((file) => file.endsWith(".css"))
      .map((file) => file.split(sep).join("/"))
      .sort();
    // The old admin CSS is gone (milestone 18); nothing is added.
    expect(sheets).toEqual(
      ["app/admin.css", "app/gallery/gallery.css", "app/tv.css"].sort(),
    );
  });
});

describe("@netrics/ui holds no app", () => {
  it.each([
    ['import Link from "next/link";', "Next.js"],
    ['import { useRouter } from "next/navigation";', "Next.js"],
    [
      'import { shellEn } from "../../../../apps/web/src/messages/shell/en";',
      "catalogs",
    ],
    ['import { useT } from "@/lib/i18n/client";', "catalogs"],
  ])("rejects %s", async (source, about) => {
    const errors = await layeringErrors(
      "packages/ui/src/components/x.tsx",
      `${source}\nexport {};\n`,
    );
    expect(errors).toEqual([
      expect.objectContaining({ message: expect.stringContaining(about) }),
    ]);
  });
});

describe("flyouts in apps/web", () => {
  const source =
    'import { Flyout } from "@netrics/ui/components/flyout";\nexport { Flyout };\n';
  it("come from GuardedFlyout, which registers the leave guard", async () => {
    const errors = await layeringErrors(
      "apps/web/src/app/reports/page.tsx",
      source,
    );
    expect(errors).toEqual([
      expect.objectContaining({
        message: expect.stringContaining("GuardedFlyout"),
      }),
    ]);
    expect(
      await layeringErrors(
        "apps/web/src/components/guarded-flyout.tsx",
        source,
      ),
    ).toEqual([]);
  });
});

describe("FieldLabel in apps/web", () => {
  const fieldLabel =
    'import { FieldLabel } from "@netrics/ui/components/field";\nexport { FieldLabel };\n';
  const field =
    'import { Field } from "@netrics/ui/components/field";\nexport { Field };\n';
  const flyout =
    'import { Flyout } from "@netrics/ui/components/flyout";\nexport { Flyout };\n';
  // An app page, and a file under a Studio region, whose block sets the
  // rule again with its own patterns (flat config replaces the options).
  const files = [
    "apps/web/src/app/reports/page.tsx",
    "apps/web/src/components/studio-editor/rail/x.tsx",
  ];

  it.each(files)(
    "is refused in %s: a field is labelled by Field",
    async (file) => {
      expect(await layeringErrors(file, fieldLabel)).toEqual([
        expect.objectContaining({ message: expect.stringContaining("Field") }),
      ]);
    },
  );

  it.each(files)("Field itself is allowed in %s", async (file) => {
    expect(await layeringErrors(file, field)).toEqual([]);
  });

  it.each(files)("the bare Flyout is still refused in %s", async (file) => {
    expect(await layeringErrors(file, flyout)).toEqual([
      expect.objectContaining({
        message: expect.stringContaining("GuardedFlyout"),
      }),
    ]);
  });

  it("the package's own components still use it", async () => {
    expect(
      await layeringErrors(
        "packages/ui/src/components/x.tsx",
        'import { FieldLabel } from "./field";\nexport { FieldLabel };\n',
      ),
    ).toEqual([]);
  });
});

describe("cn", () => {
  it.each([
    "packages/ui/src/components/x.tsx",
    "apps/web/src/components/shell/x.tsx",
  ])("comes from @netrics/ui/lib/cn in %s", async (filePath) => {
    const errors = await layeringErrors(
      filePath,
      'import { cn } from "cn";\nexport { cn };\n',
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]!.message).toContain("@netrics/ui/lib/cn");
  });

  it.each([
    ["packages/ui/src/lib/cn.ts", 'import { createCn } from "cn/config";'],
    ["packages/ui/src/lib/cn.ts", 'import { cn } from "cn";'],
    ["packages/ui/src/components/x.tsx", 'import { cn } from "#lib/cn";'],
    ["apps/web/src/x.tsx", 'import { cn } from "@netrics/ui/lib/cn";'],
  ])("allows %s: %s", async (filePath, source) => {
    expect(await layeringErrors(filePath, `${source}\nexport {};\n`)).toEqual(
      [],
    );
  });

  it.each(["@netrics/database", "@netrics/domain"])(
    "keeps @netrics/ui free of %s",
    async (module) => {
      const errors = await layeringErrors(
        "packages/ui/src/components/x.tsx",
        `import * as dep from "${module}";\nexport { dep };\n`,
      );
      expect(errors).toHaveLength(1);
      expect(errors[0]!.message).toContain("PACKAGE_LAYERS");
    },
  );
});

describe("the Studio's regions (studio-editor/)", () => {
  const se = "apps/web/src/components/studio-editor";
  const importing = (from: string) =>
    `import * as dep from "${from}";\nexport { dep };\n`;

  it.each([
    [`${se}/rail/x.tsx`, "../stage/stage", "another region"],
    [`${se}/context/x.ts`, "../inspector/inspector", "a region"],
    [`${se}/shared/x.ts`, "../context/studio-context", "shared/"],
    [`${se}/session/x.ts`, "../bar/studio-bar", "a region"],
  ])("refuses %s importing %s", async (filePath, from, about) => {
    const errors = await layeringErrors(filePath, importing(from));
    expect(errors).toEqual([
      expect.objectContaining({ message: expect.stringContaining(about) }),
    ]);
  });

  it.each([
    [`${se}/rail/x.tsx`, "../shared/use-target-name"],
    [`${se}/rail/x.tsx`, "../context/studio-context"],
    [`${se}/rail/x.tsx`, "../session/use-removal-notice"],
    [`${se}/session/x.ts`, "../context/studio-context"],
    [`${se}/context/x.ts`, "../shared/studio-types"],
    [`${se}/shared/x.ts`, "./studio-types"],
    [`${se}/shared/x.ts`, "@/components/confirm-dialog"],
    [`${se}/studio-editor.tsx`, "./stage/stage"],
    [`${se}/rail/x.test.tsx`, "../stage/stage"],
  ])("allows %s importing %s", async (filePath, from) => {
    expect(await layeringErrors(filePath, importing(from))).toEqual([]);
  });

  it("lets context/ read session/'s types, not its code", async () => {
    const file = `${se}/context/x.ts`;
    expect(
      await layeringErrors(
        file,
        'import type { StudioSession } from "../session/use-studio-save";\nexport type { StudioSession };\n',
      ),
    ).toEqual([]);
    expect(
      await layeringErrors(file, importing("../session/use-studio-save")),
    ).toHaveLength(1);
  });

  it("refuses an import of studio-editor.tsx, which composes the Studio", async () => {
    const errors = await layeringErrors(
      `${se}/inspector/fields/x.tsx`,
      importing("../../studio-editor"),
    );
    expect(errors).toContainEqual(
      expect.objectContaining({
        message: expect.stringContaining("composes the Studio"),
      }),
    );
  });

  it("refuses an import of another region by its full path", async () => {
    const errors = await layeringErrors(
      `${se}/rail/x.tsx`,
      importing("@/components/studio-editor/stage/stage"),
    );
    expect(errors).toHaveLength(1);
  });

  // Flat config replaces a rule's options: the region blocks keep the
  // web app's own bans (WEB_RESTRICTED_IMPORT_PATHS).
  it.each(WEB_RESTRICTED_IMPORT_PATHS.map((entry) => [entry.name, entry]))(
    "still refuses %s under rail/",
    async (_name, entry) => {
      const names = "importNames" in entry ? entry.importNames : undefined;
      const source = names
        ? `import { ${names[0]} } from "${entry.name}";\nexport { ${names[0]} };\n`
        : importing(entry.name);
      const errors = await layeringErrors(`${se}/rail/x.tsx`, source);
      expect(errors).toEqual([
        expect.objectContaining({
          message: expect.stringContaining(entry.message),
        }),
      ]);
    },
  );

  it("lists the bare Flyout and cn among the web app's bans", () => {
    expect(WEB_RESTRICTED_IMPORT_PATHS.map((entry) => entry.name)).toEqual(
      expect.arrayContaining(["cn", "@netrics/ui/components/flyout"]),
    );
  });

  // The blocks are allowlists inside studio-editor/: a path that leaves
  // the folder and comes back, a redundant segment, a subfolder, a folder
  // no block places and the test helpers are refused too.
  it.each([
    [`${se}/rail/x.tsx`, "../../studio-editor/stage/stage"],
    [`${se}/rail/x.tsx`, "./../stage/stage"],
    [`${se}/rail/x.tsx`, ".././stage/stage"],
    [`${se}/rail/x.tsx`, "../rail/../stage/stage"],
    [
      `${se}/rail/x.tsx`,
      "@/components/studio-editor/../studio-editor/stage/stage",
    ],
    [`${se}/rail/x.tsx`, "@/components/studio-editor/./stage/stage"],
    [`${se}/rail/x.tsx`, "../newfolder/x"],
    [`${se}/rail/x.tsx`, "@/components/studio-editor/newfolder/x"],
    [`${se}/rail/x.tsx`, "../test-hook"],
    [`${se}/rail/x.tsx`, "../inspector/test-studio"],
    [`${se}/inspector/x.tsx`, "./test-studio"],
    [`${se}/inspector/fields/x.tsx`, "../test-studio"],
    [`${se}/inspector/x.tsx`, "./fields/family-test-harness"],
    [`${se}/studio-editor.tsx`, "./test-hook"],
    [`${se}/shared/x.ts`, "../../studio-editor/context/studio-context"],
    [`${se}/shared/sub/x.ts`, "../../context/studio-context"],
    [`${se}/shared/sub/x.ts`, "../../stage/stage"],
    [`${se}/inspector/fields/deeper/x.tsx`, "../../../stage/stage"],
    [`${se}/newfolder/x.tsx`, "../stage/stage"],
    [`${se}/newfolder/x.tsx`, "@/components/studio-editor/shared/x"],
    // A test helper named with its extension.
    [`${se}/inspector/x.tsx`, "./test-studio.tsx"],
    [`${se}/inspector/x.tsx`, "./fields/family-test-harness.tsx"],
    [
      `${se}/inspector/x.tsx`,
      "@/components/studio-editor/inspector/test-studio.tsx",
    ],
    [`${se}/studio-editor.tsx`, "./test-hook.tsx"],
    // Another region named with its extension.
    [`${se}/rail/x.tsx`, "../stage/stage.tsx"],
    [`${se}/rail/x.tsx`, "@/components/studio-editor/stage/stage.ts"],
    [`${se}/rail/x.tsx`, "../studio-editor.tsx"],
    [`${se}/rail/x.tsx`, "@/components/studio-editor/studio-editor.tsx"],
    [`${se}/context/x.ts`, "../inspector/inspector.tsx"],
    [`${se}/shared/x.ts`, "../context/studio-context.tsx"],
    [`${se}/session/x.ts`, "../bar/studio-bar.tsx"],
    // The studio-editor/ root by a bare path (an index there).
    [`${se}/rail/x.tsx`, ".."],
    [`${se}/rail/x.tsx`, "../"],
    [`${se}/inspector/fields/x.tsx`, "../.."],
  ])("refuses %s importing %s (every spelling)", async (filePath, from) => {
    // One error per rule the path breaks (a redundant spelling into
    // another region breaks two).
    const errors = await layeringErrors(filePath, importing(from));
    expect(errors.length).toBeGreaterThan(0);
    expect(
      errors.every((error) => error.message.includes("Studio boundary")),
    ).toBe(true);
  });

  it.each([
    [`${se}/rail/x.tsx`, "./slide-row"],
    [`${se}/rail/x.tsx`, "@/components/studio-editor/shared/x"],
    [`${se}/rail/x.tsx`, "../../studio/slide-canvas"],
    [`${se}/rail/x.tsx`, "@/components/confirm-dialog"],
    [`${se}/inspector/fields/x.tsx`, "../../shared/x"],
    [`${se}/inspector/fields/x.tsx`, "../image-field"],
    [`${se}/inspector/fields/x.tsx`, "../../context/studio-context"],
    [`${se}/inspector/fields/deeper/x.tsx`, "../../../shared/x"],
    [`${se}/shared/sub/x.ts`, "../x"],
    [`${se}/shared/sub/x.ts`, "../../shared/x"],
    [`${se}/shared/sub/x.ts`, "@/lib/studio-keys"],
    [`${se}/studio-editor.tsx`, "./phone/review-mode"],
    [`${se}/inspector/test-studio.tsx`, "../test-hook"],
  ])("allows %s importing %s", async (filePath, from) => {
    expect(await layeringErrors(filePath, importing(from))).toEqual([]);
  });

  it("places every folder under studio-editor/ in a block", () => {
    const folders = readdirSync(se, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    expect([...STUDIO_FOLDERS].sort()).toEqual(folders);
  });

  // The root holds only the composer and the test hook: a new file there
  // (an index re-exporting a region) would sit outside every allowlist.
  it("holds no other source file at the studio-editor/ root", () => {
    const files = readdirSync(se, { withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.[cm]?[jt]sx?$/.test(entry.name))
      .map((entry) => entry.name)
      .sort();
    expect(files).toEqual(["studio-editor.tsx", "test-hook.tsx"]);
  });

  it("has no file deeper than the blocks reach", () => {
    const depths = readdirSync(se, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file))
      .map((file) => file.split(sep).length - 1);
    expect(Math.max(...depths)).toBeLessThanOrEqual(STUDIO_DEPTH);
  });

  // no-restricted-imports sees static imports only: each `import("…")`
  // (a dynamic import or a type query) is linted as a static import from
  // the same file.
  async function dynamicImportErrors(filePath: string, source: string) {
    const specs = [
      ...source.matchAll(/\bimport\(\s*(["'`])((?:(?!\1|\$\{).)+)\1\s*\)/g),
    ];
    const errors = [];
    for (const [, , spec] of specs)
      errors.push(...(await layeringErrors(filePath, importing(spec!))));
    return errors;
  }

  it("refuses a dynamic import or a type query across the boundary", async () => {
    const file = `${se}/rail/x.tsx`;
    expect(
      await dynamicImportErrors(
        file,
        'export const load = () => import("../stage/stage");\n',
      ),
    ).toHaveLength(1);
    expect(
      await dynamicImportErrors(
        file,
        'export type T = import("../inspector/inspector").X;\n',
      ),
    ).toHaveLength(1);
    expect(
      await dynamicImportErrors(
        file,
        'export type T = import("@/lib/studio-document").StudioAction;\n',
      ),
    ).toEqual([]);
    expect(
      await dynamicImportErrors(
        file,
        "export const load = () => import(`../stage/stage`);\n",
      ),
    ).toHaveLength(1);
  });

  it("finds no dynamic import across the boundary in the Studio", async () => {
    const files = readdirSync(se, { recursive: true, encoding: "utf8" })
      .map((file) => file.split(sep).join("/"))
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file));
    expect(files.length).toBeGreaterThan(50);
    const found = [];
    for (const file of files) {
      const path = `${se}/${file}`;
      const errors = await dynamicImportErrors(
        path,
        readFileSync(path, "utf8"),
      );
      found.push(...errors.map((error) => `${file}: ${error.message}`));
    }
    expect(found).toEqual([]);
  });

  // The import rules cover .ts and .tsx; with allowJs on, a .js or .jsx
  // source would be outside them.
  const scriptSources = (files: readonly string[]) =>
    files.filter((file) => /\.(?:[cm]?js|jsx)$/.test(file));

  it("finds a .js or .jsx source among files (self-test)", () => {
    expect(
      scriptSources(["a/x.tsx", "a/y.js", "b/z.jsx", "c/w.mjs", "d/v.ts"]),
    ).toEqual(["a/y.js", "b/z.jsx", "c/w.mjs"]);
  });

  it("has no .js or .jsx source file under apps/web/src", () => {
    const files = readdirSync("apps/web/src", {
      recursive: true,
      encoding: "utf8",
    }).map((file) => file.split(sep).join("/"));
    expect(files.length).toBeGreaterThan(500);
    expect(scriptSources(files)).toEqual([]);
  });
});
