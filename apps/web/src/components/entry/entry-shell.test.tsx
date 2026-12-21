// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

import { renderI18n } from "@/lib/i18n/test-render";

import { EntryBlock } from "./entry-block";
import { EntryShell } from "./entry-shell";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/i18n/server", async () => {
  const { webTranslator } = await import("@/lib/i18n/catalogs");
  return {
    getLocale: async () => "en",
    getT: async (namespace: string) => webTranslator("en", namespace as never),
  };
});

async function shell(account?: { email: string } | null, locale = "en") {
  const ui = await EntryShell({
    account: account ?? null,
    children: (
      <EntryBlock title="Name your workspace" description="One sentence.">
        <form>
          <input name="name" aria-label="Name" />
        </form>
      </EntryBlock>
    ),
  });
  return new DOMParser().parseFromString(
    renderI18n(ui, locale as "en"),
    "text/html",
  );
}

const slot = (doc: Document, name: string) =>
  doc.querySelector<HTMLElement>(`[data-slot="${name}"]`)!;

describe("EntryShell", () => {
  it("with account the footer names the address and offers Sign out", async () => {
    const doc = await shell({ email: "dana@example.org" });
    const footer = slot(doc, "entry-frame-footer");
    const account = footer.querySelector('[data-testid="entry-account"]')!;
    expect(account.textContent).toContain("Signed in as dana@example.org");
    const button = [...account.querySelectorAll("button")].find(
      (element) => element.textContent === "Sign out",
    );
    expect(button).toBeDefined();
    // It comes first in the footer, before the theme and Status.
    expect(footer.firstElementChild).toBe(account);
    expect(footer.textContent).toContain("Appearance");
    expect(footer.querySelector('a[href="/status"]')?.textContent).toBe(
      "Status",
    );
    // Without an account: no address and no Sign out.
    const signedOut = await shell(null);
    const plain = slot(signedOut, "entry-frame-footer");
    expect(plain.querySelector('[data-testid="entry-account"]')).toBeNull();
    expect(plain.textContent).not.toContain("Sign out");
  });

  it("the logo links to /", async () => {
    const doc = await shell();
    const logo = slot(doc, "entry-frame-logo");
    const link = logo.querySelector("a")!;
    expect(link.getAttribute("href")).toBe("/");
    // Named by the logo (an img named "netrics"), at the lockup's 132 px.
    const image = link.querySelector('[data-slot="logo"]')!;
    expect(image.getAttribute("role")).toBe("img");
    expect(image.getAttribute("aria-label")).toBe("netrics");
    expect(image.getAttribute("data-variant")).toBe("horizontal");
    expect(image.getAttribute("class")).toContain("w-33");
  });

  it("the brand pane's sentence is not the page's description", async () => {
    const doc = await shell();
    const pane = slot(doc, "entry-frame-brand");
    const sentence =
      "Your numbers on the wall, up to date. Nobody has to touch the screen.";
    expect(pane.textContent).toBe(sentence);
    // Hidden from assistive technology and out of the main.
    expect(pane.getAttribute("aria-hidden")).toBe("true");
    expect(doc.querySelector("main")!.textContent).not.toContain(sentence);
    // Nothing points at it as a description.
    for (const element of doc.querySelectorAll("[aria-describedby]"))
      for (const id of element.getAttribute("aria-describedby")!.split(" "))
        expect(pane.contains(doc.getElementById(id))).toBe(false);
    // The page's own description is the block's sentence.
    expect(
      slot(doc, "entry-frame-block").querySelector("h1 + p")?.textContent,
    ).toBe("One sentence.");
    // The board: paper on graphite, flipping once.
    const board = pane.querySelector('[data-slot="logo"]')!;
    expect(board.getAttribute("data-variant")).toBe("board");
    expect(board.getAttribute("data-tone")).toBe("on-brand");
    expect(pane.querySelectorAll('[data-slot="logo-flap"]')).toHaveLength(2);
  });

  it("speaks German", async () => {
    const doc = await shell({ email: "dana@example.org" }, "de");
    // The sentence comes from the shell's own translator (mocked English
    // here); the client parts follow the provider's language.
    expect(slot(doc, "entry-frame-footer").textContent).toContain(
      "Angemeldet als dana@example.org",
    );
    expect(slot(doc, "entry-frame-footer").textContent).toContain("Abmelden");
  });
});
