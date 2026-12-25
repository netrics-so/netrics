// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";

import {
  StudioProvider,
  type StudioContextValue,
} from "../context/studio-context";
import {
  StudioModelProvider,
  type StudioModelValue,
} from "../context/studio-model";
import { StudioLayers } from "./studio-bar";

// The bar's layers (stage 5, Task 19): Show on screens is the Build
// area's flyout; a save there reads the Studio's devices again, and a
// devices list that failed to load is read again when it opens (so the
// bar's count and live chip come back with the flyout's screens).

type FlyoutProps = {
  dashboard: { id: string; name: string } | null;
  notice?: string;
  onSaved: () => void;
};
const flyout = vi.hoisted(() => ({ last: null as FlyoutProps | null }));
vi.mock("@/components/build/show-on-screens-flyout", () => ({
  ShowOnScreensFlyout: (props: FlyoutProps) => {
    flyout.last = props;
    return null;
  },
}));

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  flyout.last = null;
});

async function mountLayers({
  assigning,
  devicesFailed = false,
  dirty = false,
}: {
  assigning: boolean;
  devicesFailed?: boolean;
  dirty?: boolean;
}) {
  const retry = vi.fn();
  const reloadDevices = vi.fn();
  const studio = {
    workspaceId: "w1",
    can: { manageDevices: true },
  } as unknown as StudioContextValue;
  const model = {
    state: { dashboardId: "d1", saved: { name: "Sales" } },
    playing: false,
    assigning,
    setAssigning: vi.fn(),
    setPlaying: vi.fn(),
    slide: null,
    dirty,
    degradable: {
      devices: {
        value: devicesFailed ? null : [],
        loadError: devicesFailed ? "Screens could not be loaded." : null,
        retry,
      },
      reloadDevices,
    },
  } as unknown as StudioModelValue;
  ({ unmount } = await mountI18n(
    <StudioProvider value={studio}>
      <StudioModelProvider value={model}>
        <StudioLayers />
      </StudioModelProvider>
    </StudioProvider>,
  ));
  return { retry, reloadDevices };
}

describe("StudioLayers", () => {
  it("Show on screens gets the saved name and, while dirty, the notice", async () => {
    await mountLayers({ assigning: true, dirty: true });
    expect(flyout.last?.dashboard).toEqual({ id: "d1", name: "Sales" });
    expect(flyout.last?.notice).toBe(
      "Screens show the saved version. Unsaved changes appear after you save.",
    );
  });

  it("a save in Show on screens reads the devices again", async () => {
    const { reloadDevices } = await mountLayers({ assigning: true });
    flyout.last!.onSaved();
    expect(reloadDevices).toHaveBeenCalledOnce();
  });

  it("opening Show on screens reads a failed devices list again", async () => {
    const failed = await mountLayers({ assigning: true, devicesFailed: true });
    expect(failed.retry).toHaveBeenCalledOnce();
    await unmount!();
    unmount = null;
    // Read fine, or closed: nothing is read.
    const fine = await mountLayers({ assigning: true });
    expect(fine.retry).not.toHaveBeenCalled();
    await unmount!();
    unmount = null;
    const closed = await mountLayers({ assigning: false, devicesFailed: true });
    expect(closed.retry).not.toHaveBeenCalled();
  });
});
