import type { DashboardDataFilter, RowsWidgetBinding } from "@netrics/domain";

import { previewDashboardMeasures } from "./dashboard-data-api";
import type { RowsServerNamed } from "./studio-rows";
import { randomUuid } from "./uuid";

/**
 * What the server says a rows binding shows that is personal (#948
 * review): a read of it without any confirmation, whose refusal names the
 * columns and fields (`personalColumns`, `personalFieldIds`). Empty when it
 * shows nothing personal, or when the read fails for another reason: the
 * save is checked again, and the editor offers the confirmation for a
 * refusal there.
 */
export async function probeRowsPersonal(
  workspaceId: string,
  filters: readonly DashboardDataFilter[],
  binding: RowsWidgetBinding,
  widgetId: string = randomUuid(),
): Promise<RowsServerNamed> {
  const { personalFields: _confirmed, fieldTypes: _types, ...rest } = binding;
  const ids = rest.columns.map((column) => column.id);
  const checked = {
    ...rest,
    sort: ids.includes(rest.sort.columnId)
      ? rest.sort
      : { columnId: ids[0] ?? "", direction: "asc" as const },
  };
  try {
    const response = await previewDashboardMeasures(
      workspaceId,
      [...filters],
      {},
      [],
      [],
      [],
      [{ id: widgetId, binding: checked, options: {} }],
    );
    const read = response.rows[0];
    if (read?.error === "rows_personal_field_unconfirmed")
      return {
        checked: true,
        columns: read.personalColumns ?? ids,
        fields: read.personalFieldIds ?? [],
        ...(read.personalColumnFields
          ? { byColumn: read.personalColumnFields }
          : {}),
      };
    // Read: nothing personal. Refused otherwise: no answer.
    return read && !read.error ? { checked: true } : {};
  } catch {
    return {};
  }
}
