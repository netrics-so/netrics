// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import type { ColumnInference } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";

import { InferenceHint } from "./inference-hint";

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

const certain: ColumnInference = {
  type: "decimal",
  reading: { decimalSeparator: "," },
  written: { decimalSeparator: "," },
  confidence: "certain",
  assumptions: [],
  values: 12,
};
const hint = () =>
  document.querySelector<HTMLElement>('[data-slot="inference-hint"]');

describe("InferenceHint (#958)", () => {
  it("says what was detected and how values were read, under its id", async () => {
    mounted = await mountI18n(
      <InferenceHint id="amount-hint" inference={certain} type="decimal" />,
    );
    expect(hint()?.id).toBe("amount-hint");
    expect(hint()?.getAttribute("data-confidence")).toBe("certain");
    expect(hint()?.textContent).toBe(
      "Detected from 12 values. Read with a decimal comma: 1.234,5 is 1234.5.",
    );
  });

  it("marks a value that does not read as the chosen type as an error", async () => {
    mounted = await mountI18n(
      <InferenceHint
        inference={certain}
        type="integer"
        failure={{ index: 2, value: "1,5" }}
      />,
      "de",
    );
    expect(hint()?.getAttribute("data-confidence")).toBe("failed");
    expect(hint()?.getAttribute("data-invalid")).toBe("true");
    expect(hint()?.textContent).toContain("1,5");
  });

  it("says nothing when there is nothing to say", async () => {
    mounted = await mountI18n(
      <InferenceHint
        inference={{ ...certain, type: "string", written: {} }}
        type="decimal"
        reading={{}}
        assumed={false}
      />,
    );
    // Only the detected type differs: one line.
    expect(hint()?.textContent).toBe("Detected type: Text.");
  });
});
