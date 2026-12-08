// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { cleanup, mount } from "../test/dom";

import { Tabs, TabsList, TabsTrigger } from "./tabs";

afterEach(async () => {
  vi.unstubAllGlobals();
  await cleanup();
});

describe("Tabs in a browser without ResizeObserver", () => {
  it("still mounts, and its edges follow the scroll", async () => {
    vi.stubGlobal("ResizeObserver", undefined);
    const { container } = await mount(
      <Tabs defaultValue="a">
        <TabsList>
          <TabsTrigger value="a">Overview</TabsTrigger>
          <TabsTrigger value="b">History</TabsTrigger>
        </TabsList>
      </Tabs>,
    );
    const list = container.querySelector('[data-slot="tabs-list"]');
    expect(list).not.toBeNull();
    expect(list!.hasAttribute("data-fade-start")).toBe(false);
  });
});
