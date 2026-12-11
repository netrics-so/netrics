// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import type { PreparationGraph } from "@netrics/domain";
import { mountI18n } from "@/lib/i18n/test-render";
import { preparationStepStates } from "@/lib/preparation-editing";
import { accessibleDescription, allByRole, byRole } from "@/test/roles";
import { PreparationStepList } from "./preparation-step-list";

const graph: PreparationGraph = {
  version: 1,
  nodes: [
    { id: "a", type: "source", datasetId: "s1" },
    {
      id: "b",
      type: "calculate",
      input: "a",
      fieldId: "x",
      name: "X",
      expression: { kind: "literal", type: "integer", value: 1 },
    },
    {
      id: "c",
      type: "filter",
      input: "b",
      expression: { kind: "literal", type: "boolean", value: true },
    },
    { id: "d", type: "source", datasetId: "s2" },
    {
      id: "e",
      type: "join",
      left: "c",
      right: "d",
      keys: [{ left: "x", right: "x" }],
      mode: "left",
      cardinality: "many_to_one",
      rightPrefix: "r.",
    },
    { id: "f", type: "select", input: "d", fields: ["x"] },
  ],
  outputs: ["e", "f"],
};

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

describe("preparation step list", () => {
  it.each([
    [
      "en",
      "Failed",
      "This step failed. A referenced column is unavailable.",
      "Column: Net",
      "Affected",
    ],
    [
      "de",
      "Fehlgeschlagen",
      "Dieser Schritt ist fehlgeschlagen.",
      "Spalte: Net",
      "Betroffen",
    ],
  ] as const)(
    "shows the failure on its step and marks later steps (%s)",
    async (locale, failed, message, column, affected) => {
      mounted = await mountI18n(
        <PreparationStepList
          title="Steps"
          nodes={graph.nodes}
          selected="a"
          states={preparationStepStates(graph, "b")}
          failure={{
            message:
              locale === "en" ? "A referenced column is unavailable." : "x",
            column: "Net",
          }}
          label={(node) => ({ title: node.id })}
          disabled={false}
          onSelect={() => {}}
        />,
        locale,
      );
      const list = byRole("list", "Steps");
      const rows = [...list.querySelectorAll<HTMLElement>(":scope > li")];
      expect(rows).toHaveLength(6);
      const button = (id: string) => byRole("button", new RegExp(`^\\d?${id}`));
      // The failed step says so in words, with the message and the column.
      expect(rows[1]!.dataset.state).toBe("failed");
      expect(rows[1]!.textContent).toContain(failed);
      expect(rows[1]!.textContent).toContain(message);
      expect(rows[1]!.textContent).toContain(column);
      // Later steps that read its result are affected.
      expect(
        rows.filter((row) => row.dataset.state === "affected"),
      ).toHaveLength(2);
      expect(rows[2]!.textContent).toContain(affected);
      // Earlier steps stay usable and unmarked.
      expect(button("a").hasAttribute("disabled")).toBe(false);
      expect(accessibleDescription(button("a"))).toBe("");
      // Each marked step's button is described by its note.
      for (const id of ["b", "c", "e"])
        expect(accessibleDescription(button(id))).not.toBe("");
      expect(accessibleDescription(button("b"))).toContain(column);
    },
  );

  it("marks the selected step as the current one", async () => {
    mounted = await mountI18n(
      <PreparationStepList
        title="Steps"
        nodes={graph.nodes}
        selected="c"
        states={new Map()}
        failure={null}
        label={(node) => ({ title: node.id })}
        disabled={false}
        onSelect={() => {}}
      />,
    );
    const current = allByRole("button").filter(
      (button) => button.getAttribute("aria-current") === "step",
    );
    expect(current).toHaveLength(1);
    expect(current[0]!.textContent).toContain("c");
  });
});
