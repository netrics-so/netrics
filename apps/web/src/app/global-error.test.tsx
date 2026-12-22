// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { shellDe } from "@/messages/shell/de";
import { shellEn } from "@/messages/shell/en";

import GlobalError from "./global-error";

/*
 * The global error page (spec "Not found and errors outside the shell"):
 * it replaces the root layout, so it renders its own document with the
 * theme attribute, the fonts' classes, the logo and one error state; its
 * words come from both catalogs by the document's language as it was.
 * `global-error` cannot be reached by a journey without breaking the root
 * layout (spec "Risks"), so this test is its proof.
 */

vi.mock("@/fonts/fonts", () => ({ fontVariables: "font-a font-b" }));

const ERROR = Object.assign(new Error("secret internals at /srv/app"), {
  digest: "4092618373",
});

let root: Root | null = null;
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  document.documentElement.lang = "";
  document.body.innerHTML = "";
});

/** Mounts it on the client, under a document whose language is `lang`. */
async function mount(lang: string, retry = vi.fn(), reset = vi.fn()) {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  document.documentElement.lang = lang;
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () =>
    root!.render(<GlobalError error={ERROR} retry={retry} reset={reset} />),
  );
  return { retry, reset };
}

describe("global-error", () => {
  it("renders html with data-theme and the font classes, the logo and one alert", () => {
    // The server's render (no document): its own <html> and <body>.
    const html = renderToStaticMarkup(
      <GlobalError error={ERROR} retry={() => {}} reset={() => {}} />,
    );
    const doc = new DOMParser().parseFromString(html, "text/html");
    const root = doc.documentElement;
    expect(html.startsWith("<html")).toBe(true);
    expect(root.getAttribute("data-theme")).toBe("system");
    expect(root.getAttribute("lang")).toBe("en");
    expect(root.className).toBe("font-a font-b");
    // The logo (lockup and symbol, each named netrics) and one error state.
    expect(
      [...doc.querySelectorAll('[role="img"]')].map((logo) =>
        logo.getAttribute("aria-label"),
      ),
    ).toEqual(["netrics", "netrics"]);
    expect(doc.querySelectorAll('[role="alert"]')).toHaveLength(1);
    expect(doc.querySelectorAll("h1")).toHaveLength(1);
    expect(doc.querySelector("h1")?.textContent).toBe(
      shellEn.shell.globalError.title,
    );
    expect(doc.querySelector("button")?.textContent).toBe(
      shellEn.shell.globalError.reload,
    );
    // The digest is the only thing said about the error.
    expect(html).toContain("4092618373");
    expect(html).not.toContain("secret internals");
    expect(html).not.toContain("/srv/app");
    // Nothing of the app's frame or its notices.
    expect(doc.querySelector('[data-testid="site-frame"]')).toBe(null);
    expect(doc.querySelector('[data-testid="bottom-notice"]')).toBe(null);
  });

  it('with lang="de" on the document the German strings, with nothing English', async () => {
    await mount("de");
    const text = document.body.textContent ?? "";
    const de = shellDe.shell.globalError;
    const en = shellEn.shell.globalError;
    for (const key of ["title", "description", "reload", "reference"] as const)
      expect(text).toContain(de[key]);
    for (const key of ["title", "description", "reload", "reference"] as const)
      expect(text).not.toContain(en[key]);
    expect(document.documentElement.lang).toBe("de");
  });

  it("English when the document's language is unknown", async () => {
    await mount("");
    expect(document.body.textContent).toContain(
      shellEn.shell.globalError.title,
    );
  });

  it('"Reload" calls retry (which resets), and sends nothing', async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { retry, reset } = await mount("en");
    const reload = [...document.querySelectorAll("button")].find(
      (button) => button.textContent === shellEn.shell.globalError.reload,
    );
    await act(async () => reload!.click());
    expect(retry).toHaveBeenCalledTimes(1);
    expect(reset).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
