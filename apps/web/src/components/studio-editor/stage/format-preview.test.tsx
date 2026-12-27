// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DashboardWidget } from "@netrics/contracts";
import { BUILTIN_THEMES, type FormatWarningItem } from "@netrics/domain";
import {
  DEVICE_BEZELS,
  DEVICE_LABEL_HEIGHT,
  DEVICE_STAND_HEIGHT,
} from "@netrics/ui/components/device-frame";

import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import type { StudioDocument } from "@/lib/studio-document";
import {
  PREVIEW_DEVICES,
  frameLayout,
  initialFormatView,
  targetStatuses,
  type FormatViewState,
} from "@/lib/studio-formats";
import type { StudioEnv } from "@/lib/studio-widgets";

import { click, settle, stubLayout } from "../rail/test-dom";
import { widgetTargetId } from "../shared/studio-targets";
import { orientationOf, type PreviewContext } from "@/lib/studio-preview";

import { DeviceScreen } from "../shared/device-screen";
import {
  FormatPreview,
  FormatWarnings,
  availableFor,
  frameRoom,
} from "./format-preview";

// A format's device preview (ADR 0017 section 10, #283; web UI redesign,
// stage 5, Task 12): the dashboard surface inside (`.device-screen` >
// `.device-viewport`, call 28) byte for byte, the package's frame around
// it fitted to the stage with its stand and label, the note and the
// readability warnings as an IssueList, in English and German.

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function text(id: number, x: number, y: number, body: string): DashboardWidget {
  return {
    type: "text",
    id: ID(id),
    x,
    y,
    w: 3,
    h: 2,
    title: null,
    text: body,
    options: { size: "body", align: "start" },
  };
}

/** Sixteen 3 × 2 text cards: the 16:9 grid is full, portrait needs pages. */
const FULL = Array.from({ length: 16 }, (_, index) =>
  text(
    100 + index,
    (index % 4) * 3,
    Math.floor(index / 4) * 2,
    `Card ${index}`,
  ),
);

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
  slides: [
    {
      id: ID(1),
      name: "Sales",
      durationSeconds: null,
      enabled: true,
      background: null,
      logoImageId: null,
      scope: {},
      widgets: FULL,
    },
  ],
};

const env: StudioEnv = {
  workspaceId: ID(3),
  timeZone: "Europe/Berlin",
  fontScale: 1,
  showHeader: true,
  metrics: new Map(),
  connections: {},
  images: new Map(),
};

const context: PreviewContext = {
  document: document_,
  primaryFormat: "16x9",
  layouts: new Map(),
  tokens: BUILTIN_THEMES.netrics_dark.tokens,
  env,
};

const warnings: FormatWarningItem[] = [
  {
    format: "9x16",
    code: "text_cut",
    severity: "attention",
    widgetId: ID(100),
    pages: null,
    rows: null,
  },
  {
    format: "9x16",
    code: "continues",
    severity: "info",
    widgetId: null,
    pages: 2,
    rows: null,
  },
  {
    format: "9x16",
    code: "header_name_cut",
    severity: "attention",
    widgetId: null,
    pages: null,
    rows: null,
  },
];

const statuses = targetStatuses({
  primaryFormat: "16x9",
  slides: [{ layouts: [] }],
  warnings,
  screens: new Map([["9x16", 2]]),
});

const noop = () => undefined;

function view(patch: Partial<FormatViewState> = {}): FormatViewState {
  return { ...initialFormatView("16x9"), ...patch };
}

function preview(
  patch: Partial<FormatViewState>,
  onShowWarning: (slideId: string, widgetId: string | null) => void = noop,
) {
  const shown = view(patch);
  return (
    <FormatPreview
      context={context}
      view={shown}
      status={statuses.find((status) => status.target === shown.target)!}
      slideId={ID(1)}
      warnings={new Map([[ID(1), warnings]])}
      panelId="stage"
      onShowWarning={onShowWarning}
    />
  );
}

describe("the device screen (call 28)", () => {
  // The window the harness's device boxes were measured in, as the
  // harness gives it (boxes.ts): the same screen, the same strings.
  const wall = availableFor(
    { width: 1920, height: 1080 },
    { width: 1920, height: 1080 },
  );

  it("the .device-screen and .device-viewport keep their classes and inline style", () => {
    const portrait = renderI18n(
      <DeviceScreen device={PREVIEW_DEVICES["tv-portrait"]} available={wall}>
        <span>content</span>
      </DeviceScreen>,
    );
    expect(portrait).toBe(
      '<div class="device-screen" style="width:401.36px;height:713.53px;border-radius:0"><div class="device-viewport" style="width:1080px;height:1920px;transform:scale(0.37162982754432844)"><span>content</span></div></div>',
    );
    const scroll = renderI18n(
      <DeviceScreen device={PREVIEW_DEVICES.phone} available={wall} scroll>
        <span>content</span>
      </DeviceScreen>,
    );
    expect(scroll).toBe(
      '<div class="device-screen" style="width:324.37px;height:701.96px;border-radius:27.246px"><div class="device-viewport device-viewport--scroll" style="width:390px;height:844px;transform:scale(0.8317100792751982)"><span>content</span></div></div>',
    );
  });

  it("the preview puts that screen inside the package's bezel, unchanged", () => {
    const html = renderI18n(preview({ target: "9x16" }));
    const device = PREVIEW_DEVICES["tv-portrait"];
    const screen = renderI18n(
      <DeviceScreen
        device={device}
        available={frameRoom(device, availableFor(null, null), true)}
      >
        <i />
      </DeviceScreen>,
    ).split("<i>")[0]!;
    // The figure, its bezel, then the screen as it is.
    expect(html).toMatch(
      new RegExp(
        `<figure[^>]*><div[^>]*>${screen.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`,
      ),
    );
  });
});

describe("the frame around the screen", () => {
  it("the package's bezel shares are the app's, for every device", () => {
    for (const device of Object.values(PREVIEW_DEVICES)) {
      const layout = frameLayout(device, {
        width: Number.POSITIVE_INFINITY,
        height: Number.POSITIVE_INFINITY,
      });
      const short = Math.min(device.screen.width, device.screen.height);
      const shares = DEVICE_BEZELS[device.kind][orientationOf(device)];
      const { top, right, bottom, left } = layout.bezel;
      expect(
        [top, right, bottom, left].map((side) => side / short),
        device.id,
      ).toEqual(shares.map((share) => expect.closeTo(share, 4)));
    }
  });

  it("the frame's stand and label fit the stage", () => {
    for (const room of [
      { width: 900, height: 600 },
      { width: 400, height: 900 },
      { width: 256, height: 200 },
    ]) {
      for (const device of Object.values(PREVIEW_DEVICES)) {
        const layout = frameLayout(device, frameRoom(device, room, true));
        const short = Math.min(layout.screen.width, layout.screen.height);
        const stand = DEVICE_STAND_HEIGHT[device.kind] * short;
        const where = `${device.id} in ${room.width} × ${room.height}`;
        expect(layout.width, where).toBeLessThanOrEqual(room.width);
        expect(
          layout.height +
            Math.max(stand, stand > 0 ? 2 : 0) +
            DEVICE_LABEL_HEIGHT,
          where,
        ).toBeLessThanOrEqual(room.height + 0.01);
      }
    }
    // Without a stand or a label the bezel takes the room, as before.
    const phone = PREVIEW_DEVICES.phone;
    const room = { width: 900, height: 600 };
    expect(frameRoom(phone, room, false)).toEqual(room);
  });
});

describe("FormatPreview", () => {
  beforeEach(() => stubLayout());
  let unmount: (() => Promise<void>) | null = null;
  afterEach(async () => {
    await unmount?.();
    unmount = null;
    document.body.innerHTML = "";
  });

  it("renders the draft slide on the target's device, named by its label", () => {
    const html = renderI18n(preview({ target: "9x16" }));
    expect(html).toContain('role="tabpanel"');
    expect(html).toContain('aria-labelledby="stage-tab-9x16"');
    expect(html).toContain('data-device="tv-portrait"');
    expect(html).toContain('data-kind="tv"');
    expect(html).toContain('data-orientation="portrait"');
    expect(html).toContain("Portrait TV · 1,080 × 1,920");
    expect(html).toContain("Card 0");
    expect(html).toContain("Laid out automatically from the 16:9 layout:");
    // The pages are the stage head's: no page tabs of its own.
    expect(html).not.toContain('role="tab"');
  });

  it("shows the second page on the phone", () => {
    const html = renderI18n(
      preview({ target: "9x16", page: 1, devices: { "9x16": "phone" } }),
    );
    expect(html).toContain('data-device="phone"');
    expect(html).toContain("Phone · 390 × 844");
    expect(html).toContain("Card 15<");
    expect(html).toContain("2/2<");
    expect(html).not.toContain("Card 0<");
  });

  it("lists the format's warnings, attention first, the widgets as links", () => {
    const html = renderI18n(preview({ target: "9x16" }));
    expect(html).toContain("Readability in 9:16");
    const cut = html.indexOf("Sales: Text: the text is cut off.");
    const header = html.indexOf(
      "Sales: The dashboard name does not fit the header.",
    );
    const pages = html.indexOf("Sales: Continues on 2 pages.");
    expect(cut).toBeGreaterThan(0);
    expect(header).toBeGreaterThan(cut);
    expect(pages).toBeGreaterThan(header);
    expect(html).toContain(`href="#${widgetTargetId(ID(100))}"`);
  });

  it("a warning's item selects the widget in the primary format", async () => {
    const shown = vi.fn();
    ({ unmount } = await mountI18n(preview({ target: "9x16" }, shown)));
    const list = [
      ...document.querySelectorAll<HTMLElement>('[role="group"]'),
    ].find(
      (group) =>
        document.getElementById(group.getAttribute("aria-labelledby") ?? "")
          ?.textContent === "Readability in 9:16",
    )!;
    const item = [...list.querySelectorAll("a")].find(
      (link) => link.textContent === "Sales: Text: the text is cut off.",
    )!;
    await click(item);
    await settle(20);
    expect(shown).toHaveBeenCalledWith(ID(1), ID(100));
    // "Continues on 2 pages" leads nowhere.
    expect(
      [...list.querySelectorAll("li")]
        .find((entry) => entry.textContent?.includes("Continues"))!
        .querySelector("a"),
    ).toBeNull();
  });

  it("speaks German", () => {
    const html = renderI18n(preview({ target: "9x16" }), "de");
    expect(html).toContain("Lesbarkeit in 9:16");
    expect(html).toContain("Sales: Geht auf 2 Seiten weiter.");
    expect(html).toContain(
      "Sales: Der Name des Dashboards passt nicht in die Kopfzeile.",
    );
    expect(html).toContain("Automatisch aus dem Layout in 16:9 angeordnet:");
    expect(html).toContain("TV hochkant · 1.080 × 1.920");
  });

  it("shows the whole dashboard in scroll view on a phone", () => {
    const html = renderI18n(preview({ target: "scroll" }));
    expect(html).toContain('data-device="phone"');
    expect(html).toContain("device-viewport--scroll");
    expect(html).toContain('class="scroll-view"');
    expect(html).toContain("Sales");
    expect(html).not.toContain("Readability in");
    expect(html).toContain("every slide as a section");
  });

  it("says when a format reads well", () => {
    const html = renderI18n(preview({ target: "21x9" }));
    expect(html).toContain("Everything reads well in this format.");
    expect(html).not.toContain("Readability in");
  });
});

describe("FormatWarnings", () => {
  it("skips slides without warnings in the format", () => {
    const html = renderI18n(
      <FormatWarnings
        document={document_}
        format="3x4"
        warnings={new Map([[ID(1), warnings]])}
        onShow={noop}
      />,
    );
    expect(html).toContain("Everything reads well in this format.");
  });
});
