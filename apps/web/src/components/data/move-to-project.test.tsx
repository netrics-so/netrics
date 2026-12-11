// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mountI18n } from "@/lib/i18n/test-render";
import { byRole, queryByRole } from "@/test/roles";
import { choose, click, settle } from "@/test/interact";
import { useMoveToProject } from "./move-to-project";

const projects = [
  { id: "p1", name: "Marketing", archivedAt: null },
  { id: "p2", name: "Old", archivedAt: "2026-11-01T00:00:00.000Z" },
];

function Host({ onSave }: { onSave: (id: string | null) => Promise<void> }) {
  const move = useMoveToProject({
    name: "Clean sales",
    projects,
    value: null,
    onSave,
    describeError: () => "Could not move it.",
  });
  return (
    <>
      <button type="button" onClick={move.open}>
        Open
      </button>
      {move.dialog}
    </>
  );
}

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
  document.body.innerHTML = "";
});

describe("useMoveToProject", () => {
  it("offers the projects not archived, moves on Move and closes", async () => {
    const onSave = vi.fn(async () => {});
    mounted = await mountI18n(<Host onSave={onSave} />);
    await click(byRole("button", "Open"));
    expect(byRole("dialog", "Move Clean sales to a project")).toBeTruthy();
    const move = byRole("button", "Move");
    // Nothing chosen yet: the item is where it is.
    expect(move.hasAttribute("disabled")).toBe(true);
    await choose(byRole("combobox", "Project"), "Marketing");
    expect(queryByRole("option", /^Old/)).toBeNull();
    await click(byRole("button", "Move"));
    await settle(30);
    expect(onSave).toHaveBeenCalledWith("p1");
    expect(queryByRole("dialog")).toBeNull();
  });

  it("keeps the dialog and the choice with the error when the move fails", async () => {
    let fail: (error: Error) => void = () => {};
    const onSave = vi.fn(
      () => new Promise<void>((_, reject) => (fail = reject)),
    );
    mounted = await mountI18n(<Host onSave={onSave} />);
    await click(byRole("button", "Open"));
    await choose(byRole("combobox", "Project"), "Marketing");
    await click(byRole("button", "Move"));
    // A second click while it moves sends nothing more.
    await click(byRole("button", /Move/));
    expect(onSave).toHaveBeenCalledTimes(1);
    await act(async () => fail(new Error("nope")));
    await settle(30);
    expect(byRole("dialog", "Move Clean sales to a project")).toBeTruthy();
    expect(byRole("alert").textContent).toContain("Could not move it.");
    expect(byRole("combobox", "Project").textContent).toContain("Marketing");
  });
});
