import { describe, expect, it } from "vitest";

import { renderI18n } from "@/lib/i18n/test-render";

import { DisplayModeSwitch } from "./display-mode-switch";

/*
 * The dashboard page's view switch (web UI redesign, stage 5, Task 18):
 * below 720 px it takes the whole width, its segments sharing it (#1303),
 * through the package's `width="full"` (whose layout the package's own
 * tests and the dashboard page journey's phone check prove).
 */
describe("display-mode-switch", () => {
  it("full width below 720 px (#1303)", () => {
    const html = renderI18n(
      <DisplayModeSwitch mode="screen" onChange={() => {}} />,
    );
    // The field stretches below the phone breakpoint, and so does its
    // track; from 720 px both keep their own width.
    expect(html).toMatch(
      /data-slot="segmented-field" class="[^"]*max-phone:self-stretch/,
    );
    expect(html).toMatch(/role="radiogroup"[^>]*class="[^"]*max-phone:w-full/);
  });
});
