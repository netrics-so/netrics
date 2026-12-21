// @vitest-environment jsdom
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { FOCUSABLE } from "#lib/focusable";

import { BrandSurface, EntryFrame } from "./entry-frame";

function render(ui: ReactElement) {
  const doc = new DOMParser().parseFromString(
    renderToStaticMarkup(ui),
    "text/html",
  );
  const slot = (name: string) =>
    doc.querySelector<HTMLElement>(`[data-slot="${name}"]`);
  return { doc, slot };
}

const frame = (props: { brandLabel?: string; footer?: boolean } = {}) =>
  render(
    <EntryFrame
      logo={<a href="/">logo</a>}
      footer={props.footer === false ? undefined : <a href="/status">Status</a>}
      brand={
        <>
          <span>tiles</span>
          <p>The sentence.</p>
        </>
      }
      {...(props.brandLabel ? { brandLabel: props.brandLabel } : {})}
    >
      <h1>Welcome back</h1>
      <form>
        <input name="email" />
        <button type="submit">Sign in</button>
      </form>
    </EntryFrame>,
  );

describe("EntryFrame", () => {
  it("renders one main and it holds the logo, the block and the footer", () => {
    const { doc, slot } = frame();
    const mains = doc.querySelectorAll("main");
    expect(mains).toHaveLength(1);
    const main = mains[0]!;
    expect(main.getAttribute("data-slot")).toBe("entry-frame-form");
    for (const part of [
      "entry-frame-logo",
      "entry-frame-block",
      "entry-frame-footer",
    ])
      expect(main.contains(slot(part)), part).toBe(true);
    // Top to bottom: logo, block, footer.
    expect(
      [...main.children].map((child) => child.getAttribute("data-slot")),
    ).toEqual(["entry-frame-logo", "entry-frame-block", "entry-frame-footer"]);
    expect(slot("entry-frame-block")!.querySelector("h1")).not.toBeNull();
    // The brand pane is beside the main, not in it.
    expect(main.contains(slot("entry-frame-brand"))).toBe(false);
    // Without a footer there is no footer slot.
    expect(frame({ footer: false }).slot("entry-frame-footer")).toBeNull();
  });

  it("the brand pane is aria-hidden and holds no tabbable element", () => {
    const pane = frame().slot("entry-frame-brand")!;
    expect(pane.getAttribute("aria-hidden")).toBe("true");
    expect(pane.hasAttribute("inert")).toBe(true);
    expect(pane.tagName).toBe("DIV");
    expect(pane.querySelectorAll(FOCUSABLE)).toHaveLength(0);
    // Even a link a caller puts there cannot be reached: the pane is inert.
    const linked = render(
      <EntryFrame logo={null} brand={<a href="/x">x</a>}>
        <h1>t</h1>
      </EntryFrame>,
    ).slot("entry-frame-brand")!;
    expect(linked.hasAttribute("inert")).toBe(true);
  });

  it("with brandLabel the pane is a complementary landmark with that name", () => {
    const pane = frame({ brandLabel: "About netrics" }).slot(
      "entry-frame-brand",
    )!;
    expect(pane.tagName).toBe("ASIDE");
    expect(pane.getAttribute("aria-label")).toBe("About netrics");
    expect(pane.hasAttribute("aria-hidden")).toBe(false);
    expect(pane.hasAttribute("inert")).toBe(false);
  });

  it("no heading and no text of its own", () => {
    const { doc } = render(
      <EntryFrame logo={null} brand={null}>
        {null}
      </EntryFrame>,
    );
    expect(doc.body.textContent).toBe("");
    expect(doc.querySelectorAll("h1, h2, h3, h4, h5, h6")).toHaveLength(0);
    // Every word on the page came from the caller.
    const { doc: full } = frame();
    expect(full.body.textContent).toBe(
      "logoWelcome backSign inStatustilesThe sentence.",
    );
  });

  it("passes native attributes to its root", () => {
    const { doc } = render(
      <EntryFrame
        logo={null}
        brand={null}
        id="entry"
        data-testid="entry-frame"
        aria-busy="true"
      >
        <h1>t</h1>
      </EntryFrame>,
    );
    const root = doc.querySelector('[data-testid="entry-frame"]')!;
    expect(root.getAttribute("data-slot")).toBe("entry-frame");
    expect(root.id).toBe("entry");
    expect(root.getAttribute("aria-busy")).toBe("true");
  });

  it("lays out two panes from narrow up and one column below", () => {
    const { slot } = frame();
    const root = slot("entry-frame")!.className;
    expect(root).toContain("narrow:grid-cols-[34rem_minmax(0,1fr)]");
    expect(root).toContain("h-dvh");
    const pane = slot("entry-frame-brand")!.className;
    // Not drawn below narrow.
    expect(pane).toMatch(/(^|\s)hidden(\s|$)/);
    expect(pane).toContain("narrow:flex");
    const block = slot("entry-frame-block")!.className;
    expect(block).toContain("narrow:w-[24rem]");
    expect(block).toContain("phone:max-w-[26rem]");
    expect(block).toContain("phone:mt-24");
    expect(block).toContain("mt-8");
    const logo = slot("entry-frame-logo")!.className;
    expect(logo).toContain("h-14");
    expect(logo).toContain("phone:h-16");
    expect(logo).toContain("narrow:min-h-[22dvh]");
    expect(logo).toContain("narrow:pt-10");
    // Logo, block and footer share the block's column.
    for (const part of ["entry-frame-logo", "entry-frame-footer"]) {
      const classes = slot(part)!.className;
      expect(classes, part).toContain("phone:max-w-[26rem]");
      expect(classes, part).toContain("phone:mx-auto");
      expect(classes, part).toContain("narrow:w-[24rem]");
    }
    const main = slot("entry-frame-form")!.className;
    // A hairline against the graphite pane in the dark theme only.
    expect(main).toContain("narrow:dark:border-e");
    expect(main).toContain("narrow:dark:border-line");
    expect(main).toContain("narrow:px-12");
    expect(main).toContain("px-4");
    expect(main).toMatch(/scroll-p[tby]-/);
  });
});

describe("BrandSurface", () => {
  it("is graphite with paper text and passes native attributes", () => {
    const { doc } = render(
      <BrandSurface data-testid="ground" aria-label="x" className="p-4">
        <span>n</span>
      </BrandSurface>,
    );
    const ground = doc.querySelector<HTMLElement>('[data-testid="ground"]')!;
    expect(ground.getAttribute("data-slot")).toBe("brand-surface");
    expect(ground.className).toContain("bg-(--brand-graphite)");
    expect(ground.className).toContain("text-(color:--brand-paper)/70");
    expect(ground.className).toContain("p-4");
    expect(ground.getAttribute("aria-label")).toBe("x");
  });
});
