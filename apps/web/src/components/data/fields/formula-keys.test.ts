import { describe, expect, it } from "vitest";
import { formulaCompletions, type DataField } from "@netrics/domain";

import {
  formulaKeyAction,
  opensByItself,
  type FormulaKey,
} from "./formula-keys";

const fields: DataField[] = [
  { id: "revenue", name: "Revenue", type: "decimal", nullable: true },
];

// Moved with the helpers from formula-input.test.tsx (web UI redesign,
// stage 5, Task 16).
describe("formula input keys", () => {
  const key = (name: string, extra: Partial<FormulaKey> = {}): FormulaKey => ({
    key: name,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    isComposing: false,
    keyCode: 0,
    ...extra,
  });

  it("opens by itself for names, not for operators", () => {
    const opens = (text: string) =>
      opensByItself(formulaCompletions(text, text.length, fields), text.length);
    expect(opens("[Rev")).toBe(true);
    expect(opens("ROU")).toBe(true);
    // Tab and Enter after an operand keep their meaning.
    expect(opens("[Revenue] ")).toBe(false);
    expect(opens("[Revenue] + ")).toBe(false);
  });

  it("accepts only on plain Enter or Tab", () => {
    expect(formulaKeyAction(key("Enter"), true)).toBe("accept");
    expect(formulaKeyAction(key("Tab"), true)).toBe("accept");
    for (const modifier of ["shiftKey", "ctrlKey", "metaKey", "altKey"])
      for (const name of ["Enter", "Tab"])
        expect(
          formulaKeyAction(key(name, { [modifier]: true }), true),
          `${modifier} ${name}`,
        ).toBeNull();
    expect(formulaKeyAction(key("Enter"), false)).toBeNull();
    expect(formulaKeyAction(key("ArrowDown"), true)).toBe("next");
    expect(formulaKeyAction(key("ArrowUp"), true)).toBe("previous");
    expect(formulaKeyAction(key("Escape"), true)).toBe("close");
    expect(formulaKeyAction(key(" ", { ctrlKey: true }), false)).toBe("open");
  });

  it("ignores keys while an input method composes", () => {
    for (const extra of [{ isComposing: true }, { keyCode: 229 }]) {
      expect(formulaKeyAction(key("Enter", extra), true)).toBeNull();
      expect(formulaKeyAction(key("ArrowDown", extra), true)).toBeNull();
      expect(
        formulaKeyAction(key(" ", { ctrlKey: true, ...extra }), false),
      ).toBeNull();
    }
  });
});
