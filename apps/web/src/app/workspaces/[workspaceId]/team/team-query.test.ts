import { describe, expect, it } from "vitest";

import { parseTeamQuery, searchRecord, teamQueryParams } from "./team-query";

describe("parseTeamQuery", () => {
  it("{} is the plain list", () => {
    expect(parseTeamQuery({})).toEqual({
      q: "",
      member: null,
      invite: false,
    });
  });

  it("takes the first of repeated values", () => {
    expect(
      parseTeamQuery({ q: ["dana", "kim"], member: ["a", "b"], invite: ["1"] }),
    ).toEqual({ q: "dana", member: "a", invite: true });
    expect(
      parseTeamQuery(
        searchRecord(new URLSearchParams("q=x&q=y&member=m&invite=0")),
      ),
    ).toEqual({ q: "x", member: "m", invite: false });
  });

  it("invite only for 1", () => {
    expect(parseTeamQuery({ invite: "0" }).invite).toBe(false);
    expect(parseTeamQuery({ invite: "true" }).invite).toBe(false);
    expect(parseTeamQuery({ invite: "" }).invite).toBe(false);
    expect(parseTeamQuery({ invite: "1" }).invite).toBe(true);
  });

  it("member= empty is no member", () => {
    expect(parseTeamQuery({ member: "" }).member).toBeNull();
    expect(parseTeamQuery({ member: "  " }).member).toBeNull();
    expect(parseTeamQuery({ member: [] }).member).toBeNull();
  });

  it("writes an empty search as no parameter", () => {
    expect(teamQueryParams({ q: "" })).toEqual({ q: null });
    expect(teamQueryParams({ q: "  " })).toEqual({ q: null });
    expect(teamQueryParams({ q: "dana" })).toEqual({ q: "dana" });
  });
});
