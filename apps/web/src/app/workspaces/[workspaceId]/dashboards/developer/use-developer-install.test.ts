// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeveloperTemplateOptions } from "@netrics/contracts";

import { ApiError } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { dashboardsEn } from "@/messages/dashboards/en";

import {
  DEVELOPER_INSTALL_STEPS,
  resolveDeveloperStep,
  storedInstallKey,
  useDeveloperInstall,
  type DeveloperInstall,
} from "./use-developer-install";

const installDeveloperTemplate = vi.fn();
const getDeveloperTemplateOptions = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  installDeveloperTemplate: (...args: unknown[]) =>
    installDeveloperTemplate(...args) as unknown,
  getDeveloperTemplateOptions: (...args: unknown[]) =>
    getDeveloperTemplateOptions(...args) as unknown,
}));

const W = "00000000-0000-4000-8000-000000000001";
const SHOP = "00000000-0000-4000-8000-0000000000b1";
const RAILWAY = "00000000-0000-4000-8000-0000000000a1";
const POSTHOG = "00000000-0000-4000-8000-0000000000a2";
const PENDING = "00000000-0000-4000-8000-0000000000a3";
const DASHBOARD = "00000000-0000-4000-8000-0000000000d1";
const options: DeveloperTemplateOptions = {
  connections: [
    {
      id: RAILWAY,
      name: "Railway team",
      connectorId: "railway",
      setupPending: false,
      projectId: SHOP,
      resources: [{ id: "rw-1", name: "shop-prod" }],
    },
    {
      id: POSTHOG,
      name: "PostHog EU",
      connectorId: "posthog",
      setupPending: false,
      projectId: null,
      resources: [],
    },
    {
      id: PENDING,
      name: "Uptime",
      connectorId: "http-check",
      setupPending: true,
      projectId: null,
      resources: [],
    },
  ],
  projects: [{ id: SHOP, name: "Shop" }],
};
const many = (count: number): DeveloperTemplateOptions => ({
  connections: Array.from({ length: count }, (_, index) => ({
    id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    name: `Check ${index}`,
    connectorId: "http-check" as const,
    setupPending: false,
    projectId: null,
    resources: [],
  })),
  projects: [],
});
const d = dashboardsEn.developerInstall;
const answered = (omittedProjects?: string[]) => ({
  dashboardId: DASHBOARD,
  linksDatasetId: DASHBOARD,
  projectsDatasetId: DASHBOARD,
  models: {},
  preparationIds: [],
  ...(omittedProjects ? { omittedProjects } : {}),
});

let hook: DeveloperInstall;
function Probe(props: Parameters<typeof useDeveloperInstall>[0]) {
  hook = useDeveloperInstall(props);
  return null;
}
const mounted: { unmount(): Promise<void> }[] = [];
async function mount(
  props: Partial<Parameters<typeof useDeveloperInstall>[0]> = {},
) {
  mounted.push(
    await mountI18n(
      createElement(Probe, {
        workspaceId: W,
        options,
        projectId: SHOP,
        ...props,
      }),
    ),
  );
}
const run = (action: () => unknown) =>
  act(async () => {
    await action();
  });

beforeEach(() => {
  installDeveloperTemplate.mockReset();
  getDeveloperTemplateOptions.mockReset();
  window.sessionStorage.clear();
});
afterEach(async () => {
  while (mounted.length) await mounted.pop()!.unmount();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("resolveDeveloperStep (Review Focus 4)", () => {
  const none = { sources: 0, installed: false };
  const chosen = { sources: 2, installed: false };
  it("knows three steps", () => {
    expect(DEVELOPER_INSTALL_STEPS).toEqual(["sources", "review", "done"]);
  });
  it("opens Sources for no step, garbage and a step ahead of what is filled in", () => {
    for (const param of [undefined, "", "nope", "REVIEW", "review", "done"])
      expect(resolveDeveloperStep(param, none)).toBe("sources");
  });
  it("opens Review once sources are confirmed, never Done before the install", () => {
    expect(resolveDeveloperStep("review", chosen)).toBe("review");
    expect(resolveDeveloperStep("done", chosen)).toBe("review");
    expect(resolveDeveloperStep("sources", chosen)).toBe("sources");
  });
  it("opens Done for any step once installed", () => {
    for (const param of [undefined, "nope", "sources", "review", "done"])
      expect(resolveDeveloperStep(param, { sources: 0, installed: true })).toBe(
        "done",
      );
  });
});

describe("useDeveloperInstall: choices", () => {
  it("starts with every set-up source chosen and the default name, clean", async () => {
    await mount();
    expect([...hook.chosen]).toEqual([RAILWAY, POSTHOG]);
    expect(hook.name).toBe(dashboardsEn.developerTemplate.defaultName);
    expect(hook.limitError).toBeNull();
    // Not confirmed: a reload starts at Sources; opened is not unsaved.
    expect(hook.sources).toBe(0);
    expect(hook.dirty).toBe(false);
  });

  it("toggles a ready source, never one being set up, and is dirty from the first change", async () => {
    await mount();
    await run(() => hook.toggle(PENDING));
    expect([...hook.chosen]).toEqual([RAILWAY, POSTHOG]);
    expect(hook.dirty).toBe(false);
    await run(() => hook.toggle(POSTHOG));
    expect([...hook.chosen]).toEqual([RAILWAY]);
    expect(hook.dirty).toBe(true);
    await run(() => hook.toggle(POSTHOG));
    expect([...hook.chosen]).toEqual([RAILWAY, POSTHOG]);
  });

  it("confirms Sources only with a source chosen", async () => {
    await mount();
    await run(() => hook.toggle(RAILWAY));
    await run(() => hook.toggle(POSTHOG));
    let ok = true;
    await run(() => {
      ok = hook.confirmSources();
    });
    expect(ok).toBe(false);
    expect(hook.sources).toBe(0);
    await run(() => hook.toggle(RAILWAY));
    await run(() => {
      ok = hook.confirmSources();
    });
    expect(ok).toBe(true);
    expect(hook.sources).toBe(1);
  });

  it("one source more than the limit sets limitError and blocks Continue", async () => {
    await mount({ options: many(80) });
    expect(hook.limitError).toBeNull();
    await mount({ options: many(81) });
    expect(hook.chosen.size).toBe(81);
    expect(hook.limitError).toBe(d.sources.tooMany.replaceAll("{max}", "80"));
    let ok = true;
    await run(() => {
      ok = hook.confirmSources();
    });
    expect(ok).toBe(false);
    expect(hook.sources).toBe(0);
  });

  it("names a blank name as missing", async () => {
    await mount();
    await run(() => hook.setName("   "));
    expect(hook.missing).toEqual(["name"]);
  });

  it("reads the sources itself when the page could not, with Try again", async () => {
    getDeveloperTemplateOptions.mockRejectedValueOnce(new Error("down"));
    await mount({ options: null });
    expect(hook.optionsState).toBe("failed");
    getDeveloperTemplateOptions.mockResolvedValueOnce(options);
    await run(() => hook.reloadOptions());
    expect(hook.optionsState).toBe("ready");
    expect([...hook.chosen]).toEqual([RAILWAY, POSTHOG]);
  });
});

describe("useDeveloperInstall: the install", () => {
  it("sends once, with the active project and the ready sources, and never again after it succeeded", async () => {
    let answer!: (value: unknown) => void;
    installDeveloperTemplate.mockReturnValueOnce(
      new Promise((resolve) => (answer = resolve)),
    );
    await mount();
    await run(() => hook.setName("  Ops  "));
    let first!: Promise<boolean>, second!: Promise<boolean>;
    await run(() => {
      first = hook.install();
      second = hook.install();
    });
    expect(hook.submitting).toBe(true);
    await run(async () => {
      answer(answered());
      expect(await first).toBe(true);
      expect(await second).toBe(true);
    });
    expect(installDeveloperTemplate).toHaveBeenCalledTimes(1);
    const [workspace, body] = installDeveloperTemplate.mock.calls[0]!;
    expect(workspace).toBe(W);
    expect(body).toMatchObject({
      projectId: SHOP,
      name: "Ops",
      connections: [RAILWAY, POSTHOG],
      links: [],
    });
    expect(hook.result).toEqual({
      requestId: (body as { requestId: string }).requestId,
      dashboardId: DASHBOARD,
      omittedProjects: [],
    });
    expect(hook.dirty).toBe(false);
    await run(async () => {
      expect(await hook.install()).toBe(true);
    });
    expect(installDeveloperTemplate).toHaveBeenCalledTimes(1);
  });

  it("omitted projects reach the done step", async () => {
    installDeveloperTemplate.mockResolvedValueOnce(answered(["Shop", "Blog"]));
    await mount();
    await run(() => hook.install());
    expect(hook.result?.omittedProjects).toEqual(["Shop", "Blog"]);
  });

  it("keeps every choice and the request id after a failure", async () => {
    installDeveloperTemplate.mockRejectedValueOnce(
      new ApiError(503, "data_operation_failed"),
    );
    await mount();
    await run(() => hook.toggle(POSTHOG));
    await run(() => hook.install());
    expect(hook.error).not.toBeNull();
    expect(hook.result).toBeNull();
    expect([...hook.chosen]).toEqual([RAILWAY]);
    expect(hook.dirty).toBe(true);
    installDeveloperTemplate.mockResolvedValueOnce(answered());
    await run(() => hook.install());
    const ids = installDeveloperTemplate.mock.calls.map(
      ([, body]) => (body as { requestId: string }).requestId,
    );
    expect(ids[0]).toBe(ids[1]);
  });

  it("a source that became unusable is said at the sources, unticked, with Sources to confirm again", async () => {
    installDeveloperTemplate.mockRejectedValueOnce(
      new ApiError(409, "connection_setup_pending"),
    );
    getDeveloperTemplateOptions.mockResolvedValueOnce({
      ...options,
      connections: options.connections.map((connection) =>
        connection.id === POSTHOG
          ? { ...connection, setupPending: true }
          : connection,
      ),
    });
    await mount();
    await run(() => hook.confirmSources());
    expect(hook.sources).toBe(2);
    await run(() => hook.install());
    expect(hook.fieldError).toBe(
      d.errors.sourceUnusable.replace("{names}", "PostHog EU"),
    );
    expect(hook.error).toBeNull();
    expect([...hook.chosen]).toEqual([RAILWAY]);
    expect(hook.sources).toBe(0);
  });

  it("a deleted source is said plainly", async () => {
    installDeveloperTemplate.mockRejectedValueOnce(
      new ApiError(404, "connection_not_found"),
    );
    getDeveloperTemplateOptions.mockResolvedValueOnce({
      ...options,
      connections: options.connections.filter(
        (connection) => connection.id !== POSTHOG,
      ),
    });
    await mount();
    await run(() => hook.install());
    expect(hook.fieldError).toBe(d.errors.sourceGone);
    expect([...hook.chosen]).toEqual([RAILWAY]);
  });
});

describe("useDeveloperInstall: the finished install survives the mount", () => {
  it("a new mount in the same session shows the finished install, and Install another forgets it", async () => {
    installDeveloperTemplate.mockResolvedValueOnce(answered(["Blog"]));
    await mount();
    await run(() => hook.setName("Ops"));
    await run(() => hook.install());
    const stored = window.sessionStorage.getItem(storedInstallKey(W));
    expect(JSON.parse(stored!)).toEqual({
      requestId: hook.result!.requestId,
      dashboardId: DASHBOARD,
      omittedProjects: ["Blog"],
      name: "Ops",
    });
    const requestId = hook.result!.requestId;
    // A reload, or Back from the new dashboard: a fresh mount.
    while (mounted.length) await mounted.pop()!.unmount();
    await mount();
    expect(hook.restored).toBe(true);
    expect(hook.result).toEqual({
      requestId,
      dashboardId: DASHBOARD,
      omittedProjects: ["Blog"],
    });
    expect(hook.name).toBe("Ops");
    await run(async () => {
      expect(await hook.install()).toBe(true);
    });
    expect(installDeveloperTemplate).toHaveBeenCalledTimes(1);

    await run(() => hook.startOver());
    expect(hook.result).toBeNull();
    expect(window.sessionStorage.getItem(storedInstallKey(W))).toBeNull();
    expect(hook.name).toBe(dashboardsEn.developerTemplate.defaultName);
    expect(hook.dirty).toBe(false);
    installDeveloperTemplate.mockResolvedValueOnce(answered());
    await run(() => hook.install());
    const second = installDeveloperTemplate.mock.calls[1]![1] as {
      requestId: string;
    };
    expect(second.requestId).not.toBe(requestId);
  });

  it("another workspace's install is not this one's", async () => {
    window.sessionStorage.setItem(
      storedInstallKey("00000000-0000-4000-8000-000000000002"),
      JSON.stringify({
        requestId: DASHBOARD,
        dashboardId: DASHBOARD,
        omittedProjects: [],
        name: "Ops",
      }),
    );
    await mount();
    expect(hook.restored).toBe(true);
    expect(hook.result).toBeNull();
  });
});

// A self-hosted instance on plain HTTP is not a secure context: no
// crypto.randomUUID, no crypto.subtle (#993).
describe("useDeveloperInstall on a plain-HTTP origin (#993)", () => {
  it("opens with only crypto.getRandomValues", async () => {
    const { getRandomValues } = globalThis.crypto;
    vi.stubGlobal("crypto", {
      getRandomValues: getRandomValues.bind(globalThis.crypto),
    });
    installDeveloperTemplate.mockResolvedValueOnce(answered());
    await mount();
    await run(() => hook.install());
    expect(installDeveloperTemplate).toHaveBeenCalledTimes(1);
  });

  it("opens without any Web Crypto", async () => {
    vi.stubGlobal("crypto", undefined);
    const random = vi.spyOn(Math, "random");
    await mount();
    expect(random).toHaveBeenCalled();
    expect(hook.name).toBe(dashboardsEn.developerTemplate.defaultName);
  });
});
