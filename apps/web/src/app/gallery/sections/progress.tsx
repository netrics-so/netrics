import { ProgressBar } from "@netrics/ui/components/progress-bar";

import { getT } from "@/lib/i18n/server";

import { GalleryGroup, GalleryNarrow, GallerySection } from "../section";
import { GoalsTable } from "./progress-examples";

/**
 * ProgressBar as Goals uses it: 0, 37, 100 and 140 %, below 0 and
 * unknown (each with its value text), small beside the default, in a table
 * cell (a column sized by its content), in a DataTable's default column
 * as Goals has it, and a long value text in a narrow box. Reached is `tone="ok"`.
 */
export async function ProgressSection() {
  const t = await getT("gallery.progress");
  const values: {
    caption: string;
    value: number | null;
    text: string | undefined;
    ok?: boolean;
  }[] = [
    { caption: t("zero"), value: 0, text: t("zeroText") },
    { caption: t("partial"), value: 0.37, text: t("partialText") },
    { caption: t("reached"), value: 1, text: t("reachedText"), ok: true },
    { caption: t("over"), value: 1.4, text: t("overText"), ok: true },
    { caption: t("below"), value: -0.2, text: t("belowText") },
    { caption: t("unknown"), value: null, text: t("unknownText") },
    { caption: t("noText"), value: 0.5, text: undefined },
  ];
  const rows: {
    goal: string;
    value: number | null;
    text: string | undefined;
    ok?: boolean;
  }[] = [
    { goal: t("subscribers"), value: 0.83, text: t("subscribersText") },
    { goal: t("revenue"), value: 1.12, text: t("revenueText"), ok: true },
    { goal: t("ratings"), value: null, text: t("ratingsText") },
    { goal: t("replies"), value: 0.5, text: undefined },
  ];
  return (
    <GallerySection name="progress" heading={t("heading")}>
      <GalleryGroup label={t("values")}>
        <dl
          data-testid="gallery-progress-values"
          className="m-0 grid min-w-0 gap-x-8 gap-y-4 compact:grid-cols-2"
        >
          {values.map((row) => (
            <div key={row.caption} className="flex min-w-0 flex-col gap-1.5">
              <dt className="text-xs text-ink-muted">{row.caption}</dt>
              <dd className="m-0 min-w-0">
                <ProgressBar
                  value={row.value}
                  label={`${t("goal")}: ${row.caption}`}
                  {...(row.text ? { valueText: row.text } : {})}
                  tone={row.ok ? "ok" : "default"}
                />
              </dd>
            </div>
          ))}
          <div className="flex min-w-0 flex-col gap-1.5">
            <dt className="text-xs text-ink-muted">{t("small")}</dt>
            <dd className="m-0 min-w-0">
              <ProgressBar
                value={0.37}
                label={`${t("goal")}: ${t("small")}`}
                valueText={t("partialText")}
                size="small"
              />
            </dd>
          </div>
        </dl>
      </GalleryGroup>
      <GalleryGroup label={t("table")}>
        <table
          data-testid="gallery-progress-table"
          className="w-full max-w-xl border-collapse text-sm"
        >
          <thead>
            <tr className="border-b border-line text-start text-xs text-ink-muted">
              <th scope="col" className="py-2 pe-4 text-start font-semibold">
                {t("tableGoal")}
              </th>
              <th scope="col" className="py-2 text-start font-semibold">
                {t("tableProgress")}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.goal} className="border-b border-line-soft">
                <td className="py-3 pe-4 align-middle break-words text-ink">
                  {row.goal}
                </td>
                <td className="py-3 align-middle">
                  <ProgressBar
                    value={row.value}
                    label={row.goal}
                    {...(row.text ? { valueText: row.text } : {})}
                    tone={row.ok ? "ok" : "default"}
                    size="small"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </GalleryGroup>
      <GalleryGroup label={t("dataTable")}>
        <GoalsTable />
      </GalleryGroup>
      <GalleryNarrow label={t("long")}>
        <div className="w-full">
          <ProgressBar
            value={0.83}
            label={t("goal")}
            valueText={t("longText")}
          />
        </div>
      </GalleryNarrow>
    </GallerySection>
  );
}
