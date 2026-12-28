// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { workspaceDe } from "@/messages/workspace/de";
import { workspaceEn } from "@/messages/workspace/en";

import { PairingForm } from "./pairing-form";
import { usePairing } from "./use-pairing";

/*
 * The pairing form (spec "Pair a screen"), shared by the Screens flyout
 * and /devices/approve: Code, Workspace (only when the person can pair in
 * more than one), Show and Name, each found by its label; a wrong code
 * after Pair screen is the Code field's error with the focus on it.
 */

const lookupPairing = vi.fn();
const approveDevice = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  lookupPairing: (...args: unknown[]) => lookupPairing(...args) as unknown,
  approveDevice: (...args: unknown[]) => approveDevice(...args) as unknown,
}));

const LOBBY = "00000000-0000-4000-8000-0000000000d1";
const SALES = "00000000-0000-4000-8000-0000000000d2";
const DASHBOARDS = [
  { id: LOBBY, name: "Lobby" },
  { id: SALES, name: "Sales" },
];
const WORKSPACES = [
  { id: "w1", name: "Acme" },
  { id: "w2", name: "Beta" },
];

function Form({
  workspaces,
  initialCode,
  chosen = "w1",
}: {
  workspaces?: { id: string; name: string }[];
  initialCode?: string;
  chosen?: string;
}) {
  const pairing = usePairing({
    workspaceId: "w1",
    initialDashboardId: LOBBY,
    ...(initialCode ? { initialCode } : {}),
  });
  return (
    <>
      <PairingForm
        id="pairing"
        pairing={pairing}
        dashboards={DASHBOARDS}
        workspaceId="w1"
        workspaceName={
          workspaces?.find((workspace) => workspace.id === chosen)?.name ??
          "Acme"
        }
        {...(workspaces
          ? { workspaces, onWorkspaceChange: () => undefined }
          : {})}
        onSubmit={() => void pairing.submit()}
      />
      <button type="submit" form="pairing">
        Pair
      </button>
    </>
  );
}

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  lookupPairing.mockReset();
  approveDevice.mockReset();
  lookupPairing.mockResolvedValue({ pairing: { platform: "tvos" } });
});
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
/** The control a visible label names (its `for`). */
const field = (label: string) => {
  const element = [...document.querySelectorAll("label")].find(
    (candidate) => candidate.textContent?.trim() === label,
  );
  const id = element?.getAttribute("for");
  return id ? document.getElementById(id) : null;
};
const describedBy = (element: Element) =>
  (element.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");

describe("PairingForm", () => {
  it('"No code yet?" is closed at first, opens, and names the host\'s /kiosk address', async () => {
    for (const [locale, catalog] of [
      ["en", workspaceEn],
      ["de", workspaceDe],
    ] as const) {
      const t = catalog.devices.pairing;
      ({ unmount } = await mountI18n(<Form />, locale));
      await settle();
      const details = document.querySelector("details")!;
      const summary = details.querySelector("summary")!;
      expect(summary.textContent).toBe(t.noCode);
      expect(details.open).toBe(false);
      // Under the Code field, before Show.
      const code = field(t.code)!;
      const show = field(t.show)!;
      expect(
        code.compareDocumentPosition(details) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(
        details.compareDocumentPosition(show) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      await act(async () => summary.click());
      expect(details.open).toBe(true);
      const host = window.location.host;
      expect(host).not.toBe("");
      expect(details.textContent).toContain(`${host}/kiosk`);
      expect(details.textContent).toContain(
        t.noCodeText.replace("{host}", host),
      );
      await unmount!();
      unmount = null;
    }
  });

  it("has Code, Show and Name by their labels, in both languages; no Workspace with one workspace", async () => {
    for (const [locale, catalog] of [
      ["en", workspaceEn],
      ["de", workspaceDe],
    ] as const) {
      const t = catalog.devices.pairing;
      ({ unmount } = await mountI18n(<Form initialCode="acde fghj" />, locale));
      await settle();
      const code = field(t.code) as HTMLInputElement;
      expect(code.value).toBe("ACDE-FGHJ");
      expect(code.getAttribute("data-variant")).toBe("code");
      expect(code.placeholder).toBe("XXXX-XXXX");
      expect(code.getAttribute("autocapitalize")).toBe("characters");
      expect(code.getAttribute("spellcheck")).toBe("false");
      expect(field(t.show)?.textContent).toContain("Lobby");
      const name = field(t.name) as HTMLInputElement;
      // Suggested from the platform the code's device reported.
      expect(name.value).toBe("Apple TV");
      expect(describedBy(name)).toContain(t.nameDescription);
      expect(field(t.workspace)).toBeNull();
      await unmount();
      unmount = null;
    }
  });

  it("offers the Workspace select only with more than one workspace", async () => {
    const t = workspaceEn.devices.pairing;
    ({ unmount } = await mountI18n(<Form workspaces={[WORKSPACES[0]!]} />));
    expect(field(t.workspace)).toBeNull();
    await unmount();

    ({ unmount } = await mountI18n(
      <Form workspaces={WORKSPACES} chosen="w2" />,
    ));
    // The chosen one is also said in words next to the button.
    expect(document.body.textContent).toContain(
      t.target.replace("{workspace}", "Beta"),
    );
    const workspace = field(t.workspace)!;
    expect(workspace.textContent).toContain("Acme");
    // Before Show: the dashboards are the chosen workspace's.
    expect(
      workspace.compareDocumentPosition(field(t.show)!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("always says which workspace gets the screen and to pair only a screen in sight (I1)", async () => {
    for (const [locale, catalog] of [
      ["en", workspaceEn],
      ["de", workspaceDe],
    ] as const) {
      const t = catalog.devices.pairing;
      ({ unmount } = await mountI18n(<Form />, locale));
      const text = document.querySelector("form")!.textContent!;
      expect(text).toContain(t.target.replace("{workspace}", "Acme"));
      expect(text).toContain(t.caution);
      // After the fields: next to the button.
      const name = field(t.name)!;
      const caution = [...document.querySelectorAll("p")].find(
        (p) => p.textContent === t.caution,
      )!;
      expect(
        name.compareDocumentPosition(caution) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      await unmount();
      unmount = null;
    }
  });

  it("a code from the link that the lookup rejects takes the focus while nothing else has it (M3)", async () => {
    const t = workspaceEn.devices.pairing;
    lookupPairing.mockRejectedValue(new ApiError(404, "pairing_not_found"));
    ({ unmount } = await mountI18n(<Form initialCode="ACDE-FGHJ" />));
    await settle();
    const code = field(t.code) as HTMLInputElement;
    expect(describedBy(code)).toContain(t.codeInvalid);
    expect(document.activeElement).toBe(code);
  });

  it("after a dashboard failure the focus is on Show; another failure is told at the top and takes the focus", async () => {
    const t = workspaceEn.devices.pairing;
    ({ unmount } = await mountI18n(<Form initialCode="ACDE-FGHJ" />));
    await settle();
    const name = field(t.name) as HTMLInputElement;
    name.focus();
    approveDevice.mockRejectedValueOnce(
      new ApiError(404, "dashboard_not_found"),
    );
    await act(async () =>
      document.querySelector<HTMLFormElement>("form")!.requestSubmit(),
    );
    await settle();
    // The Show field is the one that has the problem.
    expect(document.activeElement).toBe(field(t.show));
    name.focus();
    approveDevice.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await act(async () =>
      document.querySelector<HTMLFormElement>("form")!.requestSubmit(),
    );
    await settle();
    // One place for a failure no field owns: the alert at the top of the
    // form (components/form-flyout, FormFailure), with the focus on it.
    const alert = document.querySelector<HTMLElement>('[role="alert"]')!;
    expect(alert.textContent).toContain("Failed to fetch");
    expect(document.activeElement).toBe(alert);
    expect(alert.compareDocumentPosition(field(t.code)!)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it("a wrong code after Pair screen is the Code field's error, with the focus on it", async () => {
    const t = workspaceEn.devices.pairing;
    ({ unmount } = await mountI18n(<Form initialCode="ACDE-FGHJ" />));
    await settle();
    const name = field(t.name) as HTMLInputElement;
    name.focus();
    approveDevice.mockRejectedValue(new ApiError(404, "pairing_not_found"));
    await act(async () =>
      document.querySelector<HTMLFormElement>("form")!.requestSubmit(),
    );
    await settle();
    const code = field(t.code) as HTMLInputElement;
    expect(code.getAttribute("aria-invalid")).toBe("true");
    expect(describedBy(code)).toContain(t.codeInvalid);
    expect(document.activeElement).toBe(code);
    // The other fields keep what was there.
    expect(name.value).toBe("Apple TV");
    expect(code.value).toBe("ACDE-FGHJ");
  });

  it("another failure shows as the form's alert and keeps the input", async () => {
    ({ unmount } = await mountI18n(<Form initialCode="ACDE-FGHJ" />));
    await settle();
    approveDevice.mockRejectedValue(new TypeError("Failed to fetch"));
    await act(async () =>
      document.querySelector<HTMLFormElement>("form")!.requestSubmit(),
    );
    await settle();
    expect(document.querySelector('[role="alert"]')).not.toBeNull();
    expect(
      (field(workspaceEn.devices.pairing.code) as HTMLInputElement).value,
    ).toBe("ACDE-FGHJ");
  });
});

/*
 * The name suggestion never lands under the person's typing: the lookup
 * that suggests "Apple TV" may answer late, while the Name field has the
 * focus or after it was edited. Seen as a row named "Apple TVLobby TV"
 * (#1392): the suggestion filled the focused, empty field and the typed
 * name went after it.
 */
describe("PairingForm: the name suggestion and the person's typing", () => {
  /** A promise with its resolve in reach. */
  function held<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((yes) => {
      resolve = yes;
    });
    return { promise, resolve };
  }
  const setValue = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )!.set!;
  /** Types `text` at the end of the field, one key at a time, as a keyboard does. */
  async function typeInto(input: HTMLInputElement, text: string) {
    for (const key of text)
      await act(async () => {
        setValue.call(input, input.value + key);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
  }
  async function clear(input: HTMLInputElement) {
    await act(async () => {
      setValue.call(input, "");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }
  const answer = { pairing: { platform: "tvos" } };

  for (const [locale, catalog] of [
    ["en", workspaceEn],
    ["de", workspaceDe],
  ] as const) {
    const t = catalog.devices.pairing;
    const suggestion = catalog.devices.platforms.tvos;

    it(`${locale}: the lookup answers while the Name has the focus; the typed name is exactly what was typed`, async () => {
      const lookup = held<unknown>();
      lookupPairing.mockReturnValueOnce(lookup.promise);
      ({ unmount } = await mountI18n(<Form initialCode="ACDE-FGHJ" />, locale));
      await settle();
      const name = field(t.name) as HTMLInputElement;
      await act(async () => name.focus());
      await act(async () => lookup.resolve(answer));
      await settle();
      // Shown as the placeholder only, not put under the caret.
      expect.soft(name.value).toBe("");
      expect.soft(name.placeholder).toBe(suggestion);
      await typeInto(name, "Lobby TV");
      expect(name.value).toBe("Lobby TV");
      approveDevice.mockResolvedValue({
        device: { id: "s1", name: "Lobby TV" },
      });
      await act(async () =>
        document.querySelector<HTMLFormElement>("form")!.requestSubmit(),
      );
      expect(approveDevice.mock.calls[0]![1]).toMatchObject({
        name: "Lobby TV",
      });
    });

    it(`${locale}: typing begun before the lookup answers stays exactly as typed`, async () => {
      const lookup = held<unknown>();
      lookupPairing.mockReturnValueOnce(lookup.promise);
      ({ unmount } = await mountI18n(<Form initialCode="ACDE-FGHJ" />, locale));
      await settle();
      const name = field(t.name) as HTMLInputElement;
      await act(async () => name.focus());
      await typeInto(name, "Lob");
      await act(async () => lookup.resolve(answer));
      await settle();
      await typeInto(name, "by TV");
      expect(name.value).toBe("Lobby TV");
    });

    // The answer is handled before the field takes the focus, but React
    // renders it only after: the decision must hold at that render, not
    // only when the answer came (a click into the field, or a fill that
    // focuses and selects, between the two).
    it(`${locale}: an answer handled just before the Name takes the focus, rendered after it, stays out of the field`, async () => {
      const lookup = held<unknown>();
      lookupPairing.mockReturnValueOnce(lookup.promise);
      ({ unmount } = await mountI18n(<Form initialCode="ACDE-FGHJ" />, locale));
      await settle();
      const name = field(t.name) as HTMLInputElement;
      // Outside act: the answer's handler runs, its render waits.
      lookup.resolve(answer);
      for (let turn = 0; turn < 5; turn++) await Promise.resolve();
      expect(name.value).toBe("");
      name.focus();
      // Now the render.
      await act(async () => {});
      await settle();
      expect.soft(name.value).toBe("");
      expect.soft(name.placeholder).toBe(suggestion);
      await typeInto(name, "Lobby TV");
      expect(name.value).toBe("Lobby TV");
    });

    it(`${locale}: an untouched, empty Name without the focus gets the suggestion`, async () => {
      ({ unmount } = await mountI18n(<Form initialCode="ACDE-FGHJ" />, locale));
      await settle();
      expect((field(t.name) as HTMLInputElement).value).toBe(suggestion);
    });

    it(`${locale}: an untouched Name that had the focus when the answer came gets it once it loses the focus`, async () => {
      const lookup = held<unknown>();
      lookupPairing.mockReturnValueOnce(lookup.promise);
      ({ unmount } = await mountI18n(<Form initialCode="ACDE-FGHJ" />, locale));
      await settle();
      const name = field(t.name) as HTMLInputElement;
      await act(async () => name.focus());
      await act(async () => lookup.resolve(answer));
      await settle();
      expect(name.value).toBe("");
      await act(async () => name.blur());
      expect(name.value).toBe(suggestion);
    });

    it(`${locale}: a Name cleared while it has the focus stays empty, also after it loses the focus; Pair screen sends the suggestion`, async () => {
      ({ unmount } = await mountI18n(<Form initialCode="ACDE-FGHJ" />, locale));
      await settle();
      const name = field(t.name) as HTMLInputElement;
      expect(name.value).toBe(suggestion);
      await act(async () => name.focus());
      await clear(name);
      await settle();
      expect(name.value).toBe("");
      await act(async () => name.blur());
      expect(name.value).toBe("");
      expect(name.placeholder).toBe(suggestion);
      approveDevice.mockResolvedValue({
        device: { id: "s1", name: suggestion },
      });
      await act(async () =>
        document.querySelector<HTMLFormElement>("form")!.requestSubmit(),
      );
      expect(approveDevice.mock.calls[0]![1]).toMatchObject({
        name: suggestion,
      });
    });

    it(`${locale}: a second lookup's answer does not overwrite an edited name`, async () => {
      ({ unmount } = await mountI18n(<Form />, locale));
      await settle();
      const code = field(t.code) as HTMLInputElement;
      const name = field(t.name) as HTMLInputElement;
      await typeInto(code, "ACDEFGHJ");
      await settle();
      expect(name.value).toBe(suggestion);
      await act(async () => name.focus());
      await clear(name);
      await typeInto(name, "Lobby TV");
      await act(async () => name.blur());
      lookupPairing.mockResolvedValue({ pairing: { platform: "ipados" } });
      await act(async () => code.focus());
      await clear(code);
      await typeInto(code, "ACDEFGHK");
      await settle();
      expect(lookupPairing).toHaveBeenCalledTimes(2);
      expect(name.placeholder).toBe(catalog.devices.platforms.ipados);
      expect(name.value).toBe("Lobby TV");
    });
  }
});
