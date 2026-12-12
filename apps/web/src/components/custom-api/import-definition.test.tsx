// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Locale } from "@netrics/domain";

import { CustomApiRequestError } from "@/lib/custom-api";
import { mountI18n } from "@/lib/i18n/test-render";
import { customApiDe } from "@/messages/custom-api/de";
import { customApiEn } from "@/messages/custom-api/en";
import { click, settle, typeInto } from "@/test/interact";
import {
  accessibleDescription,
  allByRole,
  byLabel,
  byRole,
  hasText,
} from "@/test/roles";

import {
  checkImportText,
  ImportDefinition,
  importFlow,
  importProblems,
  importSendsJsonBodies,
  readImportFile,
} from "./import-definition";
import { D, W } from "./test-fixtures";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: () => {}, replace: () => {} }),
}));

// Import of an exported custom API (#808, plan Task 20).

const en = customApiEn.customApi.import;
const FILE = {
  format: "netrics.custom-api-definition",
  schemaVersion: 3,
  exportedAt: "2026-11-21T00:00:00.000Z",
  definition: { name: "Shop API", streams: [] },
};
const JSON_BODY_FILE = {
  ...FILE,
  definition: {
    streams: [{ request: { method: "POST", body: { kind: "json" } } }],
  },
};

let unmount: (() => Promise<void>) | null = null;
afterEach(async () => {
  await unmount?.();
  unmount = null;
  push.mockClear();
});

async function mount(
  importDefinition: (...args: unknown[]) => Promise<unknown>,
  locale: Locale = "en",
) {
  ({ unmount } = await mountI18n(
    <ImportDefinition
      workspaceId={W}
      projects={[]}
      open
      onClose={() => {}}
      client={{ importDefinition } as never}
    />,
    locale,
  ));
  for (let i = 0; i < 20 && !document.querySelector('[role="dialog"]'); i++)
    await settle();
}

const definitionField = () => byLabel(en.file) as HTMLTextAreaElement;
const importButton = () => byRole("button", en.button);

describe("checking before sending", () => {
  it("reads only JSON files of at most 512 KB", () => {
    expect(readImportFile('{"a":1}', 7)).toEqual({ ok: true, file: { a: 1 } });
    expect(readImportFile("nope", 4)).toEqual({ ok: false, error: "notJson" });
    expect(readImportFile("{}", 512 * 1024 + 1)).toEqual({
      ok: false,
      error: "tooLarge",
    });
  });

  it("refuses empty text, JSON that is no export, and takes an export", () => {
    expect(checkImportText("  ")).toEqual({ ok: false, error: "missing" });
    expect(checkImportText('{"a":1}')).toEqual({
      ok: false,
      error: "notExport",
    });
    expect(checkImportText(JSON.stringify(FILE))).toEqual({
      ok: true,
      file: FILE,
    });
  });

  it("knows a definition that sends JSON bodies (ADR 0030)", () => {
    expect(importSendsJsonBodies(JSON_BODY_FILE)).toBe(true);
    expect(
      importSendsJsonBodies({
        definition: {
          streams: [{ request: { method: "POST", body: { kind: "graphql" } } }],
        },
      }),
    ).toBe(false);
    expect(importSendsJsonBodies(null)).toBe(false);
  });
});

describe("importFlow", () => {
  it("sends the trimmed name and the confirmation, and returns the new id", async () => {
    const importDefinition = vi.fn(async () => ({ definition: { id: D } }));
    await expect(
      importFlow({ importDefinition } as never, W, {
        file: FILE,
        name: "  Mine ",
        projectId: null,
        readOnlyConfirmed: true,
      }),
    ).resolves.toEqual({ ok: true, definitionId: D });
    expect(importDefinition).toHaveBeenCalledWith(W, {
      file: FILE,
      name: "Mine",
      projectId: null,
      readOnlyConfirmed: true,
    });
  });

  it("places a refusal: issues at the definition, the confirmation at its box, the rest in the banner", () => {
    const text = (_: "invalid", values: { issues: string }) =>
      `invalid: ${values.issues}`;
    expect(
      importProblems(
        {
          cause: null,
          issues: [{ path: "definition.name", code: "x", message: "Missing" }],
        },
        "en",
        text,
      ),
    ).toEqual({ definition: "invalid: definition.name: Missing" });
    expect(
      importProblems(
        {
          cause: new CustomApiRequestError(
            400,
            "custom_api_import_read_only_unconfirmed",
          ),
          issues: [],
        },
        "en",
        text,
      ),
    ).toHaveProperty("readOnly");
    expect(
      importProblems(
        { cause: new CustomApiRequestError(500, "request_failed"), issues: [] },
        "en",
        text,
      ),
    ).toHaveProperty("banner");
  });
});

describe("the import flyout", () => {
  it("has one primary action and says at the field what is wrong before anything is sent", async () => {
    const importDefinition = vi.fn();
    await mount(importDefinition);
    const flyout = byRole("dialog", en.title);
    expect(
      allByRole("button", undefined, flyout).filter(
        (button) => button.getAttribute("data-variant") === "primary",
      ),
    ).toHaveLength(1);
    await click(importButton());
    expect(definitionField().getAttribute("aria-invalid")).toBe("true");
    expect(accessibleDescription(definitionField())).toContain(en.missing);
    await typeInto(definitionField(), "not json");
    await click(importButton());
    expect(accessibleDescription(definitionField())).toContain(en.notJson);
    expect(importDefinition).not.toHaveBeenCalled();
  });

  it("shows the server's refusal at the field, keeps what was typed, and opens the new one on success", async () => {
    const importDefinition = vi
      .fn()
      .mockRejectedValueOnce(
        new CustomApiRequestError(400, "custom_api_import_invalid", [
          {
            path: "definition.variables.0.id",
            code: "variable_reserved",
            message: "A secret variable can't use a credential name",
          },
        ]),
      )
      .mockResolvedValueOnce({ definition: { id: D } });
    await mount(importDefinition);
    const text = JSON.stringify(FILE);
    await typeInto(definitionField(), text);
    await typeInto(byLabel(/^Name/), "Shop copy");
    await click(importButton());
    expect(accessibleDescription(definitionField())).toContain(
      "definition.variables.0.id: A secret variable can't use a credential name",
    );
    expect(definitionField().value).toBe(text);
    expect((byLabel(/^Name/) as HTMLInputElement).value).toBe("Shop copy");
    await click(importButton());
    expect(importDefinition).toHaveBeenCalledTimes(2);
    expect(push).toHaveBeenCalledWith(`/workspaces/${W}/custom-apis/${D}`);
  });

  it("asks the importer to confirm JSON bodies, at the box, before sending", async () => {
    const importDefinition = vi.fn(async () => ({ definition: { id: D } }));
    await mount(importDefinition);
    await typeInto(definitionField(), JSON.stringify(JSON_BODY_FILE));
    const box = byRole("checkbox", en.readOnlyConfirm);
    await click(importButton());
    expect(hasText(en.readOnlyMissing)).toBe(true);
    expect(importDefinition).not.toHaveBeenCalled();
    await click(box);
    await click(importButton());
    expect(importDefinition).toHaveBeenCalledWith(
      W,
      expect.objectContaining({ readOnlyConfirmed: true }),
    );
  });

  it("speaks German", async () => {
    await mount(vi.fn(), "de");
    const de = customApiDe.customApi.import;
    expect(byRole("dialog", de.title)).not.toBeNull();
    expect(byLabel(de.file)).not.toBeNull();
    expect(byRole("button", de.chooseFile)).not.toBeNull();
  });
});
