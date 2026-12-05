import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { pendingEdits } from "@/lib/studio-pending";

import {
  ConfirmDialog,
  answerSlot,
  typedNameMatches,
  type Question,
} from "./confirm-dialog";

const question: Question = {
  title: "Delete dashboard “Sales”?",
  confirm: "Delete",
  cancel: "Cancel",
};

function render(value: Question) {
  return renderToStaticMarkup(
    <ConfirmDialog question={value} onConfirm={() => {}} onCancel={() => {}} />,
  );
}

// The app's own confirmation (#798), in place of window.confirm.
describe("ConfirmDialog", () => {
  it("is a dialog named by its title, with both answers", () => {
    const html = render(question);
    const titleId = /<h2 id="([^"]+)">Delete dashboard “Sales”\?<\/h2>/.exec(
      html,
    )?.[1];
    expect(titleId).toBeTruthy();
    expect(html).toMatch(
      new RegExp(`^<dialog[^>]*aria-labelledby="${titleId}"`),
    );
    expect(html).not.toContain("aria-describedby");
    expect(html).toContain('<button type="button" class="primary">Delete');
    expect(html).toContain('<button type="button">Cancel</button>');
    // No form of its own: it may be rendered inside one.
    expect(html).not.toContain("<form");
  });

  it("describes itself with the text when there is one", () => {
    const html = render({ ...question, text: "Its slides go with it." });
    const textId = /<p id="([^"]+)">Its slides go with it\.<\/p>/.exec(
      html,
    )?.[1];
    expect(textId).toBeTruthy();
    expect(html).toContain(`aria-describedby="${textId}"`);
  });

  it("marks a destructive answer as dangerous, not as the primary action", () => {
    const html = render({ ...question, destructive: true });
    expect(html).toContain('<button type="button" class="danger">Delete');
    expect(html).not.toContain('class="primary"');
  });

  it("keeps confirm disabled until the name is typed", () => {
    const html = render({
      ...question,
      destructive: true,
      typeToConfirm: { expected: "Acme", label: "Type “Acme” to confirm" },
    });
    const inputId = /<label for="([^"]+)">Type “Acme” to confirm<\/label>/.exec(
      html,
    )?.[1];
    expect(inputId).toBeTruthy();
    expect(html).toContain(`<input id="${inputId}" type="text"`);
    expect(html).toMatch(
      /<button type="button" class="danger" disabled="">Delete<\/button>/,
    );
    // Cancel stays available.
    expect(html).toContain('<button type="button">Cancel</button>');
  });
});

describe("typedNameMatches", () => {
  it.each([
    ["Acme", "Acme", true],
    ["  Acme ", "Acme", true],
    ["Acme", " Acme ", true],
    ["acme", "Acme", false],
    ["Acm", "Acme", false],
    ["Acme Inc", "Acme", false],
    ["", "Acme", false],
    // Nothing to type never confirms.
    ["", "", false],
    [" ", " ", false],
  ])("%j for %j is %s", (typed, expected, matches) => {
    expect(typedNameMatches(typed, expected)).toBe(matches);
  });
});

describe("the answer a question owes (#1022)", () => {
  const asked = (slot: ReturnType<typeof answerSlot>) =>
    new Promise<boolean>((resolve) => slot.open(resolve));

  it("answers an open question with no when its owner goes", async () => {
    const slot = answerSlot();
    const pending = pendingEdits();
    // A rows check waiting for the question counts as a pending edit…
    const question = pending.track(asked(slot));
    expect(pending.count).toBe(1);
    // …until the dialog's owner unmounts: then it is a "no", not forever.
    slot.cancel();
    expect(await question).toBe(false);
    expect(pending.count).toBe(0);
  });

  it("answers the first of two questions with no, the second as answered", async () => {
    const slot = answerSlot();
    let token = 0;
    const first = asked(slot);
    const second = new Promise<boolean>(
      (resolve) => (token = slot.open(resolve)),
    );
    expect(await first).toBe(false);
    expect(slot.answer(token, true)).toBe(true);
    expect(await second).toBe(true);
    // Answered once: a later cancel or answer changes nothing.
    slot.cancel();
    expect(slot.answer(token, false)).toBe(false);
  });

  it("lets a stale dialog neither answer nor close the newer question", async () => {
    const slot = answerSlot();
    let a = 0;
    let b = 0;
    let bAnswer: boolean | undefined;
    const first = new Promise<boolean>((resolve) => (a = slot.open(resolve)));
    const second = new Promise<boolean>((resolve) => (b = slot.open(resolve)));
    void second.then((confirmed) => (bAnswer = confirmed));
    // A's confirm, clicked while A is still on screen: no answer for B.
    expect(slot.answer(a, true)).toBe(false);
    expect(await first).toBe(false);
    await Promise.resolve();
    expect(bAnswer).toBeUndefined();
    // B is still open: its own dialog answers it.
    expect(slot.answer(b, true)).toBe(true);
    expect(await second).toBe(true);
  });
});
