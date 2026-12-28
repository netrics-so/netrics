// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget } from "@netrics/contracts";

import { mountI18n } from "@/lib/i18n/test-render";
import type { StudioDocument } from "@/lib/studio-document";
import type { RebaseBlocker } from "@/lib/studio-layouts";

import {
  click,
  descriptions,
  settle,
  stubLayout,
  waitFor,
} from "../rail/test-dom";
import { slideTargetId } from "../shared/studio-targets";
import { MakePrimaryBlockers, MakePrimaryButton } from "./make-primary";

// Make primary in the stage head (ADR 0017 section 4; web UI redesign,
// stage 5; spec "Custom formats"): it asks and saves; blocked,
// it is disabled with the blockers as its reason and the list under the
// head names each slide, with "Move overflow to new slides".

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const card: DashboardWidget = {
  type: "text",
  id: ID(100),
  x: 0,
  y: 0,
  w: 3,
  h: 2,
  title: null,
  text: "Hello",
  options: { size: "body", align: "start" },
};

const slide = (n: number, name: string | null) => ({
  id: ID(n),
  name,
  durationSeconds: null,
  enabled: true,
  background: null,
  logoImageId: null,
  scope: {},
  widgets: [card],
});

const document_: StudioDocument = {
  name: "Overview",
  projectId: null,
  settings: {
    showHeader: true,
    autoAdvance: true,
    defaultSlideSeconds: 20,
    transition: "fade",
    themeBuiltin: "netrics_dark",
    themeId: null,
    accentColor: null,
    logoImageId: null,
  },
  slides: [slide(1, "Sales"), slide(2, null)],
};

type Blockers = Array<{ slideId: string; reason: RebaseBlocker }>;

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => stubLayout());
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

const buttonText = (name: string) =>
  [...document.querySelectorAll<HTMLElement>("button")].find(
    (button) => button.textContent === name,
  ) ?? null;

/** The list of what blocks it: a group named by its title. */
const blockersList = () =>
  [...document.querySelectorAll<HTMLElement>('[role="group"]')].find(
    (group) =>
      document.getElementById(group.getAttribute("aria-labelledby") ?? "")
        ?.textContent ===
      "To make 9:16 the primary format, every slide must fit on one page there with every widget shown.",
  ) ?? null;

async function mount(
  blockers: Blockers,
  locale: "en" | "de" = "en",
  saveReason: string | null = null,
) {
  const make = vi.fn();
  const moveOverflow = vi.fn();
  const showSlide = vi.fn();
  ({ unmount } = await mountI18n(
    <>
      <MakePrimaryButton
        format="9x16"
        primaryFormat="16x9"
        document={document_}
        blockers={blockers}
        saveReason={saveReason}
        onMake={make}
      />
      <MakePrimaryBlockers
        format="9x16"
        document={document_}
        blockers={blockers}
        disabled={false}
        onMoveOverflow={moveOverflow}
        onShowSlide={showSlide}
      />
    </>,
    locale,
  ));
  return { make, moveOverflow, showSlide };
}

describe("MakePrimary", () => {
  it('asks "Make 9:16 the primary format?" and saves', async () => {
    const { make } = await mount([]);
    await click(buttonText("Make primary")!);
    await waitFor(() => document.querySelector('[role="dialog"]') !== null);
    const dialog = document.querySelector('[role="dialog"]')!;
    expect(dialog.textContent).toContain("Make 9:16 the primary format?");
    expect(dialog.textContent).toContain("This saves the dashboard.");
    expect(make).not.toHaveBeenCalled();
    const confirm = [...dialog.querySelectorAll("button")].find(
      (button) => button.textContent === "Make primary",
    )!;
    await click(confirm);
    await settle(20);
    expect(make).toHaveBeenCalledTimes(1);
    // Nothing blocks: no list under the head.
    expect(blockersList()).toBeNull();
  });

  it("blocked: disabled with each blocker as the reason and Move overflow offered", async () => {
    const { make, moveOverflow, showSlide } = await mount([
      { slideId: ID(1), reason: "overflow" },
      { slideId: ID(2), reason: "hidden" },
    ]);
    const button = buttonText("Make primary")!;
    // Disabled with its reason: focusable, the reason its description.
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.hasAttribute("disabled")).toBe(false);
    const reason = descriptions(button).join(" ");
    // The rule and how many slides break it; the list names them.
    expect(reason).toBe(
      "To make 9:16 the primary format, every slide must fit on one page there with every widget shown. 2 slides keep it from that; they are listed under the picture.",
    );
    await click(button);
    await settle(20);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(make).not.toHaveBeenCalled();
    // The list under the head names each slide and leads to its row.
    const list = blockersList()!;
    expect(list.getAttribute("role")).toBe("group");
    expect(list.textContent).toContain(
      "To make 9:16 the primary format, every slide must fit on one page there with every widget shown.",
    );
    const items = [...list.querySelectorAll("li")].map(
      (item) => item.textContent,
    );
    expect(items).toEqual([
      "Sales has widgets that do not fit.",
      "Slide 2 hides widgets.",
    ]);
    const first = list.querySelector("a")!;
    expect(first.getAttribute("href")).toBe(`#${slideTargetId(ID(1))}`);
    await click(first);
    expect(showSlide).toHaveBeenCalledWith(ID(1));
    // Overflow among them: Move overflow is offered, described by what
    // it does.
    const move = buttonText("Move overflow to new slides")!;
    expect(descriptions(move).join(" ")).toContain(
      "Every page after the first becomes a new slide",
    );
    await click(move);
    expect(moveOverflow).toHaveBeenCalledTimes(1);
  });

  it("while a save cannot start (offline, a check running), disabled with Save's reason: it never asks (#1455)", async () => {
    const offline = "You are offline. Your changes stay here until you save.";
    const { make } = await mount([], "en", offline);
    const button = buttonText("Make primary")!;
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(descriptions(button).join(" ")).toBe(offline);
    await click(button);
    await settle(20);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(make).not.toHaveBeenCalled();
  });

  it("hidden widgets only: no Move overflow", async () => {
    await mount([{ slideId: ID(2), reason: "hidden" }]);
    expect(buttonText("Move overflow to new slides")).toBeNull();
    expect(blockersList()).not.toBeNull();
  });

  it("speaks German", async () => {
    await mount([{ slideId: ID(1), reason: "overflow" }], "de");
    const button = buttonText("Zum primären Format machen")!;
    expect(descriptions(button).join(" ")).toContain(
      "1 Folie verhindert das; sie steht unter dem Bild.",
    );
    expect(document.body.textContent).toContain(
      "Sales hat Widgets, die nicht passen.",
    );
    expect(buttonText("Überlauf auf neue Folien verschieben")).not.toBeNull();
  });
});
