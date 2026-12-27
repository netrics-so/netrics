// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

import { readError } from "@/lib/api";
import { dataErrorKey } from "@/lib/data-editing";
import { dataEn } from "@/messages/data/en";
import { click, settle } from "@/test/interact";
import { hasText } from "@/test/roles";

import {
  editCell,
  open,
  referenceEditorHooks,
  save,
  speichern,
  table,
} from "./reference-test-kit";

// The API refuses a manual table's empty or shared key (#1170): the
// editor says which key field and value, in the reader's language. Its own
// checks stop both before sending; these answers come when the table on
// the server differs from what the editor checked, or from another client.

referenceEditorHooks();

const answers = {
  shared: {
    status: 409,
    body: { error: "data_key_not_unique", fieldId: "code", value: "A-1" },
  },
  empty: { status: 400, body: { error: "data_key_invalid", fieldId: "code" } },
};

function refuse(answer: (typeof answers)[keyof typeof answers]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(JSON.stringify(answer.body), {
          status: answer.status,
          headers: { "content-type": "application/json" },
        }),
    ),
  );
}

describe("a key the API refuses: both errors show in the reader's language", () => {
  const said = {
    en: {
      shared:
        "Code: “A-1” is the key of more than one row. Nothing was saved: give each row its own key, then save again.",
      empty:
        "Code: a row has an empty key. Nothing was saved: enter a key in every row, then save again.",
    },
    de: {
      shared:
        "Code: „A-1“ ist der Schlüssel mehrerer Zeilen. Nichts wurde gespeichert: Gib jeder Zeile einen eigenen Schlüssel und speichere dann erneut.",
      empty:
        "Code: Eine Zeile hat einen leeren Schlüssel. Nichts wurde gespeichert: Gib jeder Zeile einen Schlüssel und speichere dann erneut.",
    },
  };
  for (const locale of ["en", "de"] as const)
    for (const kind of ["shared", "empty"] as const)
      it(`${kind} key, ${locale}`, async () => {
        refuse(answers[kind]);
        await open(table(2), locale);
        await editCell(1, 1, "Changed");
        await click(locale === "en" ? save() : speichern());
        await settle(50);
        expect(hasText(said[locale][kind])).toBe(true);
      });
});

describe("the previous web app", () => {
  // Its save failure reads `errors.<dataErrorKey>`, the path this app still
  // takes for every other code: the new answers parse and land on a general
  // message of the data area, never on nothing or a crash.
  it("the previous web app's manual-table save shows the general error for the new codes", async () => {
    const errors = dataEn.data.errors;
    const keyOf = async (answer: (typeof answers)[keyof typeof answers]) =>
      dataErrorKey(
        await readError(
          new Response(JSON.stringify(answer.body), {
            status: answer.status,
          }),
        ),
      );
    // As it said for the store's identity conflict before (#1170).
    expect(await keyOf(answers.shared)).toBe(
      dataErrorKey(
        await readError(
          new Response(
            JSON.stringify({ error: "dataset_record_identity_conflict" }),
            { status: 409 },
          ),
        ),
      ),
    );
    expect(errors[(await keyOf(answers.shared)) as keyof typeof errors]).toBe(
      errors.cardinality,
    );
    expect(errors[(await keyOf(answers.empty)) as keyof typeof errors]).toBe(
      errors.invalid,
    );
  });
});
