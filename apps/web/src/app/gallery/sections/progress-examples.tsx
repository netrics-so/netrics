"use client";

import {
  DataTable,
  DataTableName,
  type DataTableColumn,
} from "@netrics/ui/components/data-table";
import { ProgressBar } from "@netrics/ui/components/progress-bar";
import { useMemo } from "react";

import { useT } from "@/lib/i18n/client";

type SampleGoal = {
  id: string;
  name: string;
  value: number | null;
  text: string | undefined;
  ok?: boolean;
};

/**
 * Goals' shape: a DataTable whose Progress column is a default ("content")
 * column of bars, sized by the bars' own width (12 rem), so the slot
 * layout holds from a tablet on; on a phone the table stacks its rows and
 * each bar takes the narrow layout.
 */
export function GoalsTable() {
  const t = useT("gallery.progress");
  const goals: SampleGoal[] = [
    {
      id: "subscribers",
      name: t("subscribers"),
      value: 0.83,
      text: t("subscribersText"),
    },
    {
      id: "revenue",
      name: t("revenue"),
      value: 1.12,
      text: t("revenueText"),
      ok: true,
    },
    { id: "ratings", name: t("ratings"), value: null, text: t("ratingsText") },
    { id: "replies", name: t("replies"), value: 0.5, text: undefined },
  ];
  const columns = useMemo<DataTableColumn<SampleGoal>[]>(
    () => [
      {
        id: "goal",
        label: t("tableGoal"),
        role: "primary",
        priority: "always",
        cell: (goal) => <DataTableName title={goal.name} />,
      },
      {
        id: "progress",
        label: t("tableProgress"),
        // Stays a column; where the rows stack, its label stands over the
        // bar (phoneLabel) instead of a "Progress:" line.
        priority: "always",
        phoneLabel: true,
        cell: (goal) => (
          <ProgressBar
            value={goal.value}
            label={goal.name}
            {...(goal.text ? { valueText: goal.text } : {})}
            tone={goal.ok ? "ok" : "default"}
            size="small"
          />
        ),
      },
    ],
    [t],
  );
  return (
    <DataTable<SampleGoal>
      label={t("dataTable")}
      data-testid="gallery-progress-data-table"
      columns={columns}
      rows={goals}
      rowKey={(goal) => goal.id}
      empty={null}
    />
  );
}
