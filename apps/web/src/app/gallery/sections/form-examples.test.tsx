// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { mountI18n } from "@/lib/i18n/test-render";
import { galleryDe } from "@/messages/gallery/de";
import { galleryEn } from "@/messages/gallery/en";

import { FieldStates } from "./form-examples";

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

describe("the form section's field states", () => {
  it.each([
    ["en", galleryEn.gallery.form.note, /^(\d+)\/(\d+) characters$/],
    ["de", galleryDe.gallery.form.note, /^(\d+)\/(\d+) Zeichen$/],
  ] as const)(
    "%s: the count beside the error is the note's own length, over its limit",
    async (locale, label, count) => {
      ({ unmount } = await mountI18n(<FieldStates />, locale));
      const note = [...document.querySelectorAll("textarea")].find(
        (field) =>
          document.querySelector(`label[for="${field.id}"]`)?.textContent ===
          label,
      )!;
      const description = [
        ...(note.getAttribute("aria-describedby") ?? "").split(" "),
      ]
        .map((id) => document.getElementById(id)?.textContent ?? "")
        .find((text) => count.test(text))!;
      const [, shown, max] = description.match(count)!;
      expect(Number(shown)).toBe(note.value.length);
      expect(Number(shown)).toBeGreaterThan(Number(max));
    },
  );
});
