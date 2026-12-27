// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import type { FieldFormat } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import { byRole } from "@/test/roles";

import {
  StudioProvider,
  type StudioContextValue,
} from "../../context/studio-context";
import {
  unfinishedTexts,
  type UnfinishedTexts,
} from "../../session/unfinished-texts";
import { click, type } from "../test-studio";
import { HeldFormatField } from "./held-format-field";

/*
 * HeldFormatField, the one adapter of a number format to the Studio's
 * unfinished-text registry: a partial currency code is held under its key
 * and leads to the box; a whole code releases it; another kind drops it;
 * outside the Studio nothing is held and the box keeps its own text.
 */

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
  document.body.innerHTML = "";
});

const taken: (FieldFormat | null)[] = [];

function Format() {
  const [value, setValue] = useState<FieldFormat | null>({
    kind: "currency",
    currency: "USD",
  });
  return (
    <HeldFormatField
      heldKey="field:w:format:revenue"
      at={{
        widgetId: "w",
        slideId: null,
        tab: "style",
        fieldId: "revenue-box",
        label: "Revenue: currency code",
      }}
      value={value}
      onValueChange={(next) => {
        taken.push(next);
        setValue(next);
      }}
      label="Revenue"
      noneLabel="Default"
      groupLabel="Revenue"
    />
  );
}

async function inStudio(): Promise<UnfinishedTexts> {
  const registry = unfinishedTexts();
  mounted = await mountI18n(
    <StudioProvider
      value={{ unfinished: registry } as unknown as StudioContextValue}
    >
      <Format />
    </StudioProvider>,
  );
  return registry;
}

const box = () => byRole("textbox", "Currency") as HTMLInputElement;

describe("HeldFormatField", () => {
  it("holds a partial code under its key, leading to the box, and shows it", async () => {
    taken.length = 0;
    const registry = await inStudio();
    expect(box().value).toBe("USD");
    await type(box(), "EU");
    expect(registry.items).toEqual([
      expect.objectContaining({
        key: "field:w:format:revenue",
        fieldId: "revenue-box",
        text: "EU",
        label: "Revenue: currency code",
      }),
    ]);
    expect(box().id).toBe("revenue-box");
    expect(box().value).toBe("EU");
    expect(taken).toEqual([]);
  });

  it("releases the code once it is whole, and takes the format", async () => {
    taken.length = 0;
    const registry = await inStudio();
    await type(box(), "EU");
    expect(registry.items).toHaveLength(1);
    await type(box(), "EUR");
    expect(registry.items).toEqual([]);
    expect(taken).toEqual([{ kind: "currency", currency: "EUR" }]);
    expect(box().value).toBe("EUR");
  });

  it("drops the held code when another kind is chosen", async () => {
    taken.length = 0;
    const registry = await inStudio();
    await type(box(), "EU");
    expect(registry.items).toHaveLength(1);
    await click(byRole("combobox", "Revenue"));
    await click(byRole("option", "Number"));
    expect(taken.at(-1)?.kind).toBe("number");
    expect(registry.items).toEqual([]);
  });

  it("outside the Studio holds nothing and the box keeps its own text", async () => {
    taken.length = 0;
    mounted = await mountI18n(<Format />);
    await type(box(), "EU");
    expect(box().value).toBe("EU");
    expect(taken).toEqual([]);
  });
});
