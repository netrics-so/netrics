// @vitest-environment jsdom
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardTemplateOptionsResponse } from "@netrics/contracts";

import { ApiError } from "@/lib/api";
import type { NewDashboardChoice } from "@/lib/build-links";
import { mountI18n } from "@/lib/i18n/test-render";
import { apiErrorsEn } from "@/messages/api-errors/en";
import { commonEn } from "@/messages/common/en";
import { dashboardsEn } from "@/messages/dashboards/en";

import { CreateDashboardFlyout } from "./create-dashboard-flyout";

/*
 * The "New dashboard" flyout (spec "Create dashboard"): Start with, the
 * format of a blank one, the sources of an Overview, the app and accent
 * of a Brand, the name; where each error lands; the discard question;
 * and a new form at each opening.
 */

const push = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
}));

const createDashboard = vi.fn();
const createDashboardFromTemplate = vi.fn();
const getDashboardTemplates = vi.fn();
const fetchResourceIcon = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  createDashboard: (...args: unknown[]) => createDashboard(...args) as unknown,
  createDashboardFromTemplate: (...args: unknown[]) =>
    createDashboardFromTemplate(...args) as unknown,
  getDashboardTemplates: (...args: unknown[]) =>
    getDashboardTemplates(...args) as unknown,
  fetchResourceIcon: (...args: unknown[]) =>
    fetchResourceIcon(...args) as unknown,
}));

const readIconPixels = vi.fn();
vi.mock("@/lib/icon-pixels", async (original) => ({
  ...(await original<typeof import("@/lib/icon-pixels")>()),
  readIconPixels: (...args: unknown[]) => readIconPixels(...args) as unknown,
}));

const t = dashboardsEn.createDashboard;
const page = dashboardsEn.dashboardsPage;
const common = commonEn.common;
const W = "00000000-0000-4000-8000-000000000001";
const CONNECTION = "00000000-0000-4000-8000-0000000000c1";
const APP = {
  connectionId: CONNECTION,
  connectionName: "Apple team",
  connectorId: "app-store-connect",
  resourceId: "1001",
  name: "Puzzle Quest",
  kind: "app",
  iconSupported: true,
};
const OPTIONS: DashboardTemplateOptionsResponse = {
  overview: {
    sources: [
      {
        connectionId: CONNECTION,
        connectionName: "Apple team",
        connectorId: "app-store-connect",
      },
    ],
  },
  brand: { resources: [APP] },
};

/** The page's part: which choice the URL opens, null when closed. */
let setChoice: (choice: NewDashboardChoice | null) => void = () => {};
const changes: boolean[] = [];
function Page({ initial }: { initial: NewDashboardChoice | null }) {
  const [choice, setShown] = useState(initial);
  setChoice = setShown;
  return (
    <CreateDashboardFlyout
      workspaceId={W}
      projectId={null}
      projectName="Mobile apps"
      choice={choice}
      onOpenChange={(open) => {
        changes.push(open);
        if (!open) setShown(null);
      }}
    />
  );
}

let unmount: (() => Promise<void>) | null = null;
async function mount(initial: NewDashboardChoice | null = "blank") {
  ({ unmount } = await mountI18n(<Page initial={initial} />));
  await settle();
}

beforeEach(() => {
  push.mockClear();
  changes.length = 0;
  for (const mock of [
    createDashboard,
    createDashboardFromTemplate,
    getDashboardTemplates,
    fetchResourceIcon,
    readIconPixels,
  ])
    mock.mockReset();
  getDashboardTemplates.mockResolvedValue(OPTIONS);
  fetchResourceIcon.mockResolvedValue({
    image: { id: "00000000-0000-4000-8000-0000000000e1", url: "/i.png" },
  });
  readIconPixels.mockResolvedValue(null);
  createDashboard.mockResolvedValue({
    dashboard: { id: "d1", name: "Lobby wall" },
  });
  createDashboardFromTemplate.mockResolvedValue({ dashboard: { id: "d2" } });
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
const flyout = () =>
  document.querySelector<HTMLElement>('[role="dialog"]') ?? null;
const radio = (name: string) =>
  [...flyout()!.querySelectorAll<HTMLElement>('[role="radio"]')].find(
    (element) => labelOf(element).startsWith(name),
  )!;
/** An element's accessible name, as its labelledby elements say it. */
function labelOf(element: Element): string {
  const ids = element.getAttribute("aria-labelledby");
  if (ids)
    return ids
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");
  return element.getAttribute("aria-label") ?? element.textContent ?? "";
}
const described = (element: Element) =>
  (element.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");
const nameInput = () =>
  flyout()!.querySelector<HTMLInputElement>('input[name="name"]')!;
const form = () => flyout()!.querySelector<HTMLFormElement>("form")!;
const button = (root: ParentNode, text: string) =>
  [...root.querySelectorAll<HTMLButtonElement>("button")].find(
    (element) => element.textContent === text,
  )!;
const createButton = () => button(document.body, t.create);
const question = () =>
  [...document.querySelectorAll('[role="alertdialog"]')].find((dialog) =>
    dialog.textContent?.includes(t.discardTitle),
  ) ?? null;

async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!;
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function click(element: Element) {
  await act(async () => {
    (element as HTMLElement).click();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}
/** Opens "App or site" and takes Puzzle Quest. */
async function chooseApp() {
  await click(flyout()!.querySelector('[role="combobox"]')!);
  const option = [
    ...document.querySelectorAll<HTMLElement>('[role="option"]'),
  ].find((element) => element.textContent?.includes("Puzzle Quest"));
  // Named with its connection, which tells equal names apart.
  expect(option?.textContent).toContain("Apple team");
  await click(option!);
  await settle();
}
/** The accent's hex text field, by its label. */
const accentInput = () => {
  const label = [...flyout()!.querySelectorAll("label")].find(
    (element) => element.textContent === t.accent,
  )!;
  return document.getElementById(label.htmlFor) as HTMLInputElement;
};
async function submit(times = 1) {
  await act(async () => {
    for (let n = 0; n < times; n += 1) form().requestSubmit();
  });
  await settle();
}

describe("CreateDashboardFlyout", () => {
  it("starts with the opening choice, in the active project; the format only for Blank", async () => {
    await mount("overview");
    expect(flyout()).not.toBeNull();
    expect(labelOf(flyout()!)).toContain(page.newDashboard);
    expect(flyout()!.textContent).toContain(
      t.inProject.replace("{project}", "Mobile apps"),
    );
    expect(radio(t.choices.overview.title).getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(flyout()!.textContent).not.toContain(t.format);
    expect(flyout()!.textContent).toContain(t.templateFormat);
    // The Overview's sources.
    expect(flyout()!.textContent).toContain("Apple team");
  });

  it("puts Name first, with the focus, and a placeholder that reads as an example", async () => {
    await mount("blank");
    const fields = [
      ...flyout()!.querySelectorAll<HTMLElement>(
        'input[name="name"], [role="radiogroup"]',
      ),
    ];
    expect(fields[0]).toBe(nameInput());
    expect(document.activeElement).toBe(nameInput());
    expect(nameInput().placeholder).toBe(t.placeholders.blank);
    expect(t.placeholders.blank).toMatch(/^e\.g\. /);
    // A format leads with its device; its name says the ratio too.
    expect(labelOf(radio("TV"))).toBe("TV, 16:9");
    expect(described(radio("TV"))).toBe("16:9");
  });

  it("lets a blank dashboard start in any format", async () => {
    await mount("blank");
    expect(flyout()!.textContent).toContain(t.format);
    for (const ratio of ["16:9", "9:16", "21:9", "4:3", "3:4"])
      expect(flyout()!.textContent).toContain(ratio);
    expect(radio("TV").getAttribute("aria-checked")).toBe("true");
    expect(flyout()!.textContent).toContain("Portrait");
    await act(async () => radio("Portrait").click());
    await type(nameInput(), "Lobby wall");
    await submit();
    expect(createDashboard).toHaveBeenCalledWith(W, {
      name: "Lobby wall",
      primaryFormat: "9x16",
    });
    expect(push).toHaveBeenCalledWith(`/workspaces/${W}/dashboards/d1/studio`);
  });

  it('3:4 card still reads "Tablet"', async () => {
    // One source for format names with the Studio's tabs (#1220).
    await mount("blank");
    expect(labelOf(radio("Tablet"))).toBe("Tablet, 3:4");
    expect(radio("Tablet").textContent).not.toContain("portrait");
  });

  it("in German too", async () => {
    ({ unmount } = await mountI18n(<Page initial="blank" />, "de"));
    await settle();
    expect(flyout()!.textContent).toContain("Bildschirmformat");
    expect(flyout()!.textContent).toContain("Hochformat");
  });

  it("Overview without sources disables Create with the reason and shows Add source", async () => {
    getDashboardTemplates.mockResolvedValue({
      overview: { sources: [] },
      brand: { resources: [] },
    });
    await mount("overview");
    const add = [...flyout()!.querySelectorAll("a")].find(
      (link) => link.textContent === t.addSource,
    );
    expect(add?.getAttribute("href")).toBe(`/workspaces/${W}/connections/new`);
    expect(createButton().getAttribute("aria-disabled")).toBe("true");
    expect(described(createButton())).toContain(t.reasons.noSource);
  });

  it("Brand: Create is disabled with its reason while the icon is read", async () => {
    let colourArrives: (value: unknown) => void = () => {};
    readIconPixels.mockReturnValue(
      new Promise((resolve) => {
        colourArrives = resolve;
      }),
    );
    await mount("brand");
    expect(described(createButton())).toContain(t.reasons.chooseApp);
    await chooseApp();
    expect(nameInput().value).toBe("Puzzle Quest");
    expect(createButton().getAttribute("aria-disabled")).toBe("true");
    expect(described(createButton())).toContain(t.reasons.readingColour);
    // The icon beside the fields.
    expect(flyout()!.querySelector('img[src="/i.png"]')).not.toBeNull();
    await act(async () => colourArrives(null));
    await settle();
    expect(createButton().getAttribute("aria-disabled")).toBeNull();
    expect(described(accentInput())).toContain(t.themeAccent);
  });

  it("an accent below the contrast limit is the ColorField's error", async () => {
    await mount("brand");
    await chooseApp();
    await type(accentInput(), "#262626");
    await settle();
    expect(accentInput().getAttribute("aria-invalid")).toBe("true");
    expect(described(accentInput())).toMatch(/too hard to read/i);
    expect(described(createButton())).toContain(t.reasons.tooLow);
  });

  it("a chosen accent below AA says so and blocks nothing", async () => {
    await mount("brand");
    await chooseApp();
    await type(accentInput(), "#6b6b6b");
    await settle();
    expect(described(accentInput())).toMatch(/below AA/);
    expect(accentInput().getAttribute("aria-invalid")).not.toBe("true");
    expect(createButton().getAttribute("aria-disabled")).toBeNull();
  });

  it("a blank name lands at the Name field and takes the focus; nothing is sent", async () => {
    await mount("blank");
    await type(nameInput(), "   ");
    await submit();
    expect(createDashboard).not.toHaveBeenCalled();
    expect(nameInput().getAttribute("aria-invalid")).toBe("true");
    expect(described(nameInput())).toContain(t.nameRequired);
    expect(document.activeElement).toBe(nameInput());
  });

  it("a template that no longer exists lands at the template choice", async () => {
    createDashboardFromTemplate.mockRejectedValueOnce(
      new ApiError(409, "none_connected"),
    );
    await mount("overview");
    await submit();
    const group = flyout()!.querySelector('[role="radiogroup"]')!;
    expect(described(group)).toContain(apiErrorsEn.apiErrors.none_connected);
    expect(flyout()!.querySelector('[role="alert"]')).toBeNull();
  });

  it("any other failure shows the banner, takes the focus and keeps the input", async () => {
    createDashboard.mockRejectedValueOnce(new ApiError(500, "internal_error"));
    await mount("blank");
    await act(async () => radio("Classic").click());
    await type(nameInput(), "Lobby wall");
    await submit();
    const banner = flyout()!.querySelector<HTMLElement>('[role="alert"]')!;
    expect(banner.textContent).toContain(t.failed);
    expect(document.activeElement).toBe(banner);
    expect(nameInput().value).toBe("Lobby wall");
    expect(radio("Classic").getAttribute("aria-checked")).toBe("true");
    expect(push).not.toHaveBeenCalled();
  });

  it("a double click sends once and opens the Studio once", async () => {
    let answer: (value: unknown) => void = () => {};
    createDashboard.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    await mount("blank");
    await type(nameInput(), "Lobby wall");
    await submit(2);
    expect(createDashboard).toHaveBeenCalledTimes(1);
    expect(createButton().getAttribute("aria-busy")).toBe("true");
    await act(async () => answer({ dashboard: { id: "d1" } }));
    await settle();
    expect(push).toHaveBeenCalledTimes(1);
    // Busy until the route changes.
    expect(createButton().getAttribute("aria-busy")).toBe("true");
  });

  it("when the way to the Studio gives up, it offers the dashboard made and Close, never a second Create", async () => {
    await mount("blank");
    await type(nameInput(), "Lobby wall");
    await submit();
    expect(push).toHaveBeenCalledTimes(1);
    // Back from the Studio into the kept page (or the navigation gave up).
    await act(async () => {
      window.dispatchEvent(
        new PageTransitionEvent("pageshow", { persisted: true }),
      );
    });
    await settle();
    expect(flyout()!.querySelector("form")).toBeNull();
    expect(flyout()!.textContent).toContain(
      t.created.title.replace("{name}", "Lobby wall"),
    );
    const open = [...document.querySelectorAll("a")].find(
      (link) =>
        link.textContent === t.created.open.replace("{name}", "Lobby wall"),
    );
    expect(open?.getAttribute("href")).toBe(
      `/workspaces/${W}/dashboards/d1/studio`,
    );
    expect(button(document.body, t.create)).toBeUndefined();
    // Clean: Close closes without a question, and nothing more is sent.
    await act(async () => button(document.body, common.close).click());
    await settle();
    expect(question()).toBeNull();
    expect(changes).toEqual([false]);
    expect(createDashboard).toHaveBeenCalledTimes(1);
  });

  it("asks before Cancel or Escape drop what was typed, and closes at once when clean", async () => {
    await mount("blank");
    // Only Start with changed: clean, Cancel closes without a question.
    await act(async () => radio(t.choices.brand.title).click());
    await act(async () => button(flyout()!, common.cancel).click());
    await settle();
    expect(question()).toBeNull();
    expect(changes).toEqual([false]);

    await act(async () => setChoice("blank"));
    await settle();
    await type(nameInput(), "Half done");
    await act(async () => button(flyout()!, common.cancel).click());
    await settle();
    expect(question()).not.toBeNull();
    expect(changes).toEqual([false]);
    await act(async () =>
      button(question()!, commonEn.common.keepEditing).click(),
    );
    await settle();
    expect(nameInput().value).toBe("Half done");

    await act(async () => {
      nameInput().dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    await settle();
    expect(question()).not.toBeNull();
    await act(async () => button(question()!, commonEn.common.discard).click());
    await settle();
    expect(changes).toEqual([false, false]);
  });

  it("reads nothing before it first opens", async () => {
    await mount(null);
    expect(flyout()).toBeNull();
    expect(getDashboardTemplates).not.toHaveBeenCalled();
    await act(async () => setChoice("overview"));
    await settle();
    expect(getDashboardTemplates).toHaveBeenCalledTimes(1);
  });

  it("starts empty when it opens again", async () => {
    await mount("blank");
    await act(async () => radio("Classic").click());
    await type(nameInput(), "   ");
    await submit();
    expect(nameInput().getAttribute("aria-invalid")).toBe("true");

    await act(async () => setChoice(null));
    await settle();
    await act(async () => setChoice("blank"));
    await settle();
    expect(nameInput().value).toBe("");
    expect(nameInput().getAttribute("aria-invalid")).not.toBe("true");
    expect(radio("TV").getAttribute("aria-checked")).toBe("true");
  });
});
