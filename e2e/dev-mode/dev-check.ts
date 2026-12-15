import { randomUUID } from "node:crypto";
import { appendFileSync, mkdirSync } from "node:fs";
import path from "node:path";

import { expect, type Page } from "@playwright/test";

import { workspaceEn } from "../../apps/web/src/messages/workspace/en.ts";
import { ORIGIN } from "../support/origin.ts";

/*
 * What fails a development-mode journey (#1241): an answer of the web app
 * with a status of 500 or more (a page, a server component's payload, a
 * route handler), an uncaught exception in the page, Next's error overlay
 * or its issues badge (development only: a runtime error, a failed
 * render), and the text of an error boundary (the workspace routes'
 * RouteError, Next's own fallbacks). Errors the server logged are checked
 * by the runner (apps/web/scripts/dev-journeys.ts), which reads next
 * dev's output.
 */

/** Whole texts (anchored), so a row's own error message never matches. */
const ERROR_TEXTS = [
  new RegExp(`^${workspaceEn.workspace.routeStates.errorTitle}$`),
  // Next's fallbacks without a boundary of the app's own.
  /^Application error: a (client|server)-side exception has occurred/,
  /^Internal Server Error\.?$/,
  /^Unhandled Runtime Error$/,
];

/** A window error browsers raise for layout loops: harmless, not a crash. */
const BENIGN_PAGE_ERROR = /^ResizeObserver loop/;

/** The modules a Turbopack update names (its `entries`' keys), at most 20. */
function updatedModules(value: unknown, found = new Set<string>()) {
  if (found.size >= 20 || value === null || typeof value !== "object")
    return found;
  for (const [key, inner] of Object.entries(value)) {
    if (key === "entries" && inner && typeof inner === "object")
      for (const id of Object.keys(inner)) found.add(id);
    else updatedModules(inner, found);
  }
  return found;
}

/** A short form of a message on next dev's HMR socket, or null to skip it. */
function hmrRecord(direction: "in" | "out", payload: string | Buffer) {
  if (typeof payload !== "string") return null; // React's debug channel.
  let message: Record<string, unknown>;
  try {
    message = JSON.parse(payload) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (direction === "out") {
    // Why the page reloads, as the client tells next dev.
    const event = String(message.event ?? "");
    if (!/reload/.test(event)) return null;
    return {
      type: `client: ${event}`,
      detail: [message.stackTrace, message.dependencyChain]
        .filter(Boolean)
        .map((part) => JSON.stringify(part))
        .join(" "),
    };
  }
  const type = String(message.type ?? "");
  if (type === "reloadPage") return { type, detail: String(message.data) };
  if (type === "turbopack-message") {
    const updates = Array.isArray(message.data) ? message.data : [];
    return {
      type,
      detail: updates
        .map((update: Record<string, unknown>) => {
          const resource = update.resource as { path?: string } | undefined;
          const instruction = update.instruction as
            { type?: string } | undefined;
          const modules = [...updatedModules(update.instruction)];
          return `${String(update.type)}${instruction?.type ? `/${instruction.type}` : ""} ${resource?.path ?? "?"}${modules.length ? ` [${modules.join(", ")}]` : ""}`;
        })
        .join("; "),
    };
  }
  if (
    [
      "serverComponentChanges",
      "serverOnlyChanges",
      "clientChanges",
      "middlewareChanges",
      "staticParamsChanged",
      "addedPage",
      "removedPage",
      "building",
      "built",
      "sync",
      "turbopack-connected",
    ].includes(type)
  )
    return { type, detail: "" };
  return null;
}

/*
 * What next dev's HMR socket said to each page and why each page reloaded
 * (#1260: a reload loop of every journey). One JSON line per message in
 * the run's folder (NETRICS_DEV_JOURNEYS_RUN_DIR, outside the repository),
 * plus every document load; the runner summarises them.
 */
function recordHmr(page: Page) {
  const dir = process.env.NETRICS_DEV_JOURNEYS_RUN_DIR;
  if (!dir) return;
  try {
    mkdirSync(path.join(dir, "hmr"), { recursive: true });
  } catch {
    return;
  }
  const file = path.join(dir, "hmr", `${randomUUID()}.jsonl`);
  // Paths only: no query string or fragment leaves the page.
  const pathOf = (url: string) => {
    try {
      return new URL(url).pathname;
    } catch {
      return "";
    }
  };
  // Never fails a journey: the diagnostics are a by-product.
  const write = (record: { type: string; detail: string }) => {
    try {
      appendFileSync(
        file,
        `${JSON.stringify({ at: Date.now(), url: pathOf(page.url()), ...record })}\n`,
      );
    } catch {
      // A full disk or a removed folder: the record is lost, not the run.
    }
  };
  page.on("websocket", (socket) => {
    if (!socket.url().includes("/_next/")) return;
    write({ type: "socket opened", detail: pathOf(socket.url()) });
    socket.on("framereceived", (frame) => {
      const record = hmrRecord("in", frame.payload);
      if (record) write(record);
    });
    socket.on("framesent", (frame) => {
      const record = hmrRecord("out", frame.payload);
      if (record) write(record);
    });
  });
  page.on("load", () => write({ type: "document load", detail: "" }));
}

/** Watches `page` from now on; `healthy(step)` fails on anything seen. */
export function watchDevErrors(page: Page) {
  recordHmr(page);
  const seen: string[] = [];
  page.on("response", (response) => {
    if (response.url().startsWith(ORIGIN) && response.status() >= 500)
      seen.push(
        `${response.status()} ${response.request().method()} ${response.url()}`,
      );
  });
  page.on("pageerror", (error) => {
    if (!BENIGN_PAGE_ERROR.test(error.message))
      seen.push(`page error: ${error.message}`);
  });
  return {
    /** Asserts that nothing failed up to `step` (a name for the report). */
    async healthy(step: string) {
      // Let the step settle first (a soft navigation has no load event):
      // no request for 500 ms, then one more frame. Absence asserted at
      // once would pass before a late overlay or boundary renders.
      await page.waitForLoadState("networkidle");
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(resolve)),
      );
      expect(seen, `${step}: failed requests or page errors`).toEqual([]);
      // The overlay and its badge live in next dev's own shadow root,
      // which these locators pierce.
      await expect(
        page.locator("[data-nextjs-dialog], [data-issues]"),
        `${step}: Next's error overlay`,
      ).toHaveCount(0);
      for (const text of ERROR_TEXTS)
        await expect(
          page.getByText(text),
          `${step}: an error boundary`,
        ).toHaveCount(0);
    },
  };
}
