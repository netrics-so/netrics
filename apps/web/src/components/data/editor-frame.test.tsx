// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { PageAction } from "@netrics/ui/components/page-header";

import { mountI18n } from "@/lib/i18n/test-render";
import { LEAVE_GUARD_SELF } from "@/lib/leave-guard";
import { SPLIT_COOKIE } from "@/lib/preference-cookies";
import { allByRole, byRole, hasText } from "@/test/roles";

import { EditorFrame, type EditorFrameProps } from "./editor-frame";

let wide = true;
beforeEach(() => {
  wide = true;
  // jsdom has no matchMedia: `(min-width: 1020px)` follows `wide`.
  window.matchMedia = ((query: string) => ({
    matches: wide,
    media: query,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  globalThis.IntersectionObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  } as unknown as typeof IntersectionObserver;
  // Each test starts without the cookie.
  document.cookie = `${SPLIT_COOKIE}=; Path=/; Max-Age=0`;
});

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
});

const LABELS = {
  divider: "Resize the editor and its preview",
  panes: "Editor panes",
  edit: "Edit",
  preview: "Preview",
};

function frame(props: Partial<EditorFrameProps> = {}) {
  return (
    <EditorFrame
      title="Clean sales"
      back={{ href: "/workspaces/w/data", label: "Data" }}
      primaryAction={<Button>Publish</Button>}
      moreLabel="More actions"
      edit={<p>The steps</p>}
      preview={<p>The rows</p>}
      splitKey="preparation"
      initialSplit={0.5}
      labels={LABELS}
      {...props}
    />
  );
}
const separator = () => byRole("separator", LABELS.divider);
const cookie = () =>
  document.cookie
    .split("; ")
    .find((part) => part.startsWith(`${SPLIT_COOKIE}=`))
    ?.slice(SPLIT_COOKIE.length + 1);
async function press(element: HTMLElement, key: string) {
  await act(async () => {
    element.focus();
    element.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  });
}

describe("EditorFrame", () => {
  it("has one <h1>, the title, with a way back", async () => {
    mounted = await mountI18n(
      frame({
        status: <span>Draft</span>,
        description: "Version 3",
        actions: <PageAction>Save</PageAction>,
      }),
    );
    const headings = allByRole("heading").filter((h) => h.tagName === "H1");
    expect(headings).toHaveLength(1);
    expect(headings[0]!.textContent).toBe("Clean sales");
    expect(byRole("link", /Data/).getAttribute("href")).toBe(
      "/workspaces/w/data",
    );
    expect(hasText("Draft")).toBe(true);
    expect(hasText("Version 3")).toBe(true);
    expect(
      document.querySelector('[data-slot="page"]')?.getAttribute("data-width"),
    ).toBe("full");
  });

  it("keeps the panes inside the page, which fills the height, so the header's bar pins over them", async () => {
    mounted = await mountI18n(frame());
    const page = document.querySelector<HTMLElement>('[data-slot="page"]')!;
    expect(page.getAttribute("data-fill")).toBe("true");
    expect(page.contains(separator())).toBe(true);
    // The pinned bar's anchor and the header are the page's own children.
    expect(
      page.querySelector(':scope > [data-slot="page-bar-anchor"]'),
    ).not.toBeNull();
    // The panes' box is the page's last child, with a least height.
    const body = page.lastElementChild as HTMLElement;
    expect(body.getAttribute("data-slot")).toBe("editor-frame-body");
    expect(body.className).toMatch(/\bmin-h-/);
  });

  it("gives the way back a phone-sized target (a row of actions)", async () => {
    mounted = await mountI18n(frame());
    const back = byRole("link", /Data/);
    expect(back.closest('[data-slot="actions"]')).not.toBeNull();
  });

  it("runs the way back's onFollow on a plain click, not the link", async () => {
    let followed = 0;
    mounted = await mountI18n(
      frame({
        back: {
          href: "/workspaces/w/data",
          label: "Data",
          onFollow: () => followed++,
        },
      }),
    );
    const back = byRole("link", /Data/);
    // The page asks about unsaved changes itself: the leave guard skips it.
    expect(back.hasAttribute(LEAVE_GUARD_SELF)).toBe(true);
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    await act(async () => back.dispatchEvent(event));
    expect(followed).toBe(1);
    expect(event.defaultPrevented).toBe(true);
    expect(back.getAttribute("href")).toBe("/workspaces/w/data");
    // A Cmd click opens the link elsewhere, as any link.
    const elsewhere = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      metaKey: true,
    });
    await act(async () => back.dispatchEvent(elsewhere));
    expect(followed).toBe(1);
  });

  it("puts the edit form beside the preview, divided by a named separator", async () => {
    mounted = await mountI18n(frame());
    expect(byRole("group", "Edit").textContent).toBe("The steps");
    expect(byRole("group", "Preview").textContent).toBe("The rows");
    expect(separator()).toBeTruthy();
  });

  it("gives initialSplit to the separator's aria-valuenow, clamped", async () => {
    mounted = await mountI18n(frame({ initialSplit: 0.62 }));
    expect(separator().getAttribute("aria-valuenow")).toBe("62");
    await mounted.unmount();
    mounted = await mountI18n(frame({ initialSplit: 0.9 }));
    expect(separator().getAttribute("aria-valuenow")).toBe("75");
  });

  it("writes the cookie with the clamped ratio, keeping the other editors'", async () => {
    document.cookie = `${SPLIT_COOKIE}=preparation:0.5|model:0.4|reference:0.6; Path=/`;
    mounted = await mountI18n(frame({ splitKey: "model", initialSplit: 0.4 }));
    await press(separator(), "End");
    expect(separator().getAttribute("aria-valuenow")).toBe("75");
    expect(cookie()).toBe("preparation:0.5|model:0.75|reference:0.6");
    await press(separator(), "ArrowLeft");
    expect(cookie()).toBe("preparation:0.5|model:0.73|reference:0.6");
    await press(separator(), "Home");
    expect(cookie()).toBe("preparation:0.5|model:0.25|reference:0.6");
  });

  it("writes a cookie when none was there, the others even", async () => {
    mounted = await mountI18n(frame({ splitKey: "reference" }));
    await press(separator(), "ArrowRight");
    expect(cookie()).toBe("preparation:0.5|model:0.5|reference:0.52");
  });

  it("shows one banner above the panes", async () => {
    mounted = await mountI18n(
      frame({
        banner: <Banner tone="error" role="alert" title="Could not save" />,
      }),
    );
    expect(byRole("alert").textContent).toContain("Could not save");
  });

  it("stacks the panes behind tabs below 1020 px", async () => {
    wide = false;
    mounted = await mountI18n(frame());
    const tabs = byRole("tablist", LABELS.panes);
    expect(
      allByRole("tab", undefined, tabs).map((tab) => tab.textContent),
    ).toEqual(["Edit", "Preview"]);
  });
});
