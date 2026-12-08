// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { NO_NAMED_THINGS, type NamedLoad, type NamedThings } from "./named";
import { useNamedThings, type NamedState } from "./use-named-things";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

type Loader = NonNullable<Parameters<typeof useNamedThings>[3]>;

let state: NamedState;
let root: Root | null = null;

function Probe(props: { open: boolean; workspaceId?: string; load: Loader }) {
  state = useNamedThings(
    props.open,
    props.workspaceId ?? "w1",
    true,
    props.load,
  );
  return null;
}

async function render(props: Parameters<typeof Probe>[0]) {
  if (!root) root = createRoot(document.createElement("div"));
  await act(async () => root!.render(<Probe {...props} />));
}

afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
});

const dashboards = (...names: string[]): NamedThings["dashboards"] =>
  names.map((name, index) => ({ id: `d${index}`, name })) as never;

function reading(
  things: Partial<NamedThings>,
  failedLists: (keyof NamedThings)[] = [],
): NamedLoad {
  return {
    things: { ...NO_NAMED_THINGS, ...things },
    failed: failedLists.length > 0,
    failedLists,
  };
}

/** A loader whose readings the test settles one by one. */
function controlled() {
  const pending: ((load: NamedLoad) => void)[] = [];
  const load = vi.fn(
    () => new Promise<NamedLoad>((resolve) => pending.push(resolve)),
  );
  return {
    load,
    async settle(index: number, result: NamedLoad) {
      await act(async () => pending[index]!(result));
    },
  };
}

describe("useNamedThings", () => {
  it("reads nothing while closed, and again on every opening", async () => {
    const { load, settle } = controlled();
    await render({ open: false, load });
    expect(load).not.toHaveBeenCalled();

    await render({ open: true, load });
    expect(state.loading).toBe(true);
    await settle(0, reading({ dashboards: dashboards("Sales") }));
    expect(state.loading).toBe(false);
    expect(state.things.dashboards.map((d) => d.name)).toEqual(["Sales"]);

    await render({ open: false, load });
    await render({ open: true, load });
    expect(load).toHaveBeenCalledTimes(2);
    // The previous lists stay while the new reading runs: no spinner.
    expect(state.loading).toBe(false);
    expect(state.things.dashboards.map((d) => d.name)).toEqual(["Sales"]);
    await settle(1, reading({ dashboards: dashboards("Sales", "Growth") }));
    expect(state.things.dashboards.map((d) => d.name)).toEqual([
      "Sales",
      "Growth",
    ]);
  });

  it("keeps a list that failed and tries it again on the next opening", async () => {
    const { load, settle } = controlled();
    await render({ open: true, load });
    await settle(0, reading({ dashboards: dashboards("Sales") }));

    await render({ open: false, load });
    await render({ open: true, load });
    await settle(1, reading({}, ["dashboards"]));
    expect(state.failed).toBe(true);
    expect(state.things.dashboards.map((d) => d.name)).toEqual(["Sales"]);

    await render({ open: false, load });
    await render({ open: true, load });
    await settle(2, reading({ dashboards: dashboards("Renamed") }));
    expect(state.failed).toBe(false);
    expect(state.things.dashboards.map((d) => d.name)).toEqual(["Renamed"]);
  });

  it("retries a first reading that failed", async () => {
    const { load, settle } = controlled();
    await render({ open: true, load });
    await settle(0, reading({}, ["dashboards", "sources"]));
    expect(state.failed).toBe(true);
    await render({ open: false, load });
    await render({ open: true, load });
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("takes only the newest reading, however they finish", async () => {
    const { load, settle } = controlled();
    await render({ open: true, load });
    await render({ open: false, load });
    await render({ open: true, load });
    await settle(1, reading({ dashboards: dashboards("New") }));
    await settle(0, reading({ dashboards: dashboards("Old") }));
    expect(state.things.dashboards.map((d) => d.name)).toEqual(["New"]);
  });

  it("starts from nothing in another workspace", async () => {
    const { load, settle } = controlled();
    await render({ open: true, load });
    await settle(0, reading({ dashboards: dashboards("Sales") }));
    await render({ open: true, workspaceId: "w2", load });
    expect(state.loading).toBe(true);
    expect(state.things.dashboards).toEqual([]);
  });
});
