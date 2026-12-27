// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

import { z } from "zod";

import {
  connectionErrorResponseSchema,
  dashboardSaveErrorResponseSchema,
  dataUsersSchema,
  storeTemplateDashboardErrorSchema,
  themeErrorResponseSchema,
} from "@netrics/contracts";

import { ApiError } from "@/lib/api";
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

describe("a key of several fields", () => {
  // The answer names the first key field and its value; the message says
  // the combination is shared, which is what the server found.
  const said = {
    en: "The key of Code and Label has the same values in more than one row (Code: “A-1”). Nothing was saved: give each row its own key, then save again.",
    de: "Der Schlüssel aus Code und Label hat in mehreren Zeilen dieselben Werte (Code: „A-1“). Nichts wurde gespeichert: Gib jeder Zeile einen eigenen Schlüssel und speichere dann erneut.",
  };
  for (const locale of ["en", "de"] as const)
    it(`says the combination is shared, ${locale}`, async () => {
      refuse(answers.shared);
      const both = table(2);
      both.definition.keyFields = ["code", "label"];
      await open(both, locale);
      await editCell(1, 1, "Changed");
      await click(locale === "en" ? save() : speichern());
      await settle(50);
      expect(hasText(said[locale])).toBe(true);
    });
});

describe("the previous web app", () => {
  // The previous web app's reading of an error, frozen as it was before
  // `value` existed: its data error schema (dataErrorResponseSchema at
  // the time) inside the error schema readError parsed with, the ApiError
  // it built, and the message its save picked, `errors.<dataErrorKey>`
  // (dataErrorKey and the code table it reads are unchanged since).
  const previousDataError = z.object({
    error: z.string().min(1),
    fieldId: z.string().min(1).max(240).optional(),
    nodeId: z.string().min(1).max(240).optional(),
    count: z.number().int().positive().optional(),
  });
  const previousDetailedError = themeErrorResponseSchema
    .extend(previousDataError.shape)
    .extend(storeTemplateDashboardErrorSchema.shape)
    .extend(dashboardSaveErrorResponseSchema.omit({ error: true }).shape)
    .extend({
      usedBy: dataUsersSchema.optional(),
      errorCode: connectionErrorResponseSchema.shape.errorCode,
    });
  function previousReadError(status: number, body: unknown): ApiError {
    try {
      const { error, ...details } = previousDetailedError.parse(body);
      return new ApiError(status, error, details);
    } catch {
      return new ApiError(status, "request_failed");
    }
  }
  const previousMessage = (status: number, body: unknown) => {
    const errors = dataEn.data.errors;
    return errors[
      dataErrorKey(previousReadError(status, body)) as keyof typeof errors
    ];
  };

  it("the previous web app's manual-table save shows the general error for the new codes", () => {
    const errors = dataEn.data.errors;
    const shared = previousMessage(answers.shared.status, answers.shared.body);
    // What it said for the store's identity conflict before (#1170).
    expect(shared).toBe(
      previousMessage(409, { error: "dataset_record_identity_conflict" }),
    );
    expect(shared).toBe(errors.cardinality);
    expect(previousMessage(answers.empty.status, answers.empty.body)).toBe(
      errors.invalid,
    );
    // The new `value` is dropped by its parser, never refused by it.
    expect(
      previousReadError(answers.shared.status, answers.shared.body).code,
    ).toBe("data_key_not_unique");
  });
});
