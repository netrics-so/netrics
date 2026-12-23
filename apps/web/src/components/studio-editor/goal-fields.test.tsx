// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Goal } from "@netrics/contracts";

import { mountI18n, renderI18n } from "@/lib/i18n/test-render";
import type { StudioAction } from "@/lib/studio-document";
import type { GaugeWidget } from "@/lib/studio-gauge";

import { GoalFields, goalOptionLabel } from "./goal-fields";

// A gauge's goal (ADR 0019 section 5; web UI redesign, stage 5, Task 3):
// the picker with progress, and a goal made from the inspector binds the
// widget.

const created = vi.hoisted(() => ({ goal: null as unknown }));
vi.mock("@/components/goals/goal-form", () => ({
  GoalForm: ({ onSaved }: { onSaved: (goal: unknown) => void }) => (
    <button type="button" onClick={() => onSaved(created.goal)}>
      Save goal
    </button>
  ),
}));

const ID = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const goal = (n: number, name: string, progress: number | null): Goal =>
  ({
    id: ID(n),
    name,
    current: progress === null ? null : { progress },
  }) as unknown as Goal;
const gauge = (goalId: string | null): GaugeWidget =>
  ({
    type: "gauge",
    id: ID(21),
    x: 0,
    y: 0,
    w: 4,
    h: 3,
    title: null,
    goalId,
    goalName: null,
    options: {},
  }) as unknown as GaugeWidget;

let view: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await view?.unmount();
  view = null;
});

describe("the goal of a gauge", () => {
  it("lists the goals with their progress, and says when the bound one is gone", () => {
    expect(goalOptionLabel(goal(1, "Monthly downloads", 0.83), "en")).toMatch(
      /^Monthly downloads · 83\s%$/,
    );
    expect(goalOptionLabel(goal(1, "Monthly downloads", null), "en")).toBe(
      "Monthly downloads",
    );
    const html = renderI18n(
      <GoalFields
        widget={gauge(null)}
        workspaceId={ID(99)}
        goals={[goal(1, "Monthly downloads", 0.83)]}
        metrics={[]}
        canCreateGoals={false}
        dispatch={() => undefined}
      />,
    );
    expect(html).toContain('aria-invalid="true"');
    expect(html).not.toContain(">New goal…</button>");
  });

  it("a created goal binds the widget", async () => {
    HTMLDialogElement.prototype.showModal ??= function (
      this: HTMLDialogElement,
    ) {
      this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.removeAttribute("open");
    };
    const made = goal(2, "Weekly signups", null);
    created.goal = made;
    const actions: StudioAction[] = [];
    const joined: Goal[] = [];
    view = await mountI18n(
      <GoalFields
        widget={gauge(ID(1))}
        workspaceId={ID(99)}
        goals={[goal(1, "Monthly downloads", 0.83)]}
        metrics={[]}
        canCreateGoals
        onGoalCreated={(entry) => joined.push(entry)}
        dispatch={(action) => actions.push(action)}
      />,
    );
    const button = (name: string) =>
      [...document.querySelectorAll("button")].find(
        (entry) => entry.textContent === name,
      )!;
    await act(async () => button("New goal…").click());
    await act(async () => button("Save goal").click());
    expect(joined).toEqual([made]);
    expect(actions).toEqual([
      {
        type: "updateWidget",
        widgetId: ID(21),
        patch: { goalId: made.id, goalName: "Weekly signups" },
      },
    ]);
  });
});
