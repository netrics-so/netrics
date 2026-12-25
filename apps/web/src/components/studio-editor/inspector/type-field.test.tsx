// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { WIDGET_TYPES } from "@netrics/domain";

import { mountI18n } from "@/lib/i18n/test-render";
import { convertWidget } from "@/lib/studio-inspector";
import { widgetTypeName } from "@/lib/studio-document";
import { studioEn } from "@/messages/studio/en";

import { allByRole, byRole, click, textWidget } from "./test-studio";
import { TypeField } from "./type-field";

/*
 * The widget's type (spec "Type"; web UI redesign, stage 5, Task 13): a
 * Combobox of the 16 types, a blocked one a disabled option whose
 * description is its own reason.
 */

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

describe("the Type field", () => {
  it("each blocked type is a disabled option with its own reason", async () => {
    const widget = textWidget(11);
    ({ unmount } = await mountI18n(
      <TypeField
        widget={widget}
        workspaceId="w"
        metrics={[]}
        images={[]}
        dispatch={() => undefined}
      />,
    ));
    const trigger = byRole("combobox", studioEn.studio.widgetPanel.type);
    await click(trigger);
    const options = allByRole("option");
    expect(options).toHaveLength(WIDGET_TYPES.length);
    const context = {
      models: undefined,
      metrics: [],
      imageIds: [],
      locale: "en" as const,
      goals: [],
      reviewConnectionIds: [],
      filters: [],
      tables: [],
    };
    let blocked = 0;
    for (const type of WIDGET_TYPES) {
      const option = options.find((entry) =>
        entry.textContent?.startsWith(widgetTypeName(type, "en")),
      )!;
      const made = convertWidget(widget, type, context);
      if (type !== widget.type && "reason" in made) {
        blocked += 1;
        expect(option.getAttribute("aria-disabled"), type).toBe("true");
        // Its own reason, under its own name.
        expect(option.textContent, type).toBe(
          `${widgetTypeName(type, "en")} ${made.reason}`,
        );
      } else {
        expect(option.getAttribute("aria-disabled"), type).not.toBe("true");
      }
    }
    // Without metrics, models or images several types are blocked.
    expect(blocked).toBeGreaterThan(3);
  });
});
