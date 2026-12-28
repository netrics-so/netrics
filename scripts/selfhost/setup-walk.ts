/**
 * First setup of a self-hosted installation through its web page, in a
 * headless Chromium (#1373). The `selfhost` CI job runs it against the
 * stack install.sh set up, behind Caddy with its own certificate:
 *
 *   node scripts/selfhost/setup-walk.ts <url> <token file> <cookie file>
 *
 * It opens `<url>/setup?token=…` (the link install.sh prints), waits for
 * the form to hydrate, fills the owner account by keyboard (the token is
 * prefilled from the link), submits with Enter and expects "Name your
 * workspace" at `/`. Back must not return to the link that held the used
 * token (the setup page replaces its history entry). The session the
 * browser ends with is written to <cookie file> in curl's format, for the
 * job's later curl steps (`curl -b <cookie file>`).
 *
 * The setup token is read from a file (never an argument or a variable
 * of the environment) and is printed nowhere: every line this script
 * writes, an error's included, goes through `scrub`, which removes the
 * token and its first characters. The CI job masks it as well.
 *
 * The owner it creates: Owner, owner@example.com, password-12345 (the
 * later steps of the job sign in with that address).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { chromium, type Cookie } from "@playwright/test";

/** install.sh's token: `hex 24`, 48 lowercase hex characters. */
const TOKEN = /^[0-9a-f]{48}$/;

/** The setup token from `file`; throws without repeating what it read. */
export function readToken(file: string): string {
  const token = readFileSync(file, "utf8").trim();
  if (!TOKEN.test(token))
    throw new Error(`${file} holds no setup token (48 hex characters)`);
  return token;
}

/** `text` without `token` and without its first 8 characters. */
export function scrub(text: string, token: string): string {
  return text
    .replaceAll(token, "[setup token]")
    .replaceAll(token.slice(0, 8), "[setup token]");
}

/** Cookies as curl reads them (the Netscape cookie file format). */
export function netscapeJar(
  cookies: Pick<
    Cookie,
    "name" | "value" | "domain" | "path" | "expires" | "httpOnly" | "secure"
  >[],
): string {
  const lines = cookies.map((cookie) =>
    [
      `${cookie.httpOnly ? "#HttpOnly_" : ""}${cookie.domain}`,
      cookie.domain.startsWith(".") ? "TRUE" : "FALSE",
      cookie.path,
      cookie.secure ? "TRUE" : "FALSE",
      // -1: a session cookie, 0 for curl.
      String(cookie.expires > 0 ? Math.floor(cookie.expires) : 0),
      cookie.name,
      cookie.value,
    ].join("\t"),
  );
  return ["# Netscape HTTP Cookie File", ...lines, ""].join("\n");
}

async function walk(url: string, token: string, jar: string) {
  const say = (line: string) => console.log(scrub(line, token));
  const browser = await chromium.launch();
  try {
    // Caddy signs localhost with its own CA.
    const context = await browser.newContext({
      ignoreHTTPSErrors: true,
      locale: "en-US",
    });
    context.setDefaultTimeout(60_000);
    const page = await context.newPage();

    // A page before the setup link, so Back has somewhere else to go.
    const before = `${url}/healthz`;
    await page.goto(before);
    say(`opened ${before}`);

    const response = await page.goto(
      `${url}/setup?token=${encodeURIComponent(token)}`,
    );
    if (response?.status() !== 200)
      throw new Error(`the setup page answered ${response?.status()}`);
    // Typing before hydration would post the form to the page itself.
    await page.waitForFunction(() => {
      const form = document.querySelector('[data-testid="setup-form"]');
      return (
        form !== null &&
        Object.keys(form).some((key) => key.startsWith("__reactProps"))
      );
    });
    say("the setup page rendered its form and hydrated");
    if (!(await page.getByLabel("Setup token").inputValue()))
      throw new Error("the setup token was not prefilled from the link");

    // Into Name, then on with Tab, as a person does; each Tab must reach
    // the next field.
    const next = async (field: string) => {
      await page.keyboard.press("Tab");
      const name = await page.evaluate(
        () => document.activeElement?.getAttribute("name") ?? "",
      );
      if (name !== field)
        throw new Error(`Tab reached "${name}", not ${field}`);
    };
    await page.getByLabel("Name", { exact: true }).focus();
    await page.keyboard.type("Owner");
    await next("email");
    await page.keyboard.type("owner@example.com");
    await next("password");
    await page.keyboard.type("password-12345");
    await page.keyboard.press("Enter");

    await page.getByRole("heading", { name: "Name your workspace" }).waitFor();
    const landed = new URL(page.url());
    if (landed.pathname !== "/" || landed.search !== "")
      throw new Error(`setup landed on ${landed.pathname}${landed.search}`);
    say(`setup done: "Name your workspace" at ${landed.pathname}`);

    await page.goBack();
    if (page.url() !== before)
      throw new Error(
        `Back went to ${page.url()}, not to the page before the setup link`,
      );
    say(`Back went to ${page.url()}, not to the setup link`);

    const cookies = await context.cookies(url);
    if (!cookies.some((cookie) => cookie.name.endsWith("session_token")))
      throw new Error("the browser holds no session cookie after setup");
    writeFileSync(jar, netscapeJar(cookies), { mode: 0o600 });
    say(`session written to ${jar} (${cookies.length} cookies)`);
  } finally {
    await browser.close();
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [url, tokenFile, jar] = process.argv.slice(2);
  if (!url || !tokenFile || !jar) {
    console.error(
      "usage: node scripts/selfhost/setup-walk.ts <url> <token file> <cookie file>",
    );
    process.exit(2);
  }
  let token = "";
  try {
    token = readToken(tokenFile);
    await walk(url.replace(/\/$/, ""), token, jar);
  } catch (error) {
    const text =
      error instanceof Error ? (error.stack ?? error.message) : String(error);
    console.error(`setup walk failed: ${token ? scrub(text, token) : text}`);
    process.exit(1);
  }
}
