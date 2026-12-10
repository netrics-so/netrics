import { describe, expect, it } from "vitest";

import {
  editorFromQuery,
  editorHref,
  sectionFromQuery,
  type EditorParam,
} from "./editor-param";

const W = "00000000-0000-4000-8000-0000000000aa";
const M = "00000000-0000-4000-8000-0000000000b1";
const P = "00000000-0000-4000-8000-0000000000c1";
const query = (text: string) => new URLSearchParams(text);

describe("editorFromQuery", () => {
  it("reads each kind with an id", () => {
    expect(editorFromQuery(query(`model=${M}`))).toEqual({
      kind: "model",
      id: M,
    });
    expect(editorFromQuery(query(`preparation=${P}`))).toEqual({
      kind: "preparation",
      id: P,
    });
    expect(editorFromQuery(query("reference=manual%3Aapps"))).toEqual({
      kind: "reference",
      id: "manual:apps",
    });
  });

  it("reads new, and a new preparation's source", () => {
    expect(editorFromQuery(query("model=new"))).toEqual({
      kind: "model",
      id: "new",
    });
    expect(editorFromQuery(query("reference=new"))).toEqual({
      kind: "reference",
      id: "new",
    });
    expect(editorFromQuery(query("preparation=new&source=sales"))).toEqual({
      kind: "preparation",
      id: "new",
      sourceId: "sales",
    });
    // A source qualifies a new preparation only.
    expect(editorFromQuery(query(`preparation=${P}&source=sales`))).toEqual({
      kind: "preparation",
      id: P,
    });
    expect(editorFromQuery(query("preparation=new&source="))).toEqual({
      kind: "preparation",
      id: "new",
    });
  });

  it("is null without a parameter, and an empty value counts as missing", () => {
    expect(editorFromQuery(query(""))).toBeNull();
    expect(editorFromQuery(query("section=models&q=x"))).toBeNull();
    expect(editorFromQuery(query("model="))).toBeNull();
    expect(editorFromQuery(query("model=%20%20"))).toBeNull();
    expect(editorFromQuery(query(`model=&preparation=${P}`))).toEqual({
      kind: "preparation",
      id: P,
    });
  });

  it("takes the first present of model, preparation, reference", () => {
    expect(
      editorFromQuery(query(`preparation=${P}&model=${M}&reference=r`)),
    ).toEqual({ kind: "model", id: M });
    expect(editorFromQuery(query(`reference=r&preparation=${P}`))).toEqual({
      kind: "preparation",
      id: P,
    });
    // A repeated parameter: its first value.
    expect(editorFromQuery(query(`model=${M}&model=new`))).toEqual({
      kind: "model",
      id: M,
    });
  });

  it("keeps a garbage id as it is, for the page to say it is not there", () => {
    expect(editorFromQuery(query("model=..%2F..%2Fx"))).toEqual({
      kind: "model",
      id: "../../x",
    });
    // Lowercases a UUID, so the lists find it.
    expect(editorFromQuery(query(`model=${M.toUpperCase()}`))).toEqual({
      kind: "model",
      id: M,
    });
    // "NEW" is an id like any other, not a new item.
    expect(editorFromQuery(query("model=NEW"))).toEqual({
      kind: "model",
      id: "NEW",
    });
    // Longer than any id: missing.
    expect(editorFromQuery(query(`model=${"x".repeat(241)}`))).toBeNull();
  });
});

describe("sectionFromQuery", () => {
  it("reads the list, datasets by default and for anything unknown", () => {
    expect(sectionFromQuery(query(""))).toBe("datasets");
    expect(sectionFromQuery(query("section=models"))).toBe("models");
    expect(sectionFromQuery(query("section=preparations"))).toBe(
      "preparations",
    );
    expect(sectionFromQuery(query("section=Models"))).toBe("datasets");
    expect(sectionFromQuery(query("section="))).toBe("datasets");
    expect(sectionFromQuery(query("section=widgets"))).toBe("datasets");
  });
});

describe("editorHref", () => {
  const base = `/workspaces/${W}/data`;

  it("writes the list's own URL without an editor", () => {
    expect(editorHref(W, null, "datasets")).toBe(base);
    expect(editorHref(W, null, "models")).toBe(`${base}?section=models`);
  });

  it("writes the editor and its list", () => {
    expect(editorHref(W, { kind: "model", id: M }, "models")).toBe(
      `${base}?section=models&model=${M}`,
    );
    expect(
      editorHref(
        W,
        { kind: "preparation", id: "new", sourceId: "manual:sales eu" },
        "datasets",
      ),
    ).toBe(`${base}?preparation=new&source=manual%3Asales+eu`);
    expect(editorHref(W, { kind: "reference", id: "new" }, "datasets")).toBe(
      `${base}?reference=new`,
    );
  });

  it.each<[EditorParam, "datasets" | "preparations" | "models"]>([
    [null, "preparations"],
    [{ kind: "model", id: "new" }, "models"],
    [{ kind: "model", id: M }, "datasets"],
    [{ kind: "preparation", id: P }, "preparations"],
    [{ kind: "preparation", id: "new", sourceId: "a&b=c?d" }, "datasets"],
    [{ kind: "reference", id: "manual:x y/z" }, "datasets"],
  ])("round-trips %j in %s", (editor, section) => {
    const href = editorHref(W, editor, section);
    const parsed = query(href.split("?")[1] ?? "");
    expect(editorFromQuery(parsed)).toEqual(editor);
    expect(sectionFromQuery(parsed)).toBe(section);
  });
});
