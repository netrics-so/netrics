import { expect, type Locator } from "@playwright/test";

/**
 * Waits until React has hydrated `element` (attached its props and
 * handlers): a click or key on a freshly loaded page before that reaches
 * no listener, and Playwright does not retry it.
 */
export async function hydrated(element: Locator): Promise<void> {
  await expect
    .poll(() =>
      element.evaluate((node) =>
        Object.keys(node).some((key) => key.startsWith("__reactProps")),
      ),
    )
    .toBe(true);
}
