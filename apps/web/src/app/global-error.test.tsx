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
 * words come from both catalogs, English then German (#1393).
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
    expect(doc.querySelector("h1")?.textContent).toContain(
      shellEn.shell.globalError.title,
    );
    expect(doc.querySelector("button")?.textContent).toContain(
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

  /*
   * Both languages whatever the document said (#1393): on the first load
   * there is no earlier document to read a language from, so the page
   * says everything twice, English first, each block marked with its
   * own language; the reference, a value of no language, once.
   */
  it.each(["en", "de", ""])(
    'shows both languages, English first, each with its lang, the reference once (document lang "%s")',
    async (lang) => {
      await mount(lang);
      const en = shellEn.shell.globalError;
      const de = shellDe.shell.globalError;
      for (const key of [
        "title",
        "description",
        "reload",
        "reference",
      ] as const) {
        const english = [
          ...document.querySelectorAll<HTMLElement>('[lang="en"]'),
        ].find((element) => element.textContent === en[key]);
        const german = [
          ...document.querySelectorAll<HTMLElement>('[lang="de"]'),
        ].find((element) => element.textContent === de[key]);
        expect(english, `${key} in English`).toBeDefined();
        expect(german, `${key} in German`).toBeDefined();
        // English first, in reading order.
        expect(
          english!.compareDocumentPosition(german!) &
            Node.DOCUMENT_POSITION_FOLLOWING,
          key,
        ).toBeTruthy();
      }
      // One heading holds both titles; one button says both words.
      const headings = document.querySelectorAll("h1");
      expect(headings).toHaveLength(1);
      // Apart in plain text too (no stylesheet, a reader mode).
      expect(headings[0]!.textContent).toBe(`${en.title} ${de.title}`);
      expect(document.body.textContent).toContain(
        `${en.description} ${de.description}`,
      );
      const buttons = document.querySelectorAll("button");
      expect(buttons).toHaveLength(1);
      expect(buttons[0]!.textContent).toContain(en.reload);
      expect(buttons[0]!.textContent).toContain(de.reload);
      // The reference once.
      const text = document.body.textContent ?? "";
      expect(text.split("4092618373")).toHaveLength(2);
    },
  );

  it('"Reload" calls retry (which resets), and sends nothing', async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { retry, reset } = await mount("en");
    const reload = [...document.querySelectorAll("button")].find((button) =>
      button.textContent?.includes(shellEn.shell.globalError.reload),
    );
    await act(async () => reload!.click());
    expect(retry).toHaveBeenCalledTimes(1);
    expect(reset).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
