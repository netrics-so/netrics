// @vitest-environment jsdom
import { describe, vi } from "vitest";

import { firstEntryCase } from "./leave-guard-finished-first";
import { SETUPS } from "./leave-guard-test-history";

// A fresh history: the wizard is this tab's first entry (setup 5 of 6).
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push() {}, replace() {}, refresh() {} }),
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

describe("a finished flow, the wizard as the tab's first entry", () => {
  firstEntryCase(SETUPS[4]!);
});
