import { afterEach, describe, expect, it, vi } from "vitest";

import { ownerUrl } from "./e2e/support/owner-db.ts";

// The e2e seed helpers' one database resolver (#1094): no default, and
// never a database other than the servers'.

afterEach(() => {
  vi.unstubAllEnvs();
});

const OWN = "postgres://netrics:netrics@localhost:5433/netrics_mine";
const APP = "postgres://netrics_app:netrics_app@localhost:5433/netrics_mine";

describe("ownerUrl", () => {
  it("answers DATABASE_MIGRATION_URL when it names the servers' database", () => {
    vi.stubEnv("DATABASE_MIGRATION_URL", OWN);
    vi.stubEnv("DATABASE_URL", APP);
    expect(ownerUrl()).toBe(OWN);
  });

  it("throws without DATABASE_MIGRATION_URL, never falling back", () => {
    vi.stubEnv("DATABASE_MIGRATION_URL", "");
    vi.stubEnv("DATABASE_URL", APP);
    expect(() => ownerUrl()).toThrow(/DATABASE_MIGRATION_URL/);
  });

  it("throws without DATABASE_URL", () => {
    vi.stubEnv("DATABASE_MIGRATION_URL", OWN);
    vi.stubEnv("DATABASE_URL", "");
    expect(() => ownerUrl()).toThrow(/DATABASE_URL/);
  });

  it("throws when the two name different databases", () => {
    vi.stubEnv("DATABASE_MIGRATION_URL", OWN);
    vi.stubEnv(
      "DATABASE_URL",
      "postgres://netrics_app:netrics_app@localhost:5433/netrics",
    );
    expect(() => ownerUrl()).toThrow(
      /"netrics_mine" but DATABASE_URL "netrics"/,
    );
  });
});
