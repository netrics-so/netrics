// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DataImpact } from "@netrics/contracts";

import { mountI18n } from "@/lib/i18n/test-render";
import { click, settle } from "@/test/interact";
import { allByRole, byRole, hasText, queryByRole } from "@/test/roles";

import {
  PublishImpactModal,
  publishAfterConfirmation,
  usePublishImpact,
  type ImpactCheck,
} from "./publish-impact";

const P = "00000000-0000-4000-8000-000000000001";
const M = "00000000-0000-4000-8000-000000000011";
const D = "00000000-0000-4000-8000-000000000021";
const W = "00000000-0000-4000-8000-000000000031";
const LOBBY = "00000000-0000-4000-8000-000000000041";
const noop = () => undefined;

const nothingHidden = { preparations: 0, models: 0, dashboards: 0, screens: 0 };
const impactWithHidden: DataImpact = {
  target: { kind: "preparation", id: P },
  preparations: [],
  models: [{ id: M, name: "Revenue", publishedVersion: 4, pinnedVersion: 3 }],
  measures: [],
  dashboards: [
    {
      id: D,
      name: "Sales",
      widgets: [{ id: W, type: "measure", title: "Weekly revenue" }],
      viaFilter: false,
    },
  ],
  screens: [{ id: LOBBY, name: "Lobby", dashboardId: D }],
  hidden: { ...nothingHidden, screens: 2 },
  changedMeasureIds: null,
};

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});
const mount = async (ui: ReactNode, locale: "en" | "de" = "en") => {
  await mounted?.unmount();
  mounted = await mountI18n(ui, locale);
  await settle();
};
/** The open modal's text. */
const shown = () => (byRole("dialog").textContent ?? "").replace(/\s+/g, " ");
const render = async (
  impact: DataImpact | "loading" | "failed",
  locale: "en" | "de" = "en",
  changedWidgetIds?: ReadonlySet<string>,
) => {
  await mount(
    <PublishImpactModal
      name="Clean sales"
      impact={impact}
      {...(changedWidgetIds ? { changedWidgetIds } : {})}
      onConfirm={noop}
      onCancel={noop}
    />,
    locale,
  );
  return shown();
};
const publishButton = (name = "Publish") => byRole("button", name);
const isDisabled = (button: HTMLElement) =>
  (button as HTMLButtonElement).disabled ||
  button.getAttribute("aria-disabled") === "true";

describe("PublishImpactModal", () => {
  it("lists dependents with counts and hidden items", async () => {
    const text = await render(impactWithHidden);
    expect(byRole("dialog").getAttribute("aria-labelledby")).toBeTruthy();
    expect(text).toContain("Publish Clean sales?");
    expect(text).toContain("1 model");
    expect(text).toContain("1 dashboard");
    expect(text).toContain("Weekly revenue");
    expect(text).toContain("3 paired screens");
    expect(text).toContain("Lobby");
    expect(text).toContain("2 more you can't open");
    expect(text).toContain("Includes every project");
    expect(text).not.toContain("preparations");
  });

  it("explains pinned models for a preparation", async () => {
    expect(await render(impactWithHidden)).toContain(
      "Uses version 3 until the model is published again.",
    );
    // A model target pins nothing.
    expect(
      await render({
        ...impactWithHidden,
        target: { kind: "model", id: M },
        models: [],
      }),
    ).not.toContain("Uses version");
  });

  it("says dashboards and screens change only after the model is published again", async () => {
    const note =
      "What reads it through a pinned model changes only after that model is published again, and widgets pinned to a version keep it; only widgets that follow the latest published version change at once.";
    const text = await render(impactWithHidden);
    // Once under dashboards, once under paired screens.
    expect(text.split(note)).toHaveLength(3);
    expect(text.indexOf(note)).toBeGreaterThan(text.indexOf("1 dashboard"));
    expect(text.lastIndexOf(note)).toBeGreaterThan(
      text.indexOf("3 paired screens"),
    );
    // Not for a model target, nor for a preparation no release pins.
    expect(
      await render({ ...impactWithHidden, target: { kind: "model", id: M } }),
    ).not.toContain(note);
    expect(
      await render({
        ...impactWithHidden,
        models: [{ ...impactWithHidden.models[0]!, pinnedVersion: null }],
      }),
    ).not.toContain(note);
    expect(await render(impactWithHidden, "de")).toContain(
      "Was es über ein Modell mit fester Version liest, ändert sich erst, wenn das Modell erneut veröffentlicht wird, und Widgets mit fester Version behalten sie; nur Widgets, die der zuletzt veröffentlichten Version folgen, ändern sich sofort.",
    );
  });

  it("marks widgets reading changed measures and filter-only dashboards", async () => {
    await render(
      {
        ...impactWithHidden,
        target: { kind: "model", id: M },
        models: [],
        dashboards: [
          ...impactWithHidden.dashboards,
          {
            id: "00000000-0000-4000-8000-000000000022",
            name: "Filters",
            widgets: [],
            viaFilter: true,
          },
        ],
      },
      "en",
      new Set([W]),
    );
    const widget = allByRole("listitem").find((item) =>
      item.textContent?.startsWith("Weekly revenue"),
    )!;
    expect(widget.textContent).toContain("Changed");
    expect(shown()).toContain("Through a shared filter");
  });

  it("says when nothing depends on it", async () => {
    expect(
      await render({
        ...impactWithHidden,
        models: [],
        dashboards: [],
        screens: [],
        hidden: nothingHidden,
      }),
    ).toContain("Nothing uses this yet.");
  });

  it("keeps Publish enabled while loading and when the impact read failed", async () => {
    for (const state of ["loading", "failed"] as const) {
      const text = await render(state);
      expect(text).toContain(
        state === "loading"
          ? "Checking what uses this…"
          : "Could not check what uses this. You can still publish.",
      );
      expect(isDisabled(publishButton())).toBe(false);
    }
  });

  it("renders in German", async () => {
    const text = await render(impactWithHidden, "de");
    expect(text).toContain("Clean sales veröffentlichen?");
    expect(text).toContain("1 Modell");
    expect(text).toContain("3 gekoppelte Bildschirme");
    expect(text).toContain("2 weitere, die du nicht öffnen kannst");
    expect(text).toContain(
      "Nutzt Version 3, bis das Modell erneut veröffentlicht wird.",
    );
    expect(text).toContain("Abbrechen");
    expect(
      await render(
        { ...impactWithHidden, screens: [], hidden: nothingHidden },
        "de",
      ),
    ).not.toContain("Bildschirm");
    expect(
      await render(
        {
          ...impactWithHidden,
          screens: [{ id: LOBBY, name: "Lobby", dashboardId: D }],
          hidden: nothingHidden,
        },
        "de",
      ),
    ).toContain("1 gekoppelter Bildschirm");
  });
});

describe("publishAfterConfirmation", () => {
  const steps = (confirmed: boolean) => {
    const order: string[] = [];
    return {
      order,
      save: vi.fn(async () => {
        order.push("save");
        return { id: "saved", version: 2 };
      }),
      confirm: vi.fn(async () => {
        order.push("confirm");
        return confirmed;
      }),
      publish: vi.fn(async () => {
        order.push("publish");
      }),
    };
  };

  it("publishes only after Confirm", async () => {
    const s = steps(true);
    expect(await publishAfterConfirmation(s)).toBe("published");
    expect(s.order).toEqual(["save", "confirm", "publish"]);
    expect(s.confirm).toHaveBeenCalledWith({ id: "saved", version: 2 });
    expect(s.publish).toHaveBeenCalledWith({ id: "saved", version: 2 });
  });

  it("keeps the saved draft and never publishes on Cancel", async () => {
    const s = steps(false);
    expect(await publishAfterConfirmation(s)).toBe("cancelled");
    expect(s.order).toEqual(["save", "confirm"]);
    expect(s.publish).not.toHaveBeenCalled();
  });

  it("asks before a first publish too, as for a saved record (#632)", async () => {
    // A record that was never saved used to publish without asking, so a
    // new preparation skipped the confirmation a saved model showed.
    const s = { ...steps(false), existed: false };
    expect(await publishAfterConfirmation(s)).toBe("cancelled");
    expect(s.order).toEqual(["save", "confirm"]);
    expect(s.publish).not.toHaveBeenCalled();
  });
});

describe("publishing only what was shown (#783)", () => {
  const strict = async (
    impact: DataImpact | "loading" | "failed",
    locale: "en" | "de" = "en",
  ) => {
    await mount(
      <PublishImpactModal
        name="the drafts"
        impact={impact}
        onConfirm={noop}
        onCancel={noop}
        requireImpact
        onRetry={noop}
      />,
      locale,
    );
  };
  it("keeps Publish disabled while the impact loads, and retries a failed load", async () => {
    await strict("loading");
    expect(isDisabled(publishButton())).toBe(true);
    await strict("failed");
    expect(isDisabled(publishButton())).toBe(true);
    expect(queryByRole("button", "Try again")).not.toBeNull();
    expect(hasText("so it can’t be published from here yet")).toBe(true);
    await strict(impactWithHidden);
    expect(isDisabled(publishButton())).toBe(false);
    await strict("failed", "de");
    expect(queryByRole("button", "Erneut versuchen")).not.toBeNull();
  });
});

describe("usePublishImpact", () => {
  let answer: Promise<boolean> | null = null;
  function Harness({
    load,
    requireImpact,
  }: {
    load: () => Promise<ImpactCheck>;
    requireImpact?: boolean;
  }) {
    const { ask, dialog } = usePublishImpact(
      "Clean sales",
      requireImpact ? { requireImpact } : {},
    );
    return (
      <>
        <button type="button" onClick={() => (answer = ask(load))}>
          Publish now
        </button>
        {dialog}
      </>
    );
  }

  it("settles true on Publish and closes", async () => {
    await mount(<Harness load={async () => ({ impact: impactWithHidden })} />);
    await click(byRole("button", "Publish now"));
    expect(shown()).toContain("1 model");
    await click(publishButton());
    expect(await answer).toBe(true);
    await settle(50);
    expect(queryByRole("dialog")).toBeNull();
  });

  it("settles false on Cancel and on Escape", async () => {
    await mount(<Harness load={async () => ({ impact: impactWithHidden })} />);
    await click(byRole("button", "Publish now"));
    await click(byRole("button", "Cancel"));
    expect(await answer).toBe(false);
    await click(byRole("button", "Publish now"));
    await act(async () => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    expect(await answer).toBe(false);
  });

  it("with requireImpact retries a failed load and then lets Publish go", async () => {
    let calls = 0;
    await mount(
      <Harness
        requireImpact
        load={async () => {
          calls += 1;
          if (calls === 1) throw new Error("offline");
          return { impact: impactWithHidden, changedWidgetIds: [W] };
        }}
      />,
    );
    await click(byRole("button", "Publish now"));
    expect(isDisabled(publishButton())).toBe(true);
    await click(byRole("button", "Try again"));
    expect(calls).toBe(2);
    expect(shown()).toContain("Changed");
    expect(isDisabled(publishButton())).toBe(false);
    await click(publishButton());
    expect(await answer).toBe(true);
  });

  describe("focus return (packages/ui README, Focus return)", () => {
    const trigger = () => byRole("button", "Publish now");
    const open = async (how: "keyboard" | "pointer") => {
      await mount(
        <Harness load={async () => ({ impact: impactWithHidden })} />,
      );
      if (how === "keyboard") {
        // Enter on a focused button: the browser focuses it, then clicks.
        trigger().focus();
      } else {
        // Safari and Firefox on macOS: a click does not focus the button.
        (document.activeElement as HTMLElement | null)?.blur();
        await act(async () => {
          trigger().dispatchEvent(
            new PointerEvent("pointerdown", { bubbles: true }),
          );
        });
        expect(document.activeElement).toBe(document.body);
      }
      await click(trigger());
      expect(queryByRole("dialog")).not.toBeNull();
    };

    it("opened by keyboard, Cancel gives the focus back to the trigger", async () => {
      await open("keyboard");
      await click(byRole("button", "Cancel"));
      expect(await answer).toBe(false);
      await settle(50);
      expect(queryByRole("dialog")).toBeNull();
      expect(document.activeElement).toBe(trigger());
    });

    it("opened by keyboard, Escape gives the focus back to the trigger", async () => {
      await open("keyboard");
      await act(async () => {
        document.activeElement?.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
        );
      });
      expect(await answer).toBe(false);
      await settle(50);
      expect(document.activeElement).toBe(trigger());
    });

    it("opened by a click that focused nothing, Cancel still returns to the trigger", async () => {
      await open("pointer");
      await click(byRole("button", "Cancel"));
      await settle(50);
      expect(document.activeElement).toBe(trigger());
    });

    it("after Publish the focus is on the trigger, for the page to move on", async () => {
      await open("keyboard");
      await click(publishButton());
      expect(await answer).toBe(true);
      await settle(50);
      expect(document.activeElement).toBe(trigger());
    });
  });
});
