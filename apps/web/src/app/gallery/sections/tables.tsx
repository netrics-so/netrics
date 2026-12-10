import { getT } from "@/lib/i18n/server";

import { GalleryGroup, GallerySection } from "../section";
import {
  EmptyTable,
  LoadingTable,
  PagedRuns,
  ScrollGrid,
  SourcesTable,
} from "./tables-examples";

/**
 * DataTable with its Toolbar and Pagination: the table of every list
 * page (sources, custom APIs, sync runs), with a 200-character name and
 * long German in the rows, a paged list, a grid that scrolls in its box
 * (overflow="scroll", column descriptions), and the loading and empty
 * states.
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
