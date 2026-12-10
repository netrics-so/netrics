// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import { allByRole, byRole, queryByRole } from "@/test/roles";

import { FilterValueNotes } from "./filter-value-notes";
import { PreviewNotes } from "./preview-notes";

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

describe("PreviewNotes", () => {
  it("says when a source's history is still loading (#635)", () => {
    const warnings = ["source_history_incomplete"];
    expect(renderI18n(<PreviewNotes warnings={warnings} />)).toContain(
      "History incomplete: a source is still loading earlier days",
    );
    expect(renderI18n(<PreviewNotes warnings={warnings} />, "de")).toContain(
      "Verlauf unvollständig: Eine Quelle lädt noch frühere Tage",
    );
  });

  it("lists each note in a named warning, a generic line for an unknown code", async () => {
    mounted = await mountI18n(
      <PreviewNotes warnings={["division_by_zero", "something_new"]} />,
    );
    const notes = byRole("note", "Preview notes");
    expect(notes.getAttribute("data-tone")).toBe("warning");
    expect(allByRole("listitem", undefined, notes)).toHaveLength(2);
  });

  it("shows nothing without warnings", async () => {
    mounted = await mountI18n(<PreviewNotes warnings={[]} />);
    expect(queryByRole("note")).toBeNull();
  });
});

describe("FilterValueNotes", () => {
  it("names a filter value that matches nothing, with its near spelling (#627)", async () => {
    mounted = await mountI18n(
      <FilterValueNotes
        notes={[
          { dimensionId: "country", value: "germany", suggestion: "Germany" },
          { dimensionId: "country", value: "Atlantis" },
        ]}
        dimensionName={(id) => (id === "country" ? "Country" : id)}
      />,
    );
    const notes = byRole("note", "Preview notes");
    const items = allByRole("listitem", undefined, notes).map(
      (item) => item.textContent,
    );
    expect(items).toHaveLength(2);
    expect(items[0]).toContain("germany");
    expect(items[0]).toContain("Country");
    expect(items[0]).toContain("Germany");
    expect(items[1]).toContain("Atlantis");
  });

  it("shows nothing without notes", async () => {
    mounted = await mountI18n(
      <FilterValueNotes notes={undefined} dimensionName={(id) => id} />,
    );
    expect(queryByRole("note")).toBeNull();
  });
});
