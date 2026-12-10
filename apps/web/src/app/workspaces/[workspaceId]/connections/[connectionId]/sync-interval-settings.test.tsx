// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ConnectionSyncInterval } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import {
  resolveSyncInterval,
  syncIntervalChoiceOf,
  syncIntervalPresets,
} from "@/components/sync-interval-select";
import { connectIntervalLimits } from "@/components/custom-api/connect-definition";
import { mountI18n } from "@/lib/i18n/test-render";
import { confirmLeave } from "@/lib/leave-check";
import { NotifyProvider, useNoticeView } from "@/lib/notify/notify-provider";
import { choose, click, optionsOf, settle, typeInto } from "@/test/interact";
import { accessibleDescription, byLabel, byRole, hasText } from "@/test/roles";

import { SyncIntervalSettings } from "./sync-interval-settings";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));
const update = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  updateConnection: (...args: unknown[]) => update(...args),
}));

// A connection's sync interval (#962): presets within the bounds, custom
// minutes, and the default, in English and German.

const HOUR = 3600;
const WEEK = 7 * 24 * HOUR;

function interval(
  overrides: Partial<ConnectionSyncInterval> = {},
): ConnectionSyncInterval {
  return {
    chosenSeconds: null,
    defaultSeconds: 300,
    minSeconds: 300,
    maxSeconds: WEEK,
    belowMinimum: false,
    ...overrides,
  };
}

let notice: { kind: string; title: string } | null = null;
function Probe() {
  const current = useNoticeView().current?.notice ?? null;
  notice = current ? { kind: current.kind, title: current.title } : null;
  return null;
}

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  update.mockReset();
  notice = null;
  document.body.innerHTML = "";
});

async function mount(
  value: ConnectionSyncInterval,
  locale: Locale = "en",
  disabledReason: string | null = null,
) {
  ({ unmount } = await mountI18n(
    <NotifyProvider>
      <SyncIntervalSettings
        workspaceId="w"
        connectionId="c"
        syncInterval={value}
        disabledReason={disabledReason}
      />
      <Probe />
    </NotifyProvider>,
    locale,
  ));
}

const select = (label = "Sync every") => byRole("combobox", label);

describe("sync interval settings (#962)", () => {
  it("offers the default and the presets at or above the minimum", async () => {
    expect(syncIntervalPresets(interval())).toEqual([
      15 * 60,
      30 * 60,
      HOUR,
      6 * HOUR,
      12 * HOUR,
      24 * HOUR,
    ]);
    // A connector syncing every 6 hours at the most.
    expect(
      syncIntervalPresets(
        interval({ minSeconds: 6 * HOUR, defaultSeconds: 6 * HOUR }),
      ),
    ).toEqual([12 * HOUR, 24 * HOUR]);
    await mount(interval());
    expect(select().textContent).toContain("Default (5 minutes)");
    expect(accessibleDescription(select())).toBe(
      "Between 5 minutes and 7 days.",
    );
    const options = await optionsOf(select());
    expect(options).toContain("1 hour");
    expect(options).toContain("Custom");
    expect(options).not.toContain("5 minutes");
    expect(byRole("button", "Save sync interval")).toBeTruthy();
  });

  it("shows a chosen interval as its preset or as custom minutes", async () => {
    expect(syncIntervalChoiceOf(HOUR, interval())).toEqual({
      kind: "preset",
      seconds: HOUR,
    });
    expect(syncIntervalChoiceOf(45 * 60, interval())).toEqual({
      kind: "custom",
      minutes: "45",
    });
    expect(syncIntervalChoiceOf(null, interval())).toEqual({
      kind: "default",
    });
    await mount(interval({ chosenSeconds: 45 * 60 }));
    expect(select().textContent).toContain("Custom");
    expect((byLabel("Minutes") as HTMLInputElement).value).toBe("45");
  });

  it("refuses custom minutes outside the bounds before saving", async () => {
    const limits = interval({ minSeconds: 15 * 60 });
    expect(resolveSyncInterval({ kind: "default" }, limits)).toEqual({
      ok: true,
      seconds: null,
    });
    expect(
      resolveSyncInterval({ kind: "custom", minutes: "20" }, limits),
    ).toEqual({ ok: true, seconds: 1200 });
    expect(
      resolveSyncInterval({ kind: "custom", minutes: "10" }, limits),
    ).toEqual({ ok: false, problem: "tooShort" });
    expect(
      resolveSyncInterval({ kind: "custom", minutes: "10081" }, limits),
    ).toEqual({ ok: false, problem: "tooLong" });
    expect(
      resolveSyncInterval({ kind: "custom", minutes: "1.5" }, limits),
    ).toEqual({ ok: false, problem: "wholeMinutes" });
    expect(
      resolveSyncInterval({ kind: "custom", minutes: "" }, limits),
    ).toEqual({ ok: false, problem: "wholeMinutes" });
    await mount(limits);
    await choose(select(), "Custom");
    await typeInto(byLabel("Minutes"), "10");
    await click(byRole("button", "Save sync interval"));
    expect(update).not.toHaveBeenCalled();
    expect(hasText("This connection syncs every 15 minutes at the most.")).toBe(
      true,
    );
  });

  it("saves once on a double click, says when the next sync is through notify, and keeps the choice when the save fails", async () => {
    let fail: (error: Error) => void = () => {};
    update.mockReturnValue(new Promise((_, reject) => (fail = reject)));
    await mount(interval());
    await choose(select(), "1 hour");
    const save = byRole("button", "Save sync interval");
    await act(async () => {
      save.click();
      save.click();
    });
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0]![2]).toEqual({ syncIntervalSeconds: HOUR });
    await act(async () => fail(new Error("refused")));
    await settle();
    expect(notice?.kind).toBe("error");
    expect(select().textContent).toContain("1 hour");
  });

  it("asks before leaving with a choice not saved (the leave guard), and not when clean", async () => {
    await mount(interval());
    let leaving!: Promise<boolean>;
    act(() => {
      leaving = confirmLeave();
    });
    expect(await leaving).toBe(true);
    await choose(select(), "Custom");
    await typeInto(byLabel("Minutes"), "45");
    act(() => {
      leaving = confirmLeave();
    });
    await settle();
    const question = [...document.querySelectorAll('[data-slot="modal"]')].find(
      (modal) => modal.textContent?.includes("You have unsaved changes"),
    );
    expect(question).toBeTruthy();
    await click(
      [...question!.querySelectorAll("button")].find(
        (button) => button.textContent === "Stay",
      )!,
    );
    expect(await leaving).toBe(false);
    expect((byLabel("Minutes") as HTMLInputElement).value).toBe("45");
  });

  it("is read-only with the reason for who may not change it", async () => {
    const reason =
      "Your role cannot change sources. Ask a workspace owner, admin or editor.";
    await mount(interval(), "en", reason);
    expect(select().getAttribute("aria-readonly")).toBe("true");
    expect(accessibleDescription(select())).toContain(reason);
    const save = byRole("button", "Save sync interval");
    expect(save.getAttribute("aria-disabled")).toBe("true");
    await click(save);
    expect(update).not.toHaveBeenCalled();
  });

  it("keeps an interval of whole seconds, so saving it unchanged works (#962 review)", async () => {
    const limits = interval({ minSeconds: 60, defaultSeconds: 60 });
    const choice = syncIntervalChoiceOf(90, limits);
    expect(choice).toEqual({ kind: "preset", seconds: 90 });
    expect(resolveSyncInterval(choice, limits)).toEqual({
      ok: true,
      seconds: 90,
    });
    await mount({ ...limits, chosenSeconds: 90 });
    expect(select().textContent).toContain("90 seconds");
  });

  it("says when a newer connector minimum overrides the chosen interval (#962 review)", async () => {
    await mount(
      interval({
        chosenSeconds: 300,
        minSeconds: 900,
        defaultSeconds: 900,
        belowMinimum: true,
      }),
    );
    expect(
      hasText(
        "The interval chosen for this connection (5 minutes) is shorter than its connector now allows. It syncs every 15 minutes instead.",
      ),
    ).toBe(true);
    // The form starts at the minimum, which saves.
    expect(select().textContent).toContain("Custom");
    expect((byLabel("Minutes") as HTMLInputElement).value).toBe("15");
    await unmount!();
    unmount = null;
    await mount(
      interval({ chosenSeconds: 300, minSeconds: 900, belowMinimum: true }),
      "de",
    );
    expect(
      hasText(
        "Das für diese Verbindung gewählte Intervall (5 Minuten) ist kürzer, als ihr Connector jetzt erlaubt.",
      ),
    ).toBe(true);
  });

  it("speaks German", async () => {
    await mount(interval({ defaultSeconds: HOUR }), "de");
    expect(select("Synchronisieren alle").textContent).toContain(
      "Standard (1 Stunde)",
    );
    expect(
      byRole("button", "Synchronisationsintervall speichern"),
    ).toBeTruthy();
  });

  it("bounds a custom API connection by the instance minimum, the definition being the default", () => {
    const definition = {
      document: { defaults: { refreshMinutes: 5, timeZone: "UTC" } },
    } as unknown as Parameters<typeof connectIntervalLimits>[0];
    expect(connectIntervalLimits(definition, 15)).toEqual({
      minSeconds: 900,
      maxSeconds: WEEK,
      defaultSeconds: 900,
    });
    expect(connectIntervalLimits(definition)).toMatchObject({
      minSeconds: 900,
    });
  });
});
