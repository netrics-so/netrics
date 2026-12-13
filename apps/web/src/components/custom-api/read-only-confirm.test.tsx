// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Locale } from "@netrics/domain";

import {
  readOnlyChallenge,
  runTest,
  type BuilderClient,
} from "./builder-actions";
import { ReadOnlyConfirm } from "./read-only-confirm";
import { D, DRAFT, TEST_RESPONSE, W } from "./test-fixtures";
import { CustomApiRequestError } from "@/lib/custom-api";
import {
  draftDefinitionOf,
  EMPTY_BODY,
  emptyBuilderState,
  type BuilderState,
} from "@/lib/custom-api-builder";
import { mountI18n } from "@/lib/i18n/test-render";
import { click } from "@/test/interact";
import { byRole, hasText } from "@/test/roles";
import { customApiDe } from "@/messages/custom-api/de";
import { customApiEn } from "@/messages/custom-api/en";

// ADR 0030 §2: a JSON-body POST test is sent only after its author
// confirmed exactly that request (review round 2 of #882).

const HASH = "a".repeat(64);

let mounted: { unmount(): Promise<void> } | null = null;
afterEach(async () => {
  await mounted?.unmount();
  mounted = null;
  document.body.innerHTML = "";
});

function jsonPost(): BuilderState {
  const state = emptyBuilderState("en", "UTC");
  return {
    ...state,
    stream: {
      ...state.stream,
      path: "/query",
      method: "POST",
      body: {
        ...EMPTY_BODY,
        kind: "json",
        json: JSON.stringify({ kind: "EventsQuery", limit: 10 }),
      },
    },
  };
}

describe("the read-only confirmation of a test", () => {
  it("reads the challenge from a refused test, nothing else", () => {
    expect(
      readOnlyChallenge(
        new CustomApiRequestError(
          400,
          "custom_api_read_only_unconfirmed",
          [],
          null,
          HASH,
        ),
      ),
    ).toBe(HASH);
    expect(
      readOnlyChallenge(new CustomApiRequestError(400, "invalid_request")),
    ).toBeNull();
    expect(readOnlyChallenge(new Error("x"))).toBeNull();
  });

  it("sends the test again with the confirmation", async () => {
    const testDraft = vi.fn(async () => ({
      ...TEST_RESPONSE,
      draft: DRAFT,
    }));
    const api = {
      testDraft,
      updateDraft: vi.fn(async () => DRAFT),
    } as unknown as BuilderClient;
    await runTest(api, W, D, jsonPost(), 1, {}, HASH);
    expect(testDraft).toHaveBeenCalledWith(
      W,
      D,
      expect.objectContaining({
        readOnlyConfirmation: HASH,
        definition: expect.objectContaining({
          stream: expect.objectContaining({
            request: expect.objectContaining({ method: "POST" }),
          }),
        }),
      }),
    );
  });

  it.each<Locale>(["en", "de"])(
    "shows the exact request and asks to confirm (%s)",
    async (locale) => {
      const c = (locale === "de" ? customApiDe : customApiEn).customApi.test
        .readOnly;
      const confirmed = vi.fn();
      const cancelled = vi.fn();
      mounted = await mountI18n(
        <ReadOnlyConfirm
          request={draftDefinitionOf(jsonPost()).stream.request}
          pending={false}
          onConfirm={confirmed}
          onCancel={cancelled}
        />,
        locale,
      );
      // Asked through the app's confirmation (plan Task 22): a dialog
      // named by the question, holding the exact request.
      const dialog = byRole("dialog", c.title);
      expect(hasText("POST /query", dialog)).toBe(true);
      expect(hasText('"kind": "EventsQuery"', dialog)).toBe(true);
      expect(byRole("checkbox", c.confirm, dialog)).toBeTruthy();
      // The send button waits for the confirmation.
      const send = byRole("button", c.send, dialog) as HTMLButtonElement;
      expect(send.disabled).toBe(true);
      await click(byRole("checkbox", c.confirm, dialog));
      expect(send.disabled).toBe(false);
      await click(send);
      expect(confirmed).toHaveBeenCalledTimes(1);
      expect(cancelled).not.toHaveBeenCalled();
    },
  );

  it("sends nothing when the question is cancelled", async () => {
    const c = customApiEn.customApi.test.readOnly;
    const confirmed = vi.fn();
    const cancelled = vi.fn();
    mounted = await mountI18n(
      <ReadOnlyConfirm
        request={draftDefinitionOf(jsonPost()).stream.request}
        pending={false}
        onConfirm={confirmed}
        onCancel={cancelled}
      />,
    );
    await click(byRole("button", c.cancel, byRole("dialog", c.title)));
    expect(cancelled).toHaveBeenCalledTimes(1);
    expect(confirmed).not.toHaveBeenCalled();
  });
});
