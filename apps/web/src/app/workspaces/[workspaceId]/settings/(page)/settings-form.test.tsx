// @vitest-environment jsdom
import { act, useState, type ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type {
  CurrencyConversionOptionsResponse,
  Workspace,
} from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { ApiError } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { commonEn } from "@/messages/common/en";
import { settingsDe } from "@/messages/settings/de";
import { settingsEn } from "@/messages/settings/en";
import { choose, click, settle, typeInto } from "@/test/interact";
import {
  accessibleDescription,
  allByRole,
  byLabel,
  byRole,
  hasText,
  queryByRole,
} from "@/test/roles";

import { takeDeletedWorkspace } from "@/lib/deleted-workspace";

import { SettingsForm } from "./settings-form";

const updateWorkspace = vi.fn();
const deleteWorkspace = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  updateWorkspace: (...args: unknown[]) => updateWorkspace(...args) as unknown,
  deleteWorkspace: (...args: unknown[]) => deleteWorkspace(...args) as unknown,
}));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh }),
}));
const notify = vi.fn();
vi.mock("@/lib/notify/notify-provider", async (original) => ({
  ...(await original<typeof import("@/lib/notify/notify-provider")>()),
  useNotify: () => notify,
}));
const openNewWorkspace = vi.fn();
vi.mock("@/components/shell/new-workspace-flyout", () => ({
  useNewWorkspaceFlyout: () => ({ open: openNewWorkspace }),
}));

const t = settingsEn.workspaceSettings;
const ID = "00000000-0000-4000-8000-000000000001";

const workspace: Workspace = {
  id: ID,
  name: "Acme",
  timeZone: "Europe/Berlin",
  displayCurrency: null,
  screenLocale: null,
  createdAt: "2026-12-01T10:00:00.000Z",
};

const RATES: CurrencyConversionOptionsResponse = {
  enabled: true,
  currencies: ["EUR", "USD"],
  latestRateDate: "2026-12-21",
  source: { name: "ECB reference rate", url: "https://ecb.example/" },
};

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

async function mount(
  options: {
    conversion?: CurrencyConversionOptionsResponse;
    deletion?: { onlyWorkspace: boolean; userId: string } | null;
    locale?: Locale;
  } = {},
) {
  window.history.replaceState(null, "", `/workspaces/${ID}/settings`);
  ({ unmount } = await mountI18n(
    <Harness
      workspace={workspace}
      role="owner"
      automaticLanguage="English"
      conversion={options.conversion ?? RATES}
      deletion={
        options.deletion === undefined
          ? { onlyWorkspace: false, userId: "u1" }
          : options.deletion
      }
    />,
    options.locale ?? "en",
  ));
}

/** The form, with the server's workspace to change (a router refresh). */
let serve: (workspace: Workspace) => void = () => {};
function Harness(props: ComponentProps<typeof SettingsForm>) {
  const [served, setServed] = useState(props.workspace);
  serve = setServed;
  return <SettingsForm {...props} workspace={served} />;
}

/** The danger card (a section named by its heading). */
const dangerCard = () => document.getElementById("delete-workspace")!;

/** The header's Save (the pinned bar's copy is inert while unpinned). */
const save = () =>
  allByRole("button", t.save).find((button) => !button.closest("[inert]"))!;

const saved = (patch: Partial<Workspace>) =>
  Promise.resolve({ workspace: { ...workspace, ...patch } });

describe("SettingsForm", () => {
  it("Save is disabled with its reason while clean", async () => {
    await mount();
    const button = save();
    expect(
      button.hasAttribute("disabled") ||
        button.getAttribute("aria-disabled") === "true",
    ).toBe(true);
    expect(accessibleDescription(button)).toContain(
      commonEn.common.nothingToSave,
    );
    await click(button);
    expect(updateWorkspace).not.toHaveBeenCalled();
    // Typing the stored name back is no change either.
    await typeInto(byLabel(t.general.name), "Acme ");
    expect(accessibleDescription(save())).toContain(
      commonEn.common.nothingToSave,
    );
  });

  it("says the workspace and the reader's role in the header", async () => {
    await mount();
    expect(hasText("Acme. Your role: Owner.")).toBe(true);
    expect(byRole("heading", t.title).tagName).toBe("H1");
  });

  it("one request with only the changed fields", async () => {
    updateWorkspace.mockReturnValue(
      saved({ name: "Acme GmbH", timeZone: "America/New_York" }),
    );
    await mount();
    await typeInto(byLabel(t.general.name), "Acme GmbH");
    await choose(byLabel(t.general.timeZone), /^America\/New_York/);
    expect(save().getAttribute("aria-disabled")).not.toBe("true");
    await click(save());
    // A second press while it saves sends nothing more.
    await click(save());
    await settle();
    expect(updateWorkspace).toHaveBeenCalledTimes(1);
    expect(updateWorkspace).toHaveBeenCalledWith(ID, {
      name: "Acme GmbH",
      timeZone: "America/New_York",
    });
    expect(notify).toHaveBeenCalledWith({ kind: "success", title: t.saved });
    expect(refresh).toHaveBeenCalled();
    // Clean again: what was saved is the new baseline.
    expect(accessibleDescription(save())).toContain(
      commonEn.common.nothingToSave,
    );
    expect(hasText("Acme GmbH. Your role: Owner.")).toBe(true);
  });

  it("the Enter that ends an input method's composition does not save; the next Enter does", async () => {
    updateWorkspace.mockReturnValue(saved({ name: "Acme 株式会社" }));
    await mount();
    const name = byLabel(t.general.name) as HTMLInputElement;
    await typeInto(name, "Acme 株式会社");
    const enter = (init: KeyboardEventInit) =>
      act(async () => {
        name.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Enter",
            bubbles: true,
            ...init,
          }),
        );
      });
    await enter({ isComposing: true });
    await enter({ keyCode: 229 });
    await settle();
    expect(updateWorkspace).not.toHaveBeenCalled();
    await enter({});
    await settle();
    expect(updateWorkspace).toHaveBeenCalledTimes(1);
  });

  it("a refused field shows its error, keeps the form dirty and the other typed values", async () => {
    updateWorkspace.mockRejectedValue(
      new ApiError(400, "currency_not_covered"),
    );
    await mount();
    await typeInto(byLabel(t.general.name), "Acme GmbH");
    await choose(
      byLabel(t.currency.label),
      t.currency.convertedTo.replace("{currency}", "USD"),
    );
    await click(save());
    await settle();
    const currency = byLabel(t.currency.label);
    expect(currency.getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(currency)).toMatch(/ECB|currency/i);
    expect(document.activeElement).toBe(currency);
    expect((byLabel(t.general.name) as HTMLInputElement).value).toBe(
      "Acme GmbH",
    );
    expect(save().getAttribute("aria-disabled")).not.toBe("true");
    expect(notify).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    expect(document.querySelector('[data-testid="form-failure"]')).toBeNull();
  });

  it("an empty name is that field's error, and nothing is sent", async () => {
    await mount();
    await typeInto(byLabel(t.general.name), "   ");
    await click(save());
    await settle();
    const name = byLabel(t.general.name);
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(name)).toContain(t.general.nameEmpty);
    expect(updateWorkspace).not.toHaveBeenCalled();
  });

  it.each([
    [new ApiError(403, "forbidden"), commonEn.common.refused.roleChanged],
    [
      new ApiError(404, "workspace_not_found"),
      commonEn.common.refused.workspaceGone,
    ],
  ])(
    "a save refused because the page is older than the server says why at the top; the typed values stay: %s",
    async (cause, message) => {
      updateWorkspace.mockRejectedValue(cause);
      await mount();
      await typeInto(byLabel(t.general.name), "Renamed");
      await click(save());
      await vi.waitFor(() =>
        expect(
          document.querySelector('[data-testid="form-failure"]')?.textContent,
        ).toContain(message),
      );
      const failure = document.querySelector<HTMLElement>(
        '[data-testid="form-failure"]',
      )!;
      expect(failure.getAttribute("role")).toBe("alert");
      expect(document.activeElement).toBe(failure);
      expect((byLabel(t.general.name) as HTMLInputElement).value).toBe(
        "Renamed",
      );
      // Not read again under the person's hands.
      expect(refresh).not.toHaveBeenCalled();
    },
  );

  it.each([
    [new ApiError(429, "too_many_requests"), t.tooMany],
    [new TypeError("Failed to fetch"), t.offline],
  ])(
    "a refusal that belongs to no field is told at the top with the focus: %s",
    async (cause, message) => {
      updateWorkspace.mockRejectedValue(cause);
      await mount();
      await typeInto(byLabel(t.general.name), "Renamed");
      await click(save());
      await settle();
      const failure = document.querySelector<HTMLElement>(
        '[data-testid="form-failure"]',
      )!;
      expect(failure.getAttribute("role")).toBe("alert");
      expect(failure.textContent).toContain(message);
      expect(document.activeElement).toBe(failure);
      // Nothing is lost: the typed name stays, Save stays.
      expect((byLabel(t.general.name) as HTMLInputElement).value).toBe(
        "Renamed",
      );
      expect(save().getAttribute("aria-disabled")).not.toBe("true");
      expect(refresh).not.toHaveBeenCalled();
    },
  );

  it("says in one line that rates are not fetched, with no control", async () => {
    await mount({ conversion: { ...RATES, enabled: false } });
    expect(hasText(t.currency.off)).toBe(true);
    expect(() => byLabel(t.currency.label)).toThrow();
  });

  it("links the rates' source in a new tab without a referrer", async () => {
    await mount();
    const link = byRole("link", "ECB reference rate") as HTMLAnchorElement;
    expect(link.target).toBe("_blank");
    expect(link.rel).toBe("noreferrer");
    expect(accessibleDescription(byLabel(t.currency.label))).toContain(
      "approximate",
    );
  });

  it("offers Automatic with the installation's language first", async () => {
    await mount();
    await choose(byLabel(t.general.screenLanguage), "Deutsch");
    updateWorkspace.mockReturnValue(saved({ screenLocale: "de" }));
    await click(save());
    expect(updateWorkspace).toHaveBeenCalledWith(ID, { screenLocale: "de" });
  });

  it("has no danger card for an admin", async () => {
    await mount({ deletion: null });
    expect(document.getElementById("delete-workspace")).toBeNull();
  });

  it("the delete button is disabled with its reason for the only workspace", async () => {
    await mount({ deletion: { onlyWorkspace: true, userId: "u1" } });
    const card = dangerCard();
    expect(card.id).toBe("delete-workspace");
    const button = byRole("button", t.deletion.button, card);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(accessibleDescription(button)).toBe(t.deletion.onlyWorkspace);
    // And visible at rest, in the card: not only a tooltip.
    expect([...card.querySelectorAll("p")].map((p) => p.textContent)).toContain(
      t.deletion.onlyWorkspace,
    );
    await click(button);
    expect(queryByRole("alertdialog")).toBeNull();
    await click(byRole("button", t.deletion.newWorkspace, card));
    expect(openNewWorkspace).toHaveBeenCalledTimes(1);
  });
});

describe("the delete question", () => {
  const typeName = () =>
    byLabel(
      t.deletion.typeLabel.replace("{workspace}", "Acme"),
      byRole("alertdialog"),
    );
  const confirm = () =>
    byRole("button", t.deletion.confirm, byRole("alertdialog"));

  async function ask() {
    await mount();
    await click(byRole("button", t.deletion.button, dangerCard()));
  }

  it("names the workspace and what goes, and starts in the name field", async () => {
    await ask();
    const dialog = byRole("alertdialog", "Delete Acme?");
    expect(hasText(t.deletion.confirmText, dialog)).toBe(true);
    expect(document.activeElement).toBe(typeName());
    // The name is never hyphenated in the title or the label.
    expect(dialog.querySelectorAll(".hyphens-none")).toHaveLength(2);
  });

  it("keeps Delete disabled until the exact name is typed", async () => {
    await ask();
    expect(confirm().hasAttribute("disabled")).toBe(true);
    for (const wrong of ["", "Acm", "acme", "ACME", "Acme!"]) {
      await typeInto(typeName(), wrong);
      expect(confirm().hasAttribute("disabled")).toBe(true);
    }
    // Spaces around it do not count (the server trims too).
    await typeInto(typeName(), "  Acme ");
    expect(confirm().hasAttribute("disabled")).toBe(false);
  });

  it("deletes with one request however often Delete is pressed, and loads / in full", async () => {
    let answer: () => void = () => {};
    deleteWorkspace.mockReturnValue(
      new Promise<void>((resolve) => (answer = resolve)),
    );
    const assign = vi.fn();
    const location = window.location;
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...location, assign, pathname: location.pathname, search: "" },
    });
    try {
      await ask();
      await typeInto(typeName(), "Acme");
      const button = confirm();
      await act(async () => {
        button.click();
        button.click();
      });
      await settle();
      // The card's button while it deletes: pressed again, nothing more.
      const card = dangerCard();
      await click(byRole("button", t.deletion.deleting, card));
      expect(deleteWorkspace).toHaveBeenCalledTimes(1);
      expect(deleteWorkspace).toHaveBeenCalledWith(ID, "Acme");
      await act(async () => answer());
      await settle();
      expect(assign).toHaveBeenCalledWith("/");
      // The landing page says which workspace went, once.
      expect(takeDeletedWorkspace("u1")).toBe("Acme");
    } finally {
      Object.defineProperty(window, "location", {
        configurable: true,
        value: location,
      });
    }
  });

  it("with unsaved changes in the form, a delete leaves without any question", async () => {
    deleteWorkspace.mockResolvedValue(undefined);
    const assign = vi.fn();
    const location = window.location;
    await mount();
    await typeInto(byLabel(t.general.name), "Unsaved");
    // Dirty: leaving now would ask (the browser's question).
    const before = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(before);
    expect(before.defaultPrevented).toBe(true);
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { ...location, assign, pathname: location.pathname, search: "" },
    });
    try {
      await click(byRole("button", t.deletion.button, dangerCard()));
      await typeInto(typeName(), "Acme");
      await click(confirm());
      await settle(100);
      expect(assign).toHaveBeenCalledWith("/");
      // The guards heard the page is left: the browser asks nothing.
      const after = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(after);
      expect(after.defaultPrevented).toBe(false);
      expect(queryByRole("alertdialog")).toBeNull();
    } finally {
      Object.defineProperty(window, "location", {
        configurable: true,
        value: location,
      });
    }
  });

  it("after a rename elsewhere (400 workspace_name_mismatch) the page read again asks for the server's name, and keeps other unsaved edits", async () => {
    deleteWorkspace.mockRejectedValueOnce(
      new ApiError(400, "workspace_name_mismatch"),
    );
    await mount();
    await choose(byLabel(t.general.timeZone), /^America\/New_York/);
    await click(byRole("button", t.deletion.button, dangerCard()));
    await typeInto(typeName(), "Acme");
    await click(confirm());
    await settle();
    expect(refresh).toHaveBeenCalledTimes(1);
    // The refresh brings the server's workspace, renamed meanwhile.
    await act(async () => serve({ ...workspace, name: "Acme Corp" }));
    await settle();
    expect(hasText("Acme Corp. Your role: Owner.")).toBe(true);
    expect((byLabel(t.general.name) as HTMLInputElement).value).toBe(
      "Acme Corp",
    );
    // The person's other change stays, and is still unsaved.
    expect(byLabel(t.general.timeZone).textContent).toContain(
      "America/New_York",
    );
    expect(save().getAttribute("aria-disabled")).not.toBe("true");
    // The next question asks for the name the server holds.
    await click(byRole("button", t.deletion.button, dangerCard()));
    expect(byRole("alertdialog", "Delete Acme Corp?")).toBeTruthy();
    const field = byLabel(
      t.deletion.typeLabel.replace("{workspace}", "Acme Corp"),
      byRole("alertdialog"),
    );
    await typeInto(field, "Acme");
    expect(confirm().hasAttribute("disabled")).toBe(true);
  });

  it("Cancel deletes nothing", async () => {
    await ask();
    await typeInto(typeName(), "Acme");
    await click(
      byRole("button", commonEn.common.cancel, byRole("alertdialog")),
    );
    await settle(200);
    expect(deleteWorkspace).not.toHaveBeenCalled();
  });

  it.each([
    [new ApiError(403, "forbidden"), commonEn.common.refused.roleChanged],
    [
      new ApiError(404, "workspace_not_found"),
      commonEn.common.refused.workspaceGone,
    ],
  ])(
    "a delete refused because the page is older than the server says why and reads the page again: %s",
    async (cause, message) => {
      deleteWorkspace.mockRejectedValue(cause);
      await ask();
      await typeInto(typeName(), "Acme");
      await click(confirm());
      await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
      const line = dangerCard().querySelector('[role="alert"]')!;
      expect(line.textContent).toBe(message);
      expect(notify).toHaveBeenCalledWith({ kind: "error", title: message });
    },
  );

  it.each([
    [new ApiError(409, "workspace_busy"), false],
    [new ApiError(409, "workspace_last"), true],
    [new ApiError(403, "forbidden"), true],
    [new ApiError(400, "workspace_name_mismatch"), true],
    [new ApiError(404, "workspace_not_found"), true],
    [new ApiError(429, "too_many_requests"), false],
  ])(
    "a refusal is the card's error line and a notice: %s",
    async (cause, reads) => {
      deleteWorkspace.mockRejectedValue(cause);
      await ask();
      await typeInto(typeName(), "Acme");
      await click(confirm());
      await settle();
      const card = dangerCard();
      const line = card.querySelector('[role="alert"]')!;
      expect(line.textContent).not.toBe("");
      expect(notify).toHaveBeenCalledWith({
        kind: "error",
        title: line.textContent,
      });
      expect(refresh).toHaveBeenCalledTimes(reads ? 1 : 0);
      // The button is back, for another try.
      expect(
        byRole("button", t.deletion.button, card).hasAttribute("disabled"),
      ).toBe(false);
    },
  );

  it("no answer: says to reload to see whether it was deleted", async () => {
    deleteWorkspace.mockRejectedValue(new TypeError("Failed to fetch"));
    await ask();
    await typeInto(typeName(), "Acme");
    await click(confirm());
    await settle();
    expect(notify).toHaveBeenCalledWith({
      kind: "error",
      title: t.deletion.offline,
    });
  });
});

describe("in German", () => {
  it("names the fields, Save and the danger card", async () => {
    const de = settingsDe.workspaceSettings;
    await mount({ locale: "de" });
    expect(byLabel(de.general.name)).toBeTruthy();
    expect(byLabel(de.general.timeZone)).toBeTruthy();
    expect(byLabel(de.general.screenLanguage)).toBeTruthy();
    expect(byLabel(de.currency.label)).toBeTruthy();
    expect(allByRole("button", de.save).length).toBeGreaterThan(0);
    expect(dangerCard()).toBeTruthy();
    expect(hasText("Acme. Deine Rolle: Inhaber.")).toBe(true);
  });
});
