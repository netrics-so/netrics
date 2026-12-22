// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Locale } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";

import { NewWorkspaceForm } from "./new-workspace-form";
import { useNewWorkspace } from "./use-new-workspace";

/*
 * The new workspace's two fields (moved from the old
 * create-workspace-form.test.tsx): both languages, the name's attributes
 * a password manager and the server's limit rely on, and the demo box
 * ticked.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));

function Form({ autoFocus }: { autoFocus?: boolean }) {
  const form = useNewWorkspace();
  return (
    <form>
      <NewWorkspaceForm form={form} autoFocus={autoFocus} />
    </form>
  );
}

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

async function mount(locale: Locale, autoFocus?: boolean) {
  ({ unmount } = await mountI18n(<Form autoFocus={autoFocus} />, locale));
}

const nameInput = () =>
  document.querySelector<HTMLInputElement>('input[name="name"]')!;
const box = () => document.querySelector<HTMLElement>('[role="checkbox"]')!;

describe("new workspace form", () => {
  it("renders in English", async () => {
    await mount("en");
    for (const text of [
      "Workspace name",
      "Add demo data and a sample dashboard",
      "Generated numbers to explore with. Delete them any time under Sources.",
    ])
      expect(document.body.textContent).toContain(text);
    expect(nameInput().placeholder).toBe("e.g. Acme");
  });

  it("renders in German", async () => {
    await mount("de");
    for (const text of [
      "Name des Workspaces",
      "Demodaten und ein Beispiel-Dashboard hinzufügen",
    ])
      expect(document.body.textContent).toContain(text);
    expect(nameInput().placeholder).toBe("z. B. Acme");
  });

  it("the name is an organization, at most 100 characters, labelled", async () => {
    await mount("en");
    expect(nameInput().autocomplete).toBe("organization");
    expect(nameInput().maxLength).toBe(100);
    const label = document.querySelector(`label[for="${nameInput().id}"]`);
    expect(label?.textContent).toContain("Workspace name");
  });

  it("the demo box starts ticked", async () => {
    await mount("en");
    expect(box().getAttribute("aria-checked")).toBe("true");
  });

  it("autoFocus puts the focus on the name", async () => {
    await mount("en", true);
    expect(document.activeElement).toBe(nameInput());
  });

  it("without autoFocus the focus stays where it was", async () => {
    await mount("en");
    expect(document.activeElement).not.toBe(nameInput());
  });
});
