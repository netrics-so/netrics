// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import { Modal } from "#components/modal";

import { settle } from "../test/dom";

const listeners: (() => void)[] = [];
afterEach(() => {
  for (const remove of listeners.splice(0)) remove();
});

/** Records the keys a document or window listener hears. */
function hear(target: Document | Window, heard: string[], name: string) {
  const listener = (event: Event) =>
    heard.push(`${name}:${(event as KeyboardEvent).key}`);
  target.addEventListener("keydown", listener);
  listeners.push(() => target.removeEventListener("keydown", listener));
}

describe("a layer's keys", () => {
  it("never reach a key listener on the document or the window, Escape included, which still closes the layer", async () => {
    const closed: boolean[] = [];
    // React's root on the document itself, as Next.js hydrates a page.
    const root = createRoot(document);
    await act(async () =>
      root.render(
        <html lang="en">
          <body>
            <main>The page</main>
            <Modal
              open
              onOpenChange={(open) => closed.push(open)}
              title="Rename"
              footer={null}
            >
              <input aria-label="Name" />
            </Modal>
          </body>
        </html>,
      ),
    );
    await settle(20);
    const heard: string[] = [];
    hear(document, heard, "document");
    hear(window, heard, "window");
    const field = document.querySelector<HTMLInputElement>(
      'input[aria-label="Name"]',
    )!;
    for (const key of ["a", "s", "z"])
      field.dispatchEvent(
        new KeyboardEvent("keydown", { key, metaKey: true, bubbles: true }),
      );
    expect(heard).toEqual([]);
    // Escape too, and the layer still closes on it.
    field.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    await settle(20);
    expect(heard).toEqual([]);
    expect(closed).toEqual([false]);
    await act(async () => root.unmount());
  });
});
