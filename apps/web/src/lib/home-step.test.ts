import { describe, expect, it } from "vitest";

import { homeStep } from "./home-step";

const A = { id: "11111111-1111-4111-8111-111111111111", name: "Acme" };
const B = { id: "22222222-2222-4222-8222-222222222222", name: "Beta" };
/** A confirmed account on an installation that asks for confirmation. */
const ME = {
  email: "robin@example.org",
  emailConfirmed: true,
  emailConfirmation: "required",
} as const;

describe("homeStep: the three jobs of /", () => {
  it("with workspaces and no ?new: on to the first one's Overview", () => {
    expect(
      homeStep({
        ...ME,
        workspaces: [A, B],
        query: {},
      }),
    ).toEqual({
      kind: "redirect",
      to: `/workspaces/${A.id}`,
    });
  });

  it("without a workspace: the form for the first one", () => {
    expect(
      homeStep({
        ...ME,
        workspaces: [],
        query: {},
      }),
    ).toEqual({
      kind: "name",
      again: false,
      back: null,
      oauth: null,
    });
  });

  it("with ?new and workspaces: the form for one more, back to the first", () => {
    for (const value of ["1", "", "0"]) {
      expect(
        homeStep({
          ...ME,
          workspaces: [A, B],
          query: { new: value },
        }),
      ).toEqual({
        kind: "name",
        again: true,
        back: A,
        oauth: null,
      });
    }
  });

  it("with ?new and no workspace: the first one's form", () => {
    expect(
      homeStep({
        ...ME,
        workspaces: [],
        query: { new: "1" },
      }),
    ).toEqual({
      kind: "name",
      again: false,
      back: null,
      oauth: null,
    });
  });
});

describe("homeStep: ?oauth=", () => {
  it("?oauth= is carried on the redirect and kept for the Banner without a workspace", () => {
    expect(
      homeStep({
        ...ME,
        workspaces: [A],
        query: { oauth: "invalid_state" },
      }),
    ).toEqual({
      kind: "redirect",
      to: `/workspaces/${A.id}?oauth=invalid_state`,
    });
    expect(
      homeStep({
        ...ME,
        workspaces: [],
        query: { oauth: "failed" },
      }),
    ).toEqual({
      kind: "name",
      again: false,
      back: null,
      oauth: "failed",
    });
  });

  it("every refused outcome is 'failed' on the form; connected and reauthorized are 'connected'", () => {
    for (const outcome of [
      "denied",
      "invalid_state",
      "forbidden",
      "scope_missing",
      "account_mismatch",
      "failed",
    ])
      expect(
        homeStep({
          ...ME,
          workspaces: [],
          query: { oauth: outcome },
        }),
      ).toMatchObject({ oauth: "failed" });
    for (const outcome of ["connected", "reauthorized"])
      expect(
        homeStep({
          ...ME,
          workspaces: [],
          query: { oauth: outcome },
        }),
      ).toMatchObject({ oauth: "connected" });
  });

  it("arrays and unknown values: the first of an array, an unknown one dropped", () => {
    expect(
      homeStep({
        ...ME,
        workspaces: [A],
        query: { oauth: ["denied", "connected"] },
      }),
    ).toEqual({ kind: "redirect", to: `/workspaces/${A.id}?oauth=denied` });
    for (const oauth of ["nope", "", "https://evil.example", ["x", "denied"]])
      expect(
        homeStep({
          ...ME,
          workspaces: [A],
          query: { oauth },
        }),
      ).toEqual({
        kind: "redirect",
        to: `/workspaces/${A.id}`,
      });
    expect(
      homeStep({
        ...ME,
        workspaces: [],
        query: { oauth: "<script>" },
      }),
    ).toMatchObject({ oauth: null });
    expect(
      homeStep({
        ...ME,
        workspaces: [A, B],
        query: { new: ["1", "2"] },
      }),
    ).toMatchObject({ kind: "name", again: true });
  });

  it("no query value is ever a target: only the person's own first workspace", () => {
    const step = homeStep({
      ...ME,
      workspaces: [A],
      query: { next: "//evil.example", workspace: B.id, to: B.id },
    });
    expect(step).toEqual({ kind: "redirect", to: `/workspaces/${A.id}` });
  });
});

describe("homeStep: confirm your address", () => {
  const unconfirmed = { ...ME, emailConfirmed: false } as const;

  it('an unconfirmed account on an installation that requires confirmation gets "confirm", also with ?new', () => {
    for (const query of [{}, { new: "1" }, { new: "" }, { oauth: "failed" }])
      expect(homeStep({ ...unconfirmed, workspaces: [], query })).toEqual({
        kind: "confirm",
        email: ME.email,
      });
    // With workspaces (mail turned on later) and ?new: the step as well.
    expect(
      homeStep({ ...unconfirmed, workspaces: [A], query: { new: "1" } }),
    ).toEqual({ kind: "confirm", email: ME.email });
  });

  it('the same account with emailConfirmation "off" gets "name"', () => {
    expect(
      homeStep({
        ...unconfirmed,
        emailConfirmation: "off",
        workspaces: [],
        query: {},
      }),
    ).toEqual({ kind: "name", again: false, back: null, oauth: null });
    expect(
      homeStep({
        ...unconfirmed,
        emailConfirmation: "off",
        workspaces: [A],
        query: { new: "1" },
      }),
    ).toMatchObject({ kind: "name", again: true });
  });

  it('a confirmed account never gets "confirm"', () => {
    for (const emailConfirmation of ["required", "off"] as const)
      for (const query of [{}, { new: "1" }])
        expect(
          homeStep({ ...ME, emailConfirmation, workspaces: [], query }).kind,
        ).toBe("name");
  });

  it("an account with a workspace is redirected whatever its flag", () => {
    for (const emailConfirmed of [true, false])
      for (const emailConfirmation of ["required", "off"] as const)
        expect(
          homeStep({
            email: ME.email,
            emailConfirmed,
            emailConfirmation,
            workspaces: [A, B],
            query: {},
          }),
        ).toEqual({ kind: "redirect", to: `/workspaces/${A.id}` });
  });
});
