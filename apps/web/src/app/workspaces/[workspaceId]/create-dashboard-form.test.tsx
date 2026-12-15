import { describe, expect, it, vi } from "vitest";

import { renderI18n } from "@/lib/i18n/test-render";

import {
  CreateDashboardForm,
  blankDashboardRequest,
} from "./create-dashboard-form";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }),
}));

const WORKSPACE = "00000000-0000-4000-8000-000000000001";
const PROJECT = "00000000-0000-4000-8000-0000000000aa";

describe("create form preselection (#304)", () => {
  it("starts with the template chosen on the page", () => {
    const html = renderI18n(
      <CreateDashboardForm workspaceId={WORKSPACE} initialChoice="overview" />,
    );
    expect(html).toMatch(/checked="" value="overview"/);
    expect(html).not.toMatch(/checked="" value="blank"/);
    // Templates are 16:9; the format choice is for blank dashboards.
    expect(html).not.toContain('name="primary-format"');
    const blank = renderI18n(<CreateDashboardForm workspaceId={WORKSPACE} />);
    expect(blank).toMatch(/checked="" value="blank"/);
    expect(blank).toContain('name="primary-format"');
  });
});

describe("new dashboards in the active project (#573)", () => {
  it("creates a blank dashboard in the active project", () => {
    expect(blankDashboardRequest("Wall", "16x9", PROJECT)).toEqual({
      name: "Wall",
      projectId: PROJECT,
    });
    expect(blankDashboardRequest("Wall", "9x16", null)).toEqual({
      name: "Wall",
      primaryFormat: "9x16",
    });
  });
});
