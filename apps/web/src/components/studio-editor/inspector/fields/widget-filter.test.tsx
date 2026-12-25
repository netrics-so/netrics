// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import type { DataExpression, DataField } from "@netrics/domain";
import { parseDataFormula } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import { click } from "../test-studio";
import { type as typeInto } from "../test-studio";
import { byRole, queryByRole } from "@/test/roles";

import { WidgetFilterField } from "./widget-filter";

/*
 * A measure widget's filter (spec "Shared parts adopted": ExpressionField;
 * web UI redesign, stage 5, Task 15): what is not applied is the widget's
 * formula draft, which the Studio holds (`formulaDraftKey`), and which
 * the field shows again when it mounts anew.
 */

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

const fields: DataField[] = [
  { id: "country", name: "Country", type: "string", nullable: true },
];

const applied: (DataExpression | undefined)[] = [];
let held: string | undefined;

function Field({
  initialHeld,
  published,
}: {
  initialHeld?: string;
  published?: DataExpression;
}) {
  const [draft, setDraft] = useState(initialHeld);
  held = draft;
  return (
    <WidgetFilterField
      widgetId="w"
      fields={fields}
      published={published}
      held={draft}
      onHeld={(text) => {
        held = text;
        setDraft(text);
      }}
      onApply={(filter) => applied.push(filter)}
    />
  );
}

describe("a measure widget's filter", () => {
  it("shows a held draft again, and applies it", async () => {
    applied.length = 0;
    mounted = await mountI18n(<Field initialHeld={'[Country] = "DE"'} />);
    // The Studio's banner and Save name it; here it says so itself.
    expect(document.body.textContent).toContain(
      "Apply or discard the pending widget filter before saving the dashboard.",
    );
    await click(byRole("button", "Apply filter"));
    expect(applied).toEqual([parseDataFormula('[Country] = "DE"', fields)]);
    expect(held).toBeUndefined();
    expect(queryByRole("button", "Apply filter")).toBeNull();
  });

  it("holds formula text as it is typed, and Discard drops it", async () => {
    applied.length = 0;
    mounted = await mountI18n(
      <Field published={parseDataFormula('[Country] = "DE"', fields)} />,
    );
    expect(queryByRole("button", "Apply filter")).toBeNull();
    await click(byRole("radio", "Formula"));
    const formula = document.querySelector("textarea")!;
    await typeInto(formula, '[Country] = "FR"');
    expect(held).toBe('[Country] = "FR"');
    await click(byRole("button", "Discard filter changes"));
    expect(held).toBeUndefined();
    expect(applied).toEqual([]);
  });

  it("an empty formula applies as no filter; a broken one says why", async () => {
    applied.length = 0;
    mounted = await mountI18n(
      <Field
        initialHeld="[Nowhere] = 1"
        published={parseDataFormula('[Country] = "DE"', fields)}
      />,
    );
    await click(byRole("button", "Apply filter"));
    expect(applied).toEqual([]);
    expect(queryByRole("alert")).not.toBeNull();
    const formula = document.querySelector("textarea")!;
    await typeInto(formula, "");
    await click(byRole("button", "Apply filter"));
    expect(applied).toEqual([undefined]);
  });
});
