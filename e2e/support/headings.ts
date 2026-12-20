import type { Page } from "@playwright/test";

/**
 * The headings of the page as Chromium's accessibility tree has them,
 * each with its name and level, in document order. Playwright's own
 * `getByRole("heading", { level })` reads an `<h1>`'s level from its tag
 * and ignores `aria-level`; browsers and screen readers do not (HTML-AAM),
 * so a page that lowers a surface's `<h1>` with `aria-level` (the
 * dashboard page's scroll view) is checked here. Chromium only.
 */
export async function axHeadings(
  page: Page,
): Promise<{ name: string; level: number }[]> {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { nodes } = (await cdp.send("Accessibility.getFullAXTree")) as {
      nodes: {
        ignored: boolean;
        role?: { value?: string };
        name?: { value?: string };
        properties?: { name: string; value: { value?: unknown } }[];
      }[];
    };
    return nodes
      .filter((node) => !node.ignored && node.role?.value === "heading")
      .map((node) => ({
        name: String(node.name?.value ?? ""),
        level: Number(
          node.properties?.find((property) => property.name === "level")?.value
            .value ?? 0,
        ),
      }));
  } finally {
    await cdp.detach();
  }
}
