// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { focusables } from "./focusable";

describe("focusables", () => {
  it("lists what the keyboard reaches, in order, without hidden inputs", () => {
    const root = document.createElement("div");
    root.innerHTML = `
      <input type="radio" aria-hidden="true" tabindex="-1" name="hidden" />
      <input type="hidden" name="token" />
      <button type="button" disabled>Off</button>
      <a>No link</a>
      <span tabindex="-1">Script only</span>
      <span aria-hidden="true" tabindex="0">Decor</span>
      <button type="button" id="first">On</button>
      <a href="#x" id="second">Link</a>
      <div role="radio" tabindex="0" id="third">Radio</div>
      <textarea id="fourth"></textarea>
    `;
    expect(focusables(root).map((element) => element.id)).toEqual([
      "first",
      "second",
      "third",
      "fourth",
    ]);
    expect(focusables(null)).toEqual([]);
  });
});
