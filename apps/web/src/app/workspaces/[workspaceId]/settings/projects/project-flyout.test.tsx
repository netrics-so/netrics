// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Project } from "@netrics/contracts";
import type { Locale } from "@netrics/domain";

import { ApiError } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { settle, typeInto } from "@/test/interact";
import { commonEn } from "@/messages/common/en";
import { settingsDe } from "@/messages/settings/de";
import { settingsEn } from "@/messages/settings/en";

import { ProjectFlyout, type ProjectFlyoutTarget } from "./project-flyout";

const createProject = vi.fn();
const renameProject = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  createProject: (...args: unknown[]) => createProject(...args) as unknown,
  renameProject: (...args: unknown[]) => renameProject(...args) as unknown,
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

const t = settingsEn.projectsPage;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const WORKSPACE = "00000000-0000-4000-8000-000000000001";
const apps: Project = {
  id: "00000000-0000-4000-8000-0000000000aa",
  workspaceId: WORKSPACE,
  name: "Mobile apps",
  archivedAt: null,
  createdAt: "2026-12-01T10:00:00.000Z",
} as Project;

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
  vi.clearAllMocks();
});

const onOpenChange = vi.fn();
async function open(target: ProjectFlyoutTarget, locale: Locale = "en") {
  ({ unmount } = await mountI18n(
    <ProjectFlyout
      workspaceId={WORKSPACE}
      target={target}
      onOpenChange={onOpenChange}
    />,
    locale,
  ));
}

const flyout = () =>
  document.querySelector<HTMLElement>('[data-testid="project-flyout"]')!;
const field = () => flyout().querySelector<HTMLInputElement>("input")!;
const button = (text: string) =>
  [...flyout().querySelectorAll<HTMLElement>("button")].find(
    (candidate) => candidate.textContent === text,
  );
const disabled = (element: HTMLElement) =>
  element.getAttribute("aria-disabled") === "true" ||
  (element as HTMLButtonElement).disabled;
const describedBy = (element: HTMLElement) =>
  (element.getAttribute("aria-describedby") ?? "")
    .split(" ")
    .map((id) => document.getElementById(id)?.textContent ?? "")
    .join(" ");

async function submit() {
  await act(async () => {
    flyout().querySelector<HTMLFormElement>("form")!.requestSubmit();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

describe("ProjectFlyout", () => {
  it("a name of spaces is the field's error and sends nothing", async () => {
    await open("new");
    expect(field().labels?.[0]?.textContent).toContain(t.flyout.name);
    await typeInto(field(), "   ");
    await submit();
    expect(createProject).not.toHaveBeenCalled();
    expect(field().getAttribute("aria-invalid")).toBe("true");
    expect(describedBy(field())).toContain(t.flyout.nameEmpty);
    // Not the form's Banner: the field says it.
    expect(flyout().querySelector('[data-testid="form-failure"]')).toBeNull();
  });

  it("creates the trimmed name, says so and reads the list again", async () => {
    createProject.mockResolvedValue({ project: apps });
    await open("new");
    expect(button(t.flyout.create)).toBeDefined();
    await typeInto(field(), "  Mobile apps  ");
    await submit();
    expect(createProject).toHaveBeenCalledWith(
      WORKSPACE,
      "Mobile apps",
      expect.stringMatching(UUID),
    );
    expect(notify).toHaveBeenCalledWith({
      kind: "success",
      title: "Created Mobile apps.",
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("rename is disabled until the name differs", async () => {
    renameProject.mockResolvedValue({ project: apps });
    await open(apps);
    expect(field().value).toBe("Mobile apps");
    const rename = button(t.flyout.rename)!;
    expect(disabled(rename)).toBe(true);
    expect(describedBy(rename)).toContain(commonEn.common.nothingToSave);
    await submit();
    expect(renameProject).not.toHaveBeenCalled();

    // Surrounding space alone changes nothing.
    await typeInto(field(), " Mobile apps ");
    expect(disabled(button(t.flyout.rename)!)).toBe(true);

    await typeInto(field(), "Mobile");
    expect(disabled(button(t.flyout.rename)!)).toBe(false);
    await submit();
    expect(renameProject).toHaveBeenCalledWith(WORKSPACE, apps.id, "Mobile");
    expect(notify).toHaveBeenCalledWith({
      kind: "success",
      title: "Renamed to Mobile.",
    });
  });

  it("spaces added at the ends are no change: closing asks nothing", async () => {
    await open(apps);
    await typeInto(field(), "Mobile apps ");
    await act(async () => button(commonEn.common.cancel)!.click());
    await settle();
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("a failure is the form's Banner, and the name is kept", async () => {
    createProject.mockRejectedValue(new ApiError(429, "rate_limited"));
    await open("new");
    await typeInto(field(), "Mobile apps");
    await submit();
    const banner = flyout().querySelector<HTMLElement>(
      '[data-testid="form-failure"]',
    );
    expect(banner).not.toBeNull();
    expect(document.activeElement).toBe(banner);
    expect(field().value).toBe("Mobile apps");
    expect(refresh).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("a project gone meanwhile (404) is a notice; the list is read again and the flyout closes", async () => {
    renameProject.mockRejectedValue(new ApiError(404, "project_not_found"));
    await open(apps);
    await typeInto(field(), "Mobile");
    await submit();
    expect(notify).toHaveBeenCalledWith({
      kind: "error",
      title: "Mobile apps is no longer in this workspace.",
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(flyout().querySelector('[data-testid="form-failure"]')).toBeNull();
  });

  it("a role that may no longer (403) is a notice and closes the flyout", async () => {
    createProject.mockRejectedValue(new ApiError(403, "forbidden"));
    await open("new");
    await typeInto(field(), "Mobile apps");
    await submit();
    expect(notify).toHaveBeenCalledWith({
      kind: "error",
      title: t.failed.forbidden,
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("a create in a workspace gone meanwhile (404) is a notice in the shared words and closes the flyout", async () => {
    createProject.mockRejectedValue(new ApiError(404, "workspace_not_found"));
    await open("new");
    await typeInto(field(), "Mobile apps");
    await act(async () =>
      flyout().querySelector<HTMLFormElement>("form")!.requestSubmit(),
    );
    await vi.waitFor(() =>
      expect(notify).toHaveBeenCalledWith({
        kind: "error",
        title: commonEn.common.refused.workspaceGone,
      }),
    );
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("speaks German", async () => {
    await open(apps, "de");
    const de = settingsDe.projectsPage;
    expect(flyout().textContent).toContain("Mobile apps umbenennen");
    expect(button(de.flyout.rename)).toBeDefined();
  });
  it("no answer (network) keeps the Banner and reads the list behind it again", async () => {
    createProject.mockRejectedValue(new TypeError("Failed to fetch"));
    await open("new");
    await typeInto(field(), "Mobile apps");
    await submit();
    expect(
      flyout().querySelector('[data-testid="form-failure"]'),
    ).not.toBeNull();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(field().value).toBe("Mobile apps");
  });

  it("the form sends one key per instance and the same key on a retry (#1370)", async () => {
    createProject
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({ project: apps });
    await open("new");
    await typeInto(field(), "Mobile apps");
    await submit();
    await submit();
    const [first, retry] = createProject.mock.calls.map(
      (call) => call[2] as string,
    );
    expect(first).toMatch(UUID);
    expect(retry).toBe(first);
  });

  it("a new form instance sends a new key", async () => {
    createProject.mockResolvedValue({ project: apps });
    await open("new");
    await typeInto(field(), "Mobile apps");
    await submit();
    await unmount?.();
    await open("new");
    await typeInto(field(), "Mobile apps");
    await submit();
    const [first, second] = createProject.mock.calls.map(
      (call) => call[2] as string,
    );
    expect(second).toMatch(UUID);
    expect(second).not.toBe(first);
  });

  it("the key refused (another name after a lost answer): the catalog's words, and the list is read again", async () => {
    createProject
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockRejectedValueOnce(new ApiError(422, "idempotency_key_reused"));
    await open("new");
    await typeInto(field(), "Mobile apps");
    await submit();
    await typeInto(field(), "Web apps");
    await submit();
    expect(
      flyout().querySelector('[data-testid="form-failure"]')?.textContent,
    ).toContain(
      "This was already created with the values you sent first. Reload the page to see it.",
    );
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});
