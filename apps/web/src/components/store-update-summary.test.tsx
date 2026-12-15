// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import type { StoreTemplateUpdateSummary } from "@netrics/contracts";
import { Banner } from "@netrics/ui/components/banner";

import { mountI18n } from "@/lib/i18n/test-render";
import { byRole } from "@/test/roles";

import { StoreUpdateSummary } from "./store-update-summary";

const none = { added: 0, changed: 0, removed: 0 };
const summary = (
  values: Partial<StoreTemplateUpdateSummary>,
): StoreTemplateUpdateSummary => ({
  measures: none,
  steps: none,
  widgets: none,
  conflicts: 0,
  removals: 0,
  ...values,
});

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

/** The summary's text, read from the banner it sits in on the Data page. */
async function shown(
  value: StoreTemplateUpdateSummary,
  locale: "en" | "de" = "en",
) {
  mounted = await mountI18n(
    <Banner
      tone="warning"
      role="region"
      aria-label="Template update for App portfolio"
      title="Template update for App portfolio"
    >
      <StoreUpdateSummary summary={value} />
    </Banner>,
    locale,
  );
  const region = byRole("region", "Template update for App portfolio");
  return (region.textContent ?? "")
    .replace("Template update for App portfolio", "")
    .replace(/\s+/g, " ")
    .trim();
}

describe("StoreUpdateSummary", () => {
  it("names each kind's first change in full and the rest by count", async () => {
    expect(
      await shown(
        summary({
          measures: { added: 1, changed: 2, removed: 0 },
          steps: { added: 0, changed: 3, removed: 0 },
          widgets: { added: 0, changed: 0, removed: 1 },
        }),
      ),
    ).toBe("2 measures changed, 1 added · 3 steps changed · 1 widget removed");
  });

  it("adds what waits for the customer's choice", async () => {
    expect(
      await shown(
        summary({
          measures: { added: 0, changed: 1, removed: 0 },
          conflicts: 2,
          removals: 1,
        }),
      ),
    ).toBe("1 measure changed · 2 need your choice · 1 proposed for removal");
  });

  it("lists only the choices when nothing else changes", async () => {
    expect(await shown(summary({ conflicts: 1 }))).toBe("1 needs your choice");
  });

  it("says when nothing changes", async () => {
    expect(await shown(summary({}))).toBe(
      "No changes to measures, steps or widgets",
    );
  });

  it("reads in German", async () => {
    expect(
      await shown(
        summary({ widgets: { added: 2, changed: 0, removed: 0 } }),
        "de",
      ),
    ).toBe("2 Widgets hinzugefügt");
  });

  it("is plain text in its container, with no styling of its own", async () => {
    await shown(summary({ conflicts: 1 }));
    const region = byRole("region", "Template update for App portfolio");
    // The Banner styles it; the summary adds no classed element.
    expect(region.querySelector("span[class]")).toBeNull();
  });
});
