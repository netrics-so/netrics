// @vitest-environment jsdom
import { act, createElement, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";

import { useInstallWizard } from "./use-install-wizard";

/*
 * The URL rule of the shell both install wizards share: the URL follows
 * the step shown, on arrival and whenever the URL or the step changes;
 * once installed, only on arrival.
 */

let search = "";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
  useSearchParams: () => new URLSearchParams(search),
  usePathname: () => "/w",
}));
const replacePageState = vi.fn();
const pushPageState = vi.fn();
vi.mock("@/lib/leave-guard", async (original) => ({
  ...(await original<typeof import("@/lib/leave-guard")>()),
  replacePageState: (href: string) => replacePageState(href),
  pushPageState: (href: string) => pushPageState(href),
  useFinishedPageStates: () => {},
  useLeaveGuard: () => null,
}));

type Step = "sources" | "review" | "done";
const STEPS: readonly Step[] = ["sources", "review", "done"];

function Probe({ step, installed }: { step: Step; installed: boolean }) {
  useInstallWizard<Step>({
    steps: STEPS,
    step,
    requested: new URLSearchParams(search).get("step") ?? undefined,
    href: (target) => `/w?step=${target}`,
    checked: true,
    known: true,
    installed,
    dirty: false,
    focusTarget: null,
    install: async () => true,
    startOver: () => {},
    leaveTo: "/templates",
    labels: {
      steps: { sources: "Sources", review: "Review", done: "Done" },
      label: "Steps",
      compact: (current, total) => `${current} of ${total}`,
      completed: "completed",
      upcoming: "upcoming",
    },
  });
  return null;
}

let view: { unmount(): Promise<void> } | null = null;
let setProps: (props: { step: Step; installed: boolean }) => void = () => {};

async function mount(step: Step, installed = false) {
  function Holder() {
    const [props, set] = useState({ step, installed });
    setProps = set;
    return createElement(Probe, props);
  }
  view = await mountI18n(createElement(Holder));
}

beforeEach(() => {
  replacePageState.mockReset();
  pushPageState.mockReset();
});
afterEach(async () => {
  await view?.unmount();
  view = null;
});

describe("useInstallWizard: the URL follows the step shown", () => {
  it("writes a step the choices do not reach as the step shown, on arrival", async () => {
    search = "step=review";
    await mount("sources");
    expect(replacePageState).toHaveBeenCalledWith("/w?step=sources");
  });

  it("leaves the bare URL of the first step as it is", async () => {
    search = "";
    await mount("sources");
    expect(replacePageState).not.toHaveBeenCalled();
  });

  it("corrects the URL when the step changes under it (a refused source back to Sources)", async () => {
    search = "step=review";
    await mount("review");
    expect(replacePageState).not.toHaveBeenCalled();
    await act(async () => setProps({ step: "sources", installed: false }));
    expect(replacePageState).toHaveBeenCalledWith("/w?step=sources");
  });

  it("installed: writes Done on arrival (a reload on another step), not after", async () => {
    search = "step=review";
    await mount("done", true);
    expect(replacePageState).toHaveBeenCalledWith("/w?step=done");
    replacePageState.mockReset();
    search = "step=sources";
    await act(async () => setProps({ step: "done", installed: true }));
    expect(replacePageState).not.toHaveBeenCalled();
  });
});
