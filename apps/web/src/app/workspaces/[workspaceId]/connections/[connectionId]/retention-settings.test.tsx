// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ConnectionRetention } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import {
  presetRetentionValues,
  RetentionFields,
  shortensRetention,
} from "../retention-fields";
import { RetentionFlyout, RetentionNote } from "./retention-settings";
import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import { NotifyProvider, useNoticeView } from "@/lib/notify/notify-provider";
import { byLabel, byRole, hasText } from "@/test/roles";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));
const update = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  updateConnectionRetention: (...args: unknown[]) => update(...args),
}));

// Per-connection dataset retention (#492): the setup step's fields, and
// on the Datasets tab (plan Task 14) the flyout of one dataset's
// retention and the note under the table, in English and German.

const earnings = {
  key: "earning_rows",
  name: "Google Play earnings report rows",
  personal: true,
  connectorDefaultDays: null,
  presetDays: 90,
};
const installs = {
  key: "install_rows",
  name: "Google Play install report rows",
  personal: false,
  connectorDefaultDays: null,
  presetDays: null,
};

function retention(
  overrides: Partial<ConnectionRetention> = {},
): ConnectionRetention {
  return {
    datasets: [
      {
        ...earnings,
        days: 90,
        source: "preset",
        effectiveDays: 90,
        cappedByWorkspace: false,
      },
      {
        ...installs,
        days: null,
        source: "preset",
        effectiveDays: null,
        cappedByWorkspace: false,
      },
    ],
    workspaceMaxDays: null,
    basis: "preset",
    chosenAt: null,
    chosenBy: null,
    ...overrides,
  };
}

const note = (locale: Locale, value: ConnectionRetention) =>
  renderI18n(<RetentionNote retention={value} />, locale);

let notice: string | null = null;
function Probe() {
  notice = useNoticeView().current?.notice.title ?? null;
  return null;
}

let unmount: (() => Promise<void>) | null = null;
const closed = vi.fn();
afterEach(async () => {
  await unmount?.();
  unmount = null;
  update.mockReset();
  closed.mockReset();
  notice = null;
  document.body.innerHTML = "";
});

async function settle(ms = 20) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

/** The flyout of the earnings rows' retention. */
async function flyout(value = retention(), locale: Locale = "en") {
  ({ unmount } = await mountI18n(
    <NotifyProvider>
      <RetentionFlyout
        workspaceId="w"
        connectionId="c"
        retention={value}
        dataset={value.datasets[0]!}
        open
        onOpenChange={closed}
      />
      <Probe />
    </NotifyProvider>,
    locale,
  ));
}

function setDays(days: string) {
  const input = byLabel("Days") as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )!.set!;
  setter.call(input, days);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("connection retention (#492, plan Task 14)", () => {
  it("presets personal data to 90 days and keeps other data per connector", async () => {
    expect(presetRetentionValues([earnings, installs])).toEqual({
      earning_rows: 90,
      install_rows: null,
    });
    await flyout();
    const dialog = byRole(
      "dialog",
      "Retention of Google Play earnings report rows",
    );
    expect(hasText("Contains personal data", dialog)).toBe(true);
    expect(
      hasText("Preset to 90 days because it contains personal data", dialog),
    ).toBe(true);
    expect((byLabel("Days") as HTMLInputElement).value).toBe("90");
    expect(byLabel("Keep data")).toBeTruthy();
    expect(byRole("button", "Save retention", dialog)).toBeTruthy();
    expect(note("en", retention())).toContain("Not reviewed yet.");
  });

  it("shows who chose the retention and when", () => {
    expect(
      note(
        "en",
        retention({
          basis: "chosen",
          chosenAt: "2026-11-06T10:00:00.000Z",
          chosenBy: { id: "u", name: "Ada" },
        }),
      ),
    ).toContain("Chosen by Ada on Nov 6, 2026.");
    expect(
      note(
        "en",
        retention({ basis: "migrated", chosenAt: "2026-11-06T10:00:00.000Z" }),
      ),
    ).toContain(
      "Recorded on Nov 6, 2026 from the retention this connection already had. Nothing was shortened.",
    );
  });

  it("says when the workspace maximum caps a choice", async () => {
    expect(note("en", retention({ workspaceMaxDays: 30 }))).toContain(
      "Your workspace’s retention policy also applies: at most 30 days.",
    );
    await flyout(retention({ workspaceMaxDays: 30 }));
    const capped =
      "Your workspace keeps data for at most 30 days, so that limit applies.";
    expect(hasText(capped)).toBe(true);
    await act(async () => setDays("20"));
    expect(hasText(capped)).toBe(false);
  });

  it("saves the whole choice with this dataset changed, warns first when it shortens, and says it through notify", async () => {
    update.mockResolvedValue({ retention: retention() });
    await flyout();
    await act(async () => setDays("30"));
    expect(
      hasText(
        "Shorter periods apply right away: data older than the new period",
      ),
    ).toBe(true);
    await act(async () => byRole("button", "Save retention").click());
    await settle();
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0]![2]).toEqual({
      datasets: { earning_rows: 30, install_rows: null },
    });
    expect(notice).toBe("Retention saved.");
    expect(closed).toHaveBeenCalledWith(false);
  });

  it("keeps the input after a failed save and says why; a double click saves once", async () => {
    let fail: (error: Error) => void = () => {};
    update.mockReturnValue(new Promise((_, reject) => (fail = reject)));
    await flyout();
    await act(async () => setDays("45"));
    const save = byRole("button", "Save retention");
    await act(async () => {
      save.click();
      save.click();
    });
    expect(update).toHaveBeenCalledTimes(1);
    await act(async () => fail(new Error("The server refused it.")));
    await settle();
    expect(hasText("Retention not saved")).toBe(true);
    expect((byLabel("Days") as HTMLInputElement).value).toBe("45");
    expect(closed).not.toHaveBeenCalled();
  });

  it("is German throughout", async () => {
    expect(
      note(
        "de",
        retention({
          basis: "chosen",
          chosenAt: "2026-11-06T10:00:00.000Z",
          chosenBy: { id: "u", name: "Ada" },
          workspaceMaxDays: 30,
        }),
      ),
    ).toContain("Gewählt von Ada am 06.11.2026.");
    await flyout(retention(), "de");
    const dialog = byRole(
      "dialog",
      "Aufbewahrung von Google Play earnings report rows",
    );
    expect(hasText("Enthält personenbezogene Daten", dialog)).toBe(true);
    expect(hasText("Voreingestellt auf 90 Tage", dialog)).toBe(true);
    expect(byRole("button", "Aufbewahrung speichern", dialog)).toBeTruthy();
    expect(byLabel("Daten behalten")).toBeTruthy();
    expect(hasText("Keep data")).toBe(false);
  });
  it("warns only when a period becomes shorter", () => {
    const before = { earning_rows: 90, install_rows: null };
    expect(shortensRetention(before, { ...before, earning_rows: 30 })).toBe(
      true,
    );
    expect(shortensRetention(before, { ...before, install_rows: 365 })).toBe(
      true,
    );
    expect(shortensRetention(before, { ...before, earning_rows: 365 })).toBe(
      false,
    );
    expect(shortensRetention(before, { ...before, earning_rows: null })).toBe(
      false,
    );
  });

  it("renders the setup step's fields from the connector catalogue", () => {
    const html = renderI18n(
      <RetentionFields
        idPrefix="setup"
        datasets={[earnings, installs]}
        values={{ earning_rows: 400, install_rows: null }}
        onChange={() => {}}
      />,
      "en",
    );
    expect(html).toContain('id="setup-earning_rows-days"');
    expect(html).toContain('value="400"');
    // Until deleted hides the days input.
    expect(html).not.toContain('id="setup-install_rows-days"');
  });
});
