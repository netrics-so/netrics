import { afterEach, describe, expect, it } from "vitest";

import { THROWAWAY_DATABASE, throwawayOwnerUrl } from "./owner-db.ts";

const saved = { ...process.env };
afterEach(() => {
  process.env = { ...saved };
});
const use = (name: string) => {
  process.env.DATABASE_URL = `postgres://netrics_app:x@localhost:5432/${name}`;
  process.env.DATABASE_MIGRATION_URL = `postgres://netrics:x@localhost:5432/${name}`;
};

describe("throwawayOwnerUrl (#1241)", () => {
  it.each(["netrics_dev", "netrics_e2e", "netrics_test_ab12", "netrics_s3_c"])(
    "accepts %s",
    (name) => {
      use(name);
      expect(throwawayOwnerUrl()).toContain(`/${name}`);
    },
  );

  it.each(["netrics", "netrics_redesign_demo", "postgres", "netrics_devx"])(
    "refuses %s",
    (name) => {
      use(name);
      expect(() => throwawayOwnerUrl()).toThrow(/throwaway/);
      expect(THROWAWAY_DATABASE.test(name)).toBe(false);
    },
  );

  it("refuses two databases, as ownerUrl does", () => {
    use("netrics_dev");
    process.env.DATABASE_URL = "postgres://a:b@localhost/netrics_e2e";
    expect(() => throwawayOwnerUrl()).toThrow(/#1094/);
  });
});
