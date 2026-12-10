// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mountI18n } from "@/lib/i18n/test-render";
import { allByRole, byRole, queryByRole } from "@/test/roles";
import { SamplePager, type SamplePage } from "./sample-pager";

const rows = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ id: String(index) }));
const page = (sample: Partial<SamplePage>): SamplePage => ({
  fields: [{ id: "id", name: "ID", type: "string", nullable: false }],
  rows: rows(100),
  truncated: true,
  warnings: [],
  ...sample,
});
let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});
const render = async (
  sample: SamplePage,
  locale: "en" | "de" = "en",
  disabled = false,
  onPage: (offset: number) => void = () => {},
) => {
  mounted = await mountI18n(
    <SamplePager sample={sample} disabled={disabled} onPage={onPage} />,
    locale,
  );
};
const isDisabled = (button: HTMLElement) =>
  (button as HTMLButtonElement).disabled ||
  button.getAttribute("aria-disabled") === "true";

describe("sample row count and paging (#950)", () => {
  it.each([
    ["en", "Rows 1–100 of 1,234", "Previous", "Next"],
    ["de", "Zeilen 1–100 von 1.234", "Zurück", "Weiter"],
  ] as const)(
    "shows the full result's row count and pages it (%s)",
    async (locale, range, previous, next) => {
      const onPage = vi.fn();
      await render(page({ rowCount: 1234, offset: 0 }), locale, false, onPage);
      expect(byRole("status").textContent).toBe(range);
      expect(isDisabled(byRole("button", previous))).toBe(true);
      expect(isDisabled(byRole("button", next))).toBe(false);
      await act(async () => byRole("button", next).click());
      expect(onPage).toHaveBeenCalledWith(100);
    },
  );
  it("ends at the last page", async () => {
    const onPage = vi.fn();
    await render(
      page({ rowCount: 230, offset: 200, rows: rows(30), truncated: false }),
      "en",
      false,
      onPage,
    );
    expect(byRole("status").textContent).toBe("Rows 201–230 of 230");
    expect(isDisabled(byRole("button", "Previous"))).toBe(false);
    expect(isDisabled(byRole("button", "Next"))).toBe(true);
    await act(async () => byRole("button", "Previous").click());
    expect(onPage).toHaveBeenCalledWith(100);
  });
  it.each([
    ["en", 1, "1 row"],
    ["en", 42, "42 rows"],
    ["de", 42, "42 Zeilen"],
  ] as const)(
    "counts a result that fits one page without paging (%s, %i)",
    async (locale, count, text) => {
      await render(
        page({ rowCount: count, rows: rows(count), truncated: false }),
        locale,
      );
      expect(byRole("status").textContent).toBe(text);
      expect(allByRole("button")).toHaveLength(0);
    },
  );
  it("pauses paging while a newer sample is on its way", async () => {
    await render(page({ rowCount: 1234, offset: 100 }), "en", true);
    expect(allByRole("button").filter(isDisabled)).toHaveLength(2);
  });
  it("says more than the sample when an older server sends no count", async () => {
    await render(page({}));
    expect(byRole("status").textContent).toBe("More than 100 rows");
    await mounted!.unmount();
    await render(page({}), "de");
    expect(byRole("status").textContent).toBe("Mehr als 100 Zeilen");
  });
  it("says nothing while a source waits for its first report", async () => {
    await render(page({ rowCount: null, rows: [], truncated: false }));
    expect(queryByRole("status")).toBeNull();
    expect(document.body.textContent).toBe("");
  });
  it("names the pager, its count and buttons inside", async () => {
    await render(page({ rowCount: 1234, offset: 100 }));
    const group = byRole("group", "Sample pages");
    expect(byRole("status", undefined, group).textContent).toBe(
      "Rows 101–200 of 1,234",
    );
    expect(allByRole("button", undefined, group)).toHaveLength(2);
  });
});
