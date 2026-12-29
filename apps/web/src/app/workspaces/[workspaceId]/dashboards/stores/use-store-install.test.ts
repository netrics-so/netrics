// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StoreTemplateOptions } from "@netrics/contracts";

import { ApiError } from "@/lib/api";
import { mountI18n } from "@/lib/i18n/test-render";
import { dashboardsEn } from "@/messages/dashboards/en";

import {
  storeInstallKey,
  useStoreInstall,
  type StoreInstall,
} from "./use-store-install";

const installStoreTemplate = vi.fn();
const listStoreTemplateOptions = vi.fn();
const listConnectionResources = vi.fn();
const readStoreTemplateInstalls = vi.fn();
const dashboardExists = vi.fn();
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  installStoreTemplate: (...args: unknown[]) =>
    installStoreTemplate(...args) as unknown,
  listStoreTemplateOptions: (...args: unknown[]) =>
    listStoreTemplateOptions(...args) as unknown,
  listConnectionResources: (...args: unknown[]) =>
    listConnectionResources(...args) as unknown,
  readStoreTemplateInstalls: (...args: unknown[]) =>
    readStoreTemplateInstalls(...args) as unknown,
  dashboardExists: (...args: unknown[]) => dashboardExists(...args) as unknown,
}));

const W = "00000000-0000-4000-8000-000000000001";
const PROJECT = "00000000-0000-4000-8000-0000000000b1";
const APPLE = "00000000-0000-4000-8000-0000000000a1";
const PLAY = "00000000-0000-4000-8000-0000000000a2";
const PENDING = "00000000-0000-4000-8000-0000000000a3";
const DASHBOARD = "00000000-0000-4000-8000-0000000000d1";
const options: StoreTemplateOptions = {
  connections: [
    {
      id: APPLE,
      name: "Apple team",
      connectorId: "app-store-connect",
      setupPending: false,
      apps: [
        { id: "123", name: "Focus" },
        { id: "124", name: "Notes" },
      ],
    },
    {
      id: PLAY,
      name: "Play account",
      connectorId: "google-play",
      setupPending: false,
      apps: [{ id: "com.focus", name: "Focus" }],
    },
    {
      id: PENDING,
      name: "Play studio",
      connectorId: "google-play",
      setupPending: true,
      apps: [],
    },
  ],
};

let hook: StoreInstall;
function Probe(props: Parameters<typeof useStoreInstall>[0]) {
  hook = useStoreInstall(props);
  return null;
}
const mounted: { unmount(): Promise<void> }[] = [];
async function mount(
  props: Partial<Parameters<typeof useStoreInstall>[0]> = {},
) {
  mounted.push(
    await mountI18n(
      createElement(Probe, {
        workspaceId: W,
        options,
        preselectedConnectionId: null,
        projectId: PROJECT,
        ...props,
      }),
    ),
  );
}
const run = (action: () => unknown) =>
  act(async () => {
    await action();
  });
const answered = {
  dashboardId: DASHBOARD,
  mappingDatasetId: DASHBOARD,
  productDatasetId: DASHBOARD,
  models: { downloads: DASHBOARD, proceeds: DASHBOARD, ratings: DASHBOARD },
  preparationIds: [],
};

beforeEach(() => {
  installStoreTemplate.mockReset();
  listStoreTemplateOptions.mockReset();
  listConnectionResources.mockReset();
  readStoreTemplateInstalls.mockReset();
  readStoreTemplateInstalls.mockRejectedValue(new ApiError(503, "x"));
  dashboardExists.mockReset();
  dashboardExists.mockResolvedValue(true);
});
afterEach(async () => {
  while (mounted.length) await mounted.pop()!.unmount();
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("useStoreInstall: choices", () => {
  it("starts with every ready source and the default name, clean", async () => {
    await mount();
    expect(hook.state.selected).toEqual([APPLE, PLAY]);
    expect(hook.state.name).toBe(dashboardsEn.storeTemplate.defaultName);
    expect(hook.state.mode).toBe("portfolio");
    expect(hook.chosen.map((connection) => connection.id)).toEqual([
      APPLE,
      PLAY,
    ]);
    // Not confirmed yet: the wizard starts at Sources (a reload too).
    expect(hook.sources).toBe(0);
    // Opened and not touched: nothing unsaved; the scope is not confirmed.
    expect(hook.dirty).toBe(false);
    expect(hook.scopeChosen).toBe(false);
    // The apps carry their account.
    expect(hook.apps.map((app) => [app.key, app.account])).toEqual([
      [`${APPLE}:123`, "Apple team"],
      [`${APPLE}:124`, "Apple team"],
      [`${PLAY}:com.focus`, "Play account"],
    ]);
  });

  it("?connection= preselects that source alone; an unready one, none", async () => {
    await mount({ preselectedConnectionId: PLAY });
    expect(hook.state.selected).toEqual([PLAY]);
    await run(() => hook.confirmSources());
    expect(hook.sources).toBe(1);
    await mount({ preselectedConnectionId: PENDING });
    expect(hook.state.selected).toEqual([]);
    let confirmed = true;
    await run(() => {
      confirmed = hook.confirmSources();
    });
    expect(confirmed).toBe(false);
    expect(hook.sources).toBe(0);
  });

  it("turns dirty from the first change", async () => {
    await mount();
    await run(() => hook.setName("Mine"));
    expect(hook.dirty).toBe(true);
  });

  it("unticking a source drops its apps from the scope and the links", async () => {
    await mount();
    await run(() => hook.setMode("app"));
    await run(() => hook.setScope(`${PLAY}:com.focus`));
    await run(() => hook.confirmScope());
    expect(hook.scopeChosen).toBe(true);
    await run(() => hook.addGroup([hook.apps[0]!, hook.apps[2]!]));
    // A link of Play's apps only, and one not filled in yet.
    await run(() => hook.addGroup([hook.apps[2]!]));
    await run(() => hook.addGroup());
    await run(() => hook.toggleSource(PLAY, false));
    expect(hook.state.scope).toBe("");
    expect(hook.state.groups[0]!.keys).toEqual([`${APPLE}:123`]);
    // The link left without apps goes; the empty one stays.
    expect(hook.state.groups.map((group) => group.keys.length)).toEqual([1, 0]);
    // One app chosen no longer: the scope must be chosen again.
    expect(hook.scopeChosen).toBe(false);
  });

  it("more than 11 products sets the warning, not an error", async () => {
    const many: StoreTemplateOptions = {
      connections: [
        {
          ...options.connections[0]!,
          apps: Array.from({ length: 12 }, (_, n) => ({
            id: String(n),
            name: `App ${n}`,
          })),
        },
      ],
    };
    await mount({ options: many });
    expect(hook.warning).toEqual({ count: 12 });
    expect(hook.error).toBeNull();
    expect(hook.fieldError).toBeNull();
    // A link without apps adds no slide; one of two apps makes one of two.
    await run(() => hook.addGroup());
    expect(hook.warning).toEqual({ count: 12 });
    await run(() => hook.addGroup([hook.apps[0]!, hook.apps[1]!]));
    expect(hook.warning).toBeNull();
    expect(hook.productCount).toBe(11);
    await run(() => hook.removeGroup(hook.state.groups[1]!.id));
    // One app shown alone: no slides of apps, no warning.
    await run(() => hook.setMode("app"));
    expect(hook.warning).toBeNull();
  });
});

describe("useStoreInstall: the install request", () => {
  it("sends the choices once, with the active project, and keeps the result", async () => {
    installStoreTemplate.mockResolvedValue({
      ...answered,
      omittedApps: ["Notes"],
    });
    await mount();
    await run(() => hook.setName("  My apps "));
    await run(() => hook.addGroup([hook.apps[0]!, hook.apps[2]!]));
    await run(() => hook.renameGroup(hook.state.groups[0]!.id, "Focus"));
    await run(() => hook.setMode("app"));
    await run(() => hook.setScope(`${APPLE}:123`));
    let ok = false;
    await run(async () => {
      ok = await hook.install();
    });
    expect(ok).toBe(true);
    expect(installStoreTemplate).toHaveBeenCalledOnce();
    const [workspace, body] = installStoreTemplate.mock.calls[0]! as [
      string,
      Record<string, unknown>,
    ];
    expect(workspace).toBe(W);
    expect(body).toEqual({
      projectId: PROJECT,
      requestId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      name: "My apps",
      connections: [APPLE, PLAY],
      groups: [
        {
          id: hook.state.groups[0]!.id,
          name: "Focus",
          apps: [
            { connectionId: APPLE, appId: "123" },
            { connectionId: PLAY, appId: "com.focus" },
          ],
        },
      ],
      appScope: { connectionId: APPLE, appId: "123" },
    });
    expect(hook.result).toEqual({
      requestId: expect.any(String),
      dashboardId: DASHBOARD,
      name: "My apps",
      omitted: ["Notes"],
    });
    // Installed: nothing is unsaved, and Install sends nothing again.
    expect(hook.dirty).toBe(false);
    await run(async () => {
      ok = await hook.install();
    });
    expect(ok).toBe(true);
    expect(installStoreTemplate).toHaveBeenCalledOnce();
  });

  it("keeps the install for the session: a new wizard shows it done; Install another forgets it", async () => {
    window.sessionStorage.clear();
    installStoreTemplate.mockResolvedValue({
      ...answered,
      omittedApps: ["Notes"],
    });
    await mount();
    await run(() => hook.setName("Kept apps"));
    await run(() => hook.install());
    const first = (
      installStoreTemplate.mock.calls[0]![1] as {
        requestId: string;
      }
    ).requestId;
    const stored = JSON.parse(
      window.sessionStorage.getItem(storeInstallKey(W))!,
    ) as Record<string, unknown>;
    // Ids and names only.
    expect(stored).toEqual({
      requestId: first,
      dashboardId: DASHBOARD,
      name: "Kept apps",
      omitted: ["Notes"],
    });
    // A reload, a link to a step, Back from the dashboard: a new mount.
    await mounted.pop()!.unmount();
    await mount();
    expect(hook.result).toEqual(stored);
    let ok = false;
    await run(async () => {
      ok = await hook.install();
    });
    expect(ok).toBe(true);
    expect(installStoreTemplate).toHaveBeenCalledOnce();
    // Install another: a fresh wizard with a request id of its own.
    await run(() => hook.startOver());
    expect(hook.result).toBeNull();
    expect(window.sessionStorage.getItem(storeInstallKey(W))).toBeNull();
    expect(hook.state.name).toBe(dashboardsEn.storeTemplate.defaultName);
    await run(() => hook.install());
    expect(installStoreTemplate).toHaveBeenCalledTimes(2);
    expect(
      (installStoreTemplate.mock.calls[1]![1] as { requestId: string })
        .requestId,
    ).not.toBe(first);
    window.sessionStorage.clear();
  });

  it("install twice sends one request", async () => {
    let resolve!: (value: unknown) => void;
    installStoreTemplate.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    await mount();
    let first!: Promise<boolean>, second!: Promise<boolean>;
    await run(() => {
      first = hook.install();
      second = hook.install();
    });
    expect(hook.submitting).toBe(true);
    await run(async () => {
      resolve(answered);
      await Promise.all([first, second]);
    });
    expect(await second).toBe(true);
    expect(installStoreTemplate).toHaveBeenCalledOnce();
    expect(hook.submitting).toBe(false);
    expect(hook.result).toMatchObject({ dashboardId: DASHBOARD, omitted: [] });
  });

  it("a failure keeps every choice and the same request id", async () => {
    installStoreTemplate.mockRejectedValueOnce(
      new ApiError(503, "data_operation_failed"),
    );
    installStoreTemplate.mockResolvedValueOnce(answered);
    await mount();
    await run(() => hook.setName("Kept"));
    let ok = true;
    await run(async () => {
      ok = await hook.install();
    });
    expect(ok).toBe(false);
    expect(hook.error).toBeTruthy();
    expect(hook.fieldError).toBeNull();
    expect(hook.state.name).toBe("Kept");
    expect(hook.dirty).toBe(true);
    expect(hook.result).toBeNull();
    await run(() => hook.install());
    const ids = installStoreTemplate.mock.calls.map(
      (call) => (call[1] as { requestId: string }).requestId,
    );
    expect(ids[0]).toBe(ids[1]);
  });

  it("a source whose setup became unfinished is an error at Sources, and is unticked", async () => {
    installStoreTemplate.mockRejectedValue(
      new ApiError(409, "connection_setup_pending"),
    );
    listStoreTemplateOptions.mockResolvedValue({
      connections: options.connections.map((connection) =>
        connection.id === PLAY
          ? { ...connection, setupPending: true }
          : connection,
      ),
    });
    await mount();
    await run(() => hook.install());
    expect(hook.fieldError).toEqual({
      step: "sources",
      field: "sources",
      message:
        "Play account can no longer be used. Finish its setup, or install from the other sources.",
    });
    expect(hook.error).toBeNull();
    expect(hook.state.selected).toEqual([APPLE]);
  });

  it("a refused source takes the wizard back to Sources and drops a link it leaves without apps", async () => {
    installStoreTemplate.mockRejectedValue(
      new ApiError(409, "connection_setup_pending"),
    );
    listStoreTemplateOptions.mockResolvedValue({
      connections: options.connections.map((connection) =>
        connection.id === PLAY
          ? { ...connection, setupPending: true }
          : connection,
      ),
    });
    await mount();
    await run(() => {
      hook.confirmSources();
    });
    await run(() =>
      hook.addGroup(hook.apps.filter((app) => app.connectionId === PLAY)),
    );
    expect(hook.sources).toBe(2);
    expect(hook.state.groups).toHaveLength(1);
    await run(() => hook.install());
    // Sources to confirm again (as the Developer Portfolio's), and the
    // link whose apps all went, as unticking the source by hand drops it.
    expect(hook.sources).toBe(0);
    expect(hook.state.groups).toEqual([]);
  });

  it("a request id answered for other choices (409 reused) shows Done for that install", async () => {
    installStoreTemplate.mockRejectedValueOnce(
      new ApiError(409, "store_template_request_reused"),
    );
    await mount();
    await run(() => hook.setName("Second try"));
    const requestId = () =>
      (installStoreTemplate.mock.calls[0]![1] as { requestId: string })
        .requestId;
    readStoreTemplateInstalls.mockImplementation(async () => ({
      installs: [
        {
          requestId: requestId(),
          name: "First try",
          dashboardIds: [DASHBOARD],
        },
      ],
    }));
    let ok = false;
    await run(async () => {
      ok = await hook.install();
    });
    expect(ok).toBe(true);
    expect(hook.error).toBeNull();
    // The install that exists, with its own name, not the later attempt's.
    expect(hook.result).toEqual({
      requestId: requestId(),
      dashboardId: DASHBOARD,
      name: "First try",
      omitted: [],
    });
  });

  it("a request id answered for other choices whose install cannot be shown offers a new setup", async () => {
    // The installs cannot be read (beforeEach): Done cannot show it.
    installStoreTemplate.mockRejectedValueOnce(
      new ApiError(409, "store_template_request_reused"),
    );
    await mount();
    expect(hook.reusedRequest).toBe(false);
    await run(() => hook.install());
    expect(hook.result).toBeNull();
    expect(hook.error).toBeTruthy();
    expect(hook.reusedRequest).toBe(true);
    // A new setup forgets it, as a changed choice does.
    await run(() => hook.startOver());
    expect(hook.reusedRequest).toBe(false);
  });

  it("a request id whose install was removed (409) gets a new one: Create makes a new install", async () => {
    installStoreTemplate.mockRejectedValueOnce(
      new ApiError(409, "store_template_removed"),
    );
    installStoreTemplate.mockResolvedValueOnce(answered);
    await mount();
    await run(() => hook.install());
    expect(hook.error).toBeTruthy();
    await run(() => hook.install());
    const ids = installStoreTemplate.mock.calls.map(
      (call) => (call[1] as { requestId: string }).requestId,
    );
    expect(ids).toHaveLength(2);
    expect(ids[1]).not.toBe(ids[0]);
    expect(hook.result?.dashboardId).toBe(DASHBOARD);
  });

  it("an app outside the chosen sources is an error at Scope", async () => {
    installStoreTemplate.mockRejectedValue(
      new ApiError(400, "store_scope_invalid"),
    );
    await mount();
    await run(() => hook.install());
    expect(hook.fieldError).toMatchObject({ step: "scope", field: "scope" });
  });
});

describe("useStoreInstall: the session's install, checked with the server", () => {
  const REQUEST = "00000000-0000-4000-8000-0000000000e1";
  const listed = (dashboardIds: string[]) => ({
    installs: [{ requestId: REQUEST, dashboardIds }],
  });
  const keep = (value: Record<string, unknown>) =>
    window.sessionStorage.setItem(storeInstallKey(W), JSON.stringify(value));
  const kept = () =>
    JSON.parse(
      window.sessionStorage.getItem(storeInstallKey(W)) ?? "null",
    ) as Record<string, unknown> | null;

  it("without one, the steps show at once", async () => {
    await mount();
    expect(hook.checked).toBe(true);
    expect(readStoreTemplateInstalls).not.toHaveBeenCalled();
  });

  it("one the server lists shows Done", async () => {
    readStoreTemplateInstalls.mockResolvedValue(listed([DASHBOARD]));
    keep({
      requestId: REQUEST,
      dashboardId: DASHBOARD,
      name: "Apps",
      omitted: [],
    });
    await mount();
    expect(hook.checked).toBe(true);
    expect(hook.result).toMatchObject({
      requestId: REQUEST,
      dashboardId: DASHBOARD,
    });
  });

  it("one whose dashboard is gone is forgotten: a fresh wizard", async () => {
    readStoreTemplateInstalls.mockResolvedValue({ installs: [] });
    keep({
      requestId: REQUEST,
      dashboardId: DASHBOARD,
      name: "Apps",
      omitted: [],
    });
    await mount();
    expect(hook.checked).toBe(true);
    expect(hook.result).toBeNull();
    expect(kept()).toBeNull();
  });

  it("one the server lists whose dashboard was deleted is forgotten: a fresh wizard (the list keeps its id)", async () => {
    readStoreTemplateInstalls.mockResolvedValue(listed([DASHBOARD]));
    dashboardExists.mockResolvedValue(false);
    keep({
      requestId: REQUEST,
      dashboardId: DASHBOARD,
      name: "Apps",
      omitted: [],
    });
    await mount();
    expect(hook.checked).toBe(true);
    expect(hook.result).toBeNull();
    expect(kept()).toBeNull();
    expect(dashboardExists).toHaveBeenCalledWith(W, DASHBOARD);
  });

  it("one sent and not answered (the page was left meanwhile) is Done once listed", async () => {
    readStoreTemplateInstalls.mockResolvedValue(listed([DASHBOARD]));
    keep({ requestId: REQUEST, name: "Apps" });
    await mount();
    expect(hook.result).toMatchObject({
      requestId: REQUEST,
      dashboardId: DASHBOARD,
      name: "Apps",
    });
    expect(kept()).toMatchObject({ dashboardId: DASHBOARD });
  });

  it("one sent and not listed yet keeps its request id: installing again cannot make a second", async () => {
    readStoreTemplateInstalls.mockResolvedValue({ installs: [] });
    installStoreTemplate.mockResolvedValue(answered);
    keep({ requestId: REQUEST, name: "Apps" });
    await mount();
    expect(hook.result).toBeNull();
    await run(() => hook.install());
    expect(
      (installStoreTemplate.mock.calls[0]![1] as { requestId: string })
        .requestId,
    ).toBe(REQUEST);
  });

  it("is kept before the request is sent, so leaving while Create is pending never installs twice", async () => {
    let answer!: (value: unknown) => void;
    installStoreTemplate.mockReturnValue(
      new Promise((done) => (answer = done)),
    );
    await mount();
    await run(() => {
      void hook.install();
    });
    const sentId = (
      installStoreTemplate.mock.calls[0]![1] as { requestId: string }
    ).requestId;
    expect(kept()).toEqual({
      requestId: sentId,
      name: dashboardsEn.storeTemplate.defaultName,
    });
    // Left: the page unmounts while it is on its way; the answer still
    // lands in the session.
    await mounted.pop()!.unmount();
    await act(async () => {
      answer(answered);
      await Promise.resolve();
    });
    expect(kept()).toMatchObject({ requestId: sentId, dashboardId: DASHBOARD });
  });

  it("the list cannot be read: a made install still shows Done", async () => {
    keep({
      requestId: REQUEST,
      dashboardId: DASHBOARD,
      name: "Apps",
      omitted: ["Notes"],
    });
    await mount();
    expect(hook.result).toMatchObject({
      dashboardId: DASHBOARD,
      omitted: ["Notes"],
    });
  });
});

describe("useStoreInstall: apps", () => {
  it("refreshes the apps per source and keeps the choices when one fails", async () => {
    listConnectionResources.mockImplementation((_: string, id: string) =>
      id === APPLE
        ? Promise.resolve({ resources: [{ id: "125", name: "Timer" }] })
        : Promise.reject(new ApiError(503, "connector_unavailable")),
    );
    await mount();
    await run(() => hook.setName("Kept"));
    await run(() => hook.refreshApps());
    expect(hook.apps.map((app) => app.name)).toEqual([
      "Focus",
      "Notes",
      "Timer",
      "Focus",
    ]);
    expect(hook.refreshFailed).toBe(true);
    expect(hook.refreshing).toBe(false);
    expect(hook.state.name).toBe("Kept");
  });

  it("reads the sources on the client when the page could not", async () => {
    listStoreTemplateOptions.mockRejectedValueOnce(
      new ApiError(503, "data_operation_failed"),
    );
    listStoreTemplateOptions.mockResolvedValueOnce(options);
    await mount({ options: null });
    expect(hook.optionsState).toBe("failed");
    await run(() => hook.reloadOptions());
    expect(hook.optionsState).toBe("ready");
    expect(hook.state.selected).toEqual([APPLE, PLAY]);
  });
});

// A self-hosted instance on plain HTTP is not a secure context: no
// crypto.randomUUID, no crypto.subtle (#993).
describe("useStoreInstall on a plain-HTTP origin (#993)", () => {
  it("opens a new install with only crypto.getRandomValues", async () => {
    const { getRandomValues } = globalThis.crypto;
    vi.stubGlobal("crypto", {
      getRandomValues: getRandomValues.bind(globalThis.crypto),
    });
    installStoreTemplate.mockResolvedValue(answered);
    await mount();
    await run(() => hook.install());
    expect(
      (installStoreTemplate.mock.calls[0]![1] as { requestId: string })
        .requestId,
    ).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4/);
  });

  it("opens a new install without any Web Crypto", async () => {
    vi.stubGlobal("crypto", undefined);
    const random = vi.spyOn(Math, "random");
    await mount();
    expect(hook.state.name).toBe(dashboardsEn.storeTemplate.defaultName);
    expect(random).toHaveBeenCalled();
  });
});
