import { Verbatim } from "@netrics/ui/components/verbatim";

import { getT } from "@/lib/i18n/server";

import { GalleryGroup, GallerySection, GalleryState } from "../section";
import {
  ActionInvites,
  ActionProjects,
  ChipNames,
  DescribedRuns,
  EmptyTable,
  ErrorRuns,
  LoadingTable,
  TimedRuns,
  PagedRuns,
  ScrollGrid,
  SourcesTable,
} from "./tables-examples";

/** Values read exactly, the same in both languages (data, not words). */
const VERBATIM_EMAIL = "dana-maria.mueller-schmidt@example-company.org";
const VERBATIM_URL =
  "https://status.example-company.org/api/v1/readings_by_region";

/**
 * DataTable with its Toolbar and Pagination: the table of every list
 * page (sources, custom APIs, sync runs), with a 200-character name and
 * long German in the rows, a paged list, a grid that scrolls in its box
 * (overflow="scroll", column descriptions), column widths with one
 * very long error beside short columns and two-word headers (#1109), a
 * time as the first column (sized to its values, the error taking the
 * room), a
 * failed run's whole error as a line under its row (rowDetail), names
 * beside long status chips (stacked on phones: the name wraps, the chip
 * wraps at a word, #1160), a row-action column alone (one disabled with
 * its reason) and beside a row menu at a phone's width (#1307), the
 * loading and empty states, and how a `Verbatim` value (an email
 * address, a URL) breaks inside a sentence in a narrow box: after `@`,
 * `.`, `/` or `_`, never after a `-`, never hyphenated (#1405).
 */
export async function TablesSection() {
  const t = await getT("gallery.tables");
  return (
    <GallerySection name="tables" heading={t("heading")}>
      <GalleryGroup label={t("list")}>
        <SourcesTable />
      </GalleryGroup>
      <GalleryGroup label={t("paged")}>
        <PagedRuns />
      </GalleryGroup>
      <GalleryGroup label={t("widths")}>
        <ErrorRuns />
      </GalleryGroup>
      <GalleryGroup label={t("timed")}>
        <TimedRuns />
      </GalleryGroup>
      <GalleryGroup label={t("described")}>
        <DescribedRuns />
      </GalleryGroup>
      <GalleryGroup label={t("chips")}>
        <ChipNames />
      </GalleryGroup>
      <GalleryGroup label={t("actionGroup")}>
        <ActionInvites />
      </GalleryGroup>
      <GalleryGroup label={t("actionPhoneGroup")}>
        <ActionProjects />
      </GalleryGroup>
      <GalleryGroup label={t("grid")}>
        <ScrollGrid />
      </GalleryGroup>
      <GalleryGroup label={t("states")}>
        <div className="grid min-w-0 gap-4 narrow:grid-cols-2 narrow:items-start">
          <LoadingTable />
          <EmptyTable />
        </div>
      </GalleryGroup>
      <GalleryGroup label={t("verbatim")}>
        <div className="flex flex-wrap items-start gap-x-10 gap-y-6">
          <GalleryState caption={t("verbatimEmailCaption")}>
            <p className="m-0 w-56 max-w-full rounded-control border border-dashed border-line-strong p-2 text-sm leading-5 hyphens-auto text-ink">
              {t.rich("verbatimEmail", {
                value: <Verbatim key="value">{VERBATIM_EMAIL}</Verbatim>,
              })}
            </p>
          </GalleryState>
          <GalleryState caption={t("verbatimUrlCaption")}>
            <p className="m-0 w-56 max-w-full rounded-control border border-dashed border-line-strong p-2 text-sm leading-5 hyphens-auto text-ink">
              {t.rich("verbatimUrl", {
                value: <Verbatim key="value">{VERBATIM_URL}</Verbatim>,
              })}
            </p>
          </GalleryState>
        </div>
      </GalleryGroup>
    </GallerySection>
  );
}
