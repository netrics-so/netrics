import { getT } from "@/lib/i18n/server";

import { GalleryGroup, GallerySection } from "../section";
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
 * its reason) and beside a row menu at a phone's width (#1307), and the
 * loading and empty states.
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
    </GallerySection>
  );
}
