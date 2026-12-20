import { describe, expect, it } from "vitest";

import {
  UPDATE_STEPS,
  currentUpdateStep,
  dashboardStepStates,
  updateSteps,
} from "./update-steps";

const labels = {
  review: "Review",
  publish: "Publish",
  copy: "Copy",
  compare: "Compare",
  switch: "Switch screens",
};

describe("the template update's steps (server state, no ?step=)", () => {
  it("updateSteps(2, …) gives done, done, current, upcoming, upcoming and no link", () => {
    const steps = updateSteps(2, labels);
    expect(steps.map((step) => step.id)).toEqual([...UPDATE_STEPS]);
    expect(steps.map((step) => step.state)).toEqual([
      "done",
      "done",
      "current",
      "upcoming",
      "upcoming",
    ]);
    expect(steps.map((step) => step.label)).toEqual([
      "Review",
      "Publish",
      "Copy",
      "Compare",
      "Switch screens",
    ]);
    // A done step is not a link: the step is the update's state.
    for (const step of steps) expect(step).not.toHaveProperty("render");
  });

  it("marks Review current at first and every step done once finished", () => {
    expect(updateSteps(0, labels).map((step) => step.state)).toEqual([
      "current",
      "upcoming",
      "upcoming",
      "upcoming",
      "upcoming",
    ]);
    expect(
      updateSteps(UPDATE_STEPS.length, labels).every(
        (step) => step.state === "done",
      ),
    ).toBe(true);
  });

  it("reads the current step from the stage and progressStep", () => {
    expect(currentUpdateStep("review", null)).toBe(0);
    const update = {
      id: "u",
      requestId: "r",
      fromVersion: 1,
      toVersion: 2,
      createdAt: "2026-11-14T10:00:00.000Z",
      drafts: [
        {
          key: "model:downloads",
          kind: "model" as const,
          recordId: "m",
          name: "App downloads",
          version: 2,
          published: false,
          stale: false,
        },
      ],
      dashboards: [],
    };
    // A draft to publish: Publish.
    expect(currentUpdateStep("progress", update)).toBe(1);
    // Every draft published, no copy yet: Copy.
    const copy = {
      ...update,
      drafts: [{ ...update.drafts[0]!, published: true }],
      dashboards: [
        {
          key: "dashboard:portfolio",
          originalId: "o",
          copyId: null,
          swappedAt: null,
          swappedBackAt: null,
          ready: true,
        },
      ],
    };
    expect(currentUpdateStep("progress", copy)).toBe(2);
    // A copy, not on the screens: Compare and Switch are one stretch;
    // the Stepper stands on Switch screens.
    const copied = {
      ...copy,
      dashboards: [{ ...copy.dashboards[0]!, copyId: "c" }],
    };
    expect(currentUpdateStep("progress", copied)).toBe(4);
    // On the screens: finished, every step done.
    const swapped = {
      ...copy,
      dashboards: [
        {
          ...copied.dashboards[0]!,
          swappedAt: "2026-11-14T11:00:00.000Z",
        },
      ],
    };
    expect(currentUpdateStep("finished", swapped)).toBe(UPDATE_STEPS.length);
  });
});

describe("a dashboard's steps follow the Stepper (one source)", () => {
  const update = {
    id: "u",
    requestId: "r",
    fromVersion: 1,
    toVersion: 2,
    createdAt: "2026-11-14T10:00:00.000Z",
    drafts: [],
    dashboards: [],
  };
  const entry = (values: {
    copyId?: string | null;
    swappedAt?: string | null;
    swappedBackAt?: string | null;
  }) => ({
    key: "dashboard:portfolio",
    originalId: "o",
    copyId: null,
    swappedAt: null,
    swappedBackAt: null,
    ready: true,
    ...values,
  });
  it("marks Copy and Compare done as soon as the copy exists, Switch once switched", () => {
    expect(dashboardStepStates(update, entry({}))).toEqual({
      copy: "current",
      compare: "upcoming",
      switch: "upcoming",
    });
    expect(dashboardStepStates(update, entry({ copyId: "c" }))).toEqual({
      copy: "done",
      compare: "done",
      switch: "current",
    });
    expect(
      dashboardStepStates(update, entry({ copyId: "c", swappedAt: "t" })),
    ).toEqual({ copy: "done", compare: "done", switch: "done" });
    // The Stepper of an update with only this dashboard says the same.
    const one = { ...update, dashboards: [entry({ copyId: "c" })] };
    const stepper = updateSteps(currentUpdateStep("progress", one), labels);
    expect(stepper.find((step) => step.id === "compare")!.state).toBe("done");
  });
});
