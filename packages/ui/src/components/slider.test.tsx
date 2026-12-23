// @vitest-environment jsdom
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { cleanup, mount, press } from "../test/dom";

import { Slider } from "./slider";

afterEach(cleanup);

const range = () =>
  document.querySelector<HTMLInputElement>('input[type="range"]')!;

function Dim({ heard }: { heard: number[] }) {
  const [value, setValue] = useState(40);
  return (
    <Slider
      label="Dim"
      value={value}
      onValueChange={(next) => {
        heard.push(next);
        setValue(next);
      }}
      min={0}
      max={80}
      step={5}
      valueText={(v) => `${v} %`}
      data-testid="dim"
      aria-describedby="why"
    />
  );
}

describe("Slider", () => {
  it("valueText is the aria-valuetext, and shown beside the label", async () => {
    await mount(<Dim heard={[]} />);
    expect(range().getAttribute("aria-valuetext")).toBe("40 %");
    const shown = document.querySelector('[data-slot="slider-value"]')!;
    expect(shown.textContent).toBe("40 %");
    // Said once, by the slider: the shown copy is hidden.
    expect(shown.getAttribute("aria-hidden")).toBe("true");
  });

  it("is named by its visible label", async () => {
    await mount(<Dim heard={[]} />);
    const label = document.querySelector('[data-slot="slider-label"]')!;
    expect(label.textContent).toBe("Dim");
    const ids = (
      range().getAttribute("aria-labelledby") ??
      range().closest("[aria-labelledby]")?.getAttribute("aria-labelledby") ??
      ""
    ).split(" ");
    expect(ids).toContain(label.id);
  });

  it("keys: the arrows move by step, PageUp and PageDown by 10 × step, Home and End to the limits", async () => {
    const heard: number[] = [];
    await mount(<Dim heard={heard} />);
    range().focus();
    await press("ArrowRight");
    expect(heard.at(-1)).toBe(45);
    await press("ArrowLeft");
    await press("ArrowLeft");
    expect(heard.at(-1)).toBe(35);
    await press("PageUp");
    expect(heard.at(-1)).toBe(80); // 35 + 50, stopped at max
    await press("PageDown");
    expect(heard.at(-1)).toBe(30);
    await press("Home");
    expect(heard.at(-1)).toBe(0);
    await press("End");
    expect(heard.at(-1)).toBe(80);
    expect(range().getAttribute("aria-valuetext")).toBe("80 %");
  });

  it("passes native attributes to the range input", async () => {
    await mount(<Dim heard={[]} />);
    const element = document.querySelector('[data-testid="dim"]')!;
    expect(element).toBe(range());
    expect(element.getAttribute("aria-describedby")).toBe("why");
  });

  it("disabled: the input is disabled and the keys change nothing", async () => {
    const heard: number[] = [];
    await mount(
      <Slider
        label="Dim"
        value={40}
        onValueChange={(next) => heard.push(next)}
        min={0}
        max={80}
        disabled
      />,
    );
    expect(range().disabled).toBe(true);
    range().focus();
    await press("ArrowRight");
    expect(heard).toEqual([]);
  });

  it("onValueCommitted hears a finished change once", async () => {
    const committed: number[] = [];
    function Committing() {
      const [value, setValue] = useState(40);
      return (
        <Slider
          label="Dim"
          value={value}
          onValueChange={setValue}
          onValueCommitted={(next) => committed.push(next)}
          min={0}
          max={80}
          step={5}
        />
      );
    }
    await mount(<Committing />);
    range().focus();
    await press("ArrowRight");
    expect(committed).toEqual([45]);
  });
});
