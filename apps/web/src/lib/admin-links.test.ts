import { describe, expect, it } from "vitest";

import {
  overviewHref,
  projectsHref,
  settingsHref,
  teamHref,
} from "./admin-links";

const W = "/workspaces/w1";

describe("admin-links", () => {
  it("overviewHref: the workspace's Overview", () => {
    expect(overviewHref("w1")).toBe(W);
    expect(overviewHref("w 1")).toBe("/workspaces/w%201");
  });

  it("teamHref: the Team page, a member, the invite flyout, a search", () => {
    expect(teamHref("w1")).toBe(`${W}/team`);
    expect(teamHref("w 1")).toBe("/workspaces/w%201/team");
    expect(teamHref("w1", { member: "u1" })).toBe(`${W}/team?member=u1`);
    expect(teamHref("w1", { invite: true })).toBe(`${W}/team?invite=1`);
    expect(teamHref("w1", { q: "dana müller" })).toBe(
      `${W}/team?q=dana+m%C3%BCller`,
    );
    expect(teamHref("w1", { member: "u1", invite: true, q: "x" })).toBe(
      `${W}/team?member=u1&invite=1&q=x`,
    );
  });

  it("projectsHref: the Projects page, archived, a project's flyout", () => {
    expect(projectsHref("w1")).toBe(`${W}/settings/projects`);
    expect(projectsHref("w1", { show: "archived" })).toBe(
      `${W}/settings/projects?show=archived`,
    );
    expect(projectsHref("w1", { project: "new" })).toBe(
      `${W}/settings/projects?project=new`,
    );
    expect(projectsHref("w1", { project: "p/1" })).toBe(
      `${W}/settings/projects?project=p%2F1`,
    );
    expect(projectsHref("w1", { show: "archived", project: "p1" })).toBe(
      `${W}/settings/projects?show=archived&project=p1`,
    );
  });

  it("settingsHref: the Settings page, or its danger card", () => {
    expect(settingsHref("w1")).toBe(`${W}/settings`);
    expect(settingsHref("w1", "delete-workspace")).toBe(
      `${W}/settings#delete-workspace`,
    );
  });

  it("defaults leave no empty parameter", () => {
    for (const href of [
      teamHref("w1", {}),
      teamHref("w1", { member: "", invite: false, q: "" }),
      projectsHref("w1", {}),
      projectsHref("w1", { project: "" }),
      settingsHref("w1"),
    ]) {
      expect(href).not.toMatch(/[?&#]$|=(&|$)|\?$/);
      expect(href).not.toContain("?");
    }
  });
});
