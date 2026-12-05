import postgres from "postgres";
import { beforeAll, describe, expect, it, vi } from "vitest";

import {
  createTestDatabase,
  TEST_DATABASE_SETUP_TIMEOUT_MS,
  type TestDatabase,
} from "./test-db.js";

// Migration 0105 (#948, ADR 0032 §7) on data in the previous shape (0104):
// every widget keeps what it had, table-bound measure widgets included.
// Afterwards a rows widget names a model or, with a binding whose source
// names a table, no model; never both, never neither.

const LAST_BEFORE = "0104_connection_sync_interval";

let testDb: TestDatabase;
let adminUrl: string;

beforeAll(async () => {
  testDb = await createTestDatabase({ upTo: LAST_BEFORE });
  adminUrl = testDb.adminUrl;
}, TEST_DATABASE_SETUP_TIMEOUT_MS);

// The test applies the remaining migrations.
vi.setConfig({ testTimeout: TEST_DATABASE_SETUP_TIMEOUT_MS });

describe("migration 0105 on dashboard widgets", () => {
  it("keeps every widget and accepts rows widgets on a model or a table", async () => {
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
      const tableMeasure = {
        table: { ref: "00000000-0000-4000-8000-0000000000a1" },
        values: [{ op: "sum", fieldId: "amount" }],
        groupBy: [],
        exclusions: [],
      };
      await owner`
        insert into dashboard_widgets (slide_id, dashboard_id, workspace_id,
          type, x, y, w, h, model_id, model_binding)
        values (${slideId}, ${dashboardId}, ${workspaceId}, 'measure', 0, 0,
          3, 3, ${modelId}, ${owner.json(measure)}),
          (${slideId}, ${dashboardId}, ${workspaceId}, 'measure', 3, 0,
          3, 3, null, ${owner.json(tableMeasure)})`;
      await owner`
        insert into dashboard_widgets (slide_id, dashboard_id, workspace_id,
          type, x, y, w, h, text)
        values (${slideId}, ${dashboardId}, ${workspaceId}, 'text', 6, 0,
          3, 3, 'Hello')`;
      const widgets = () => owner`
        select * from dashboard_widgets order by x`;
      const before = await widgets();
      // Before the migration no widget is a rows widget.
      await expect(
        owner`insert into dashboard_widgets (slide_id, dashboard_id,
          workspace_id, type, x, y, w, h)
          values (${slideId}, ${dashboardId}, ${workspaceId}, 'rows', 9, 0,
          3, 3)`,
      ).rejects.toThrow(/dashboard_widgets_type_valid/);

      await testDb.migrate();

      expect(await widgets()).toEqual(before);
      const onModel = {
        source: { modelId },
        columns: [{ id: "country" }],
        sort: { columnId: "country", direction: "asc" },
        limit: 10,
        exclusions: [],
      };
      const onTable = {
        ...onModel,
        source: { table: { ref: "00000000-0000-4000-8000-0000000000a1" } },
      };
      // A rows widget reads a model…
      await owner`
        insert into dashboard_widgets (slide_id, dashboard_id, workspace_id,
          type, x, y, w, h, model_id, model_binding)
        values (${slideId}, ${dashboardId}, ${workspaceId}, 'rows', 9, 0,
          3, 3, ${modelId}, ${owner.json(onModel)})`;
      // …or a table, without a model.
      await owner`
        update dashboard_widgets
        set model_id = null, model_binding = ${owner.json(onTable)}
        where type = 'rows'`;
      // Never a table source with a model, a model source without one, or
      // no binding.
      await expect(
        owner`update dashboard_widgets set model_id = ${modelId}
          where type = 'rows'`,
      ).rejects.toThrow(/dashboard_widgets_model_valid/);
      await expect(
        owner`update dashboard_widgets set model_binding = ${owner.json(onModel)}
          where type = 'rows'`,
      ).rejects.toThrow(/dashboard_widgets_model_valid/);
      await expect(
        owner`update dashboard_widgets set model_binding = null
          where type = 'rows'`,
      ).rejects.toThrow(/dashboard_widgets_model_valid/);
      // Measure widgets keep their rules.
      await expect(
        owner`update dashboard_widgets set model_id = null
          where type = 'measure' and model_id is not null`,
      ).rejects.toThrow(/dashboard_widgets_model_valid/);
    } finally {
      await owner.end({ timeout: 5 });
    }
  });
});
