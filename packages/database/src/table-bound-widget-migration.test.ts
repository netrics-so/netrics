import postgres from "postgres";
import { beforeAll, describe, expect, it, vi } from "vitest";

import {
  createTestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
  type TestDatabase,
} from "./test-db.js";

// Migration 0103 (#947, ADR 0032) on data in the previous shape (0102):
// measure and latest-items widgets keep everything they had. Afterwards a
// measure widget names a model or, with a binding that names a table, no
// model; never both, never neither.

const LAST_BEFORE = "0102_device_sibling_refresh_tokens";

let testDb: TestDatabase;
let adminUrl: string;

beforeAll(async () => {
  testDb = await createTestDatabase({ upTo: LAST_BEFORE });
  adminUrl = testDb.adminUrl;
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

// The test applies the remaining migrations.
vi.setConfig({ testTimeout: TEST_DATABASE_SETUP_TIMEOUT_MS });

describe("migration 0103 on dashboard widgets", () => {
  it("keeps every widget and lets a measure widget bind a table without a model", async () => {
    const owner = postgres(adminUrl, { max: 1, onnotice: () => undefined });
    try {
      const [workspace] = await owner`
        insert into workspaces (name) values ('W') returning id`;
      const workspaceId = workspace!.id as string;
      const [model] = await owner`
        insert into data_models (workspace_id, name, definition)
        values (${workspaceId}, 'Own', '{}'::jsonb) returning id`;
      const modelId = model!.id as string;
      const [dashboard] = await owner`
        insert into dashboards (workspace_id, name)
        values (${workspaceId}, 'D') returning id`;
      const dashboardId = dashboard!.id as string;
      const [slide] = await owner`
        insert into dashboard_slides (dashboard_id, workspace_id, position)
        values (${dashboardId}, ${workspaceId}, 0) returning id`;
      const slideId = slide!.id as string;
      const measure = {
        modelId,
        measureIds: ["revenue"],
        groupBy: [],
        exclusions: [],
      };
      const items = {
        modelId,
        imageDimensionId: "image",
        titleDimensionId: "title",
        timeDimensionId: "time",
        exclusions: [],
      };
      await owner`
        insert into dashboard_widgets (slide_id, dashboard_id, workspace_id,
          type, x, y, w, h, model_id, model_binding)
        values (${slideId}, ${dashboardId}, ${workspaceId}, 'measure', 0, 0,
          3, 3, ${modelId}, ${owner.json(measure)}),
          (${slideId}, ${dashboardId}, ${workspaceId}, 'items', 3, 0,
          3, 3, ${modelId}, ${owner.json(items)})`;
      const widgets = () => owner`
        select * from dashboard_widgets order by x`;
      const before = await widgets();

      await testDb.migrate();

      expect(await widgets()).toEqual(before);
      const table = {
        table: { ref: "00000000-0000-4000-8000-0000000000a1" },
        values: [{ op: "sum", fieldId: "amount" }],
        groupBy: [],
        exclusions: [],
      };
      // A measure widget binds a table, without a model…
      await owner`
        update dashboard_widgets
        set model_id = null, model_binding = ${owner.json(table)}
        where type = 'measure'`;
      // …or a model again.
      await owner`
        update dashboard_widgets
        set model_id = ${modelId}, model_binding = ${owner.json(measure)}
        where type = 'measure'`;
      // Never a table binding with a model, a model binding without one,
      // or no binding.
      await expect(
        owner`update dashboard_widgets set model_binding = ${owner.json(table)}
          where type = 'measure'`,
      ).rejects.toThrow(/dashboard_widgets_model_valid/);
      await expect(
        owner`update dashboard_widgets set model_id = null
          where type = 'measure'`,
      ).rejects.toThrow(/dashboard_widgets_model_valid/);
      await expect(
        owner`update dashboard_widgets set model_id = null, model_binding = null
          where type = 'measure'`,
      ).rejects.toThrow(/dashboard_widgets_model_valid/);
      // Latest-items widgets still need their model.
      await expect(
        owner`update dashboard_widgets
          set model_id = null, model_binding = ${owner.json(table)}
          where type = 'items'`,
      ).rejects.toThrow(/dashboard_widgets_model_valid/);
    } finally {
      await owner.end({ timeout: 5 });
    }
  });
});
