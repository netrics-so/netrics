import {
  LinkTab,
  LinkTabs,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@netrics/ui/components/tabs";
import { Button } from "@netrics/ui/components/button";
import { ScrollRow } from "@netrics/ui/components/scroll-row";
import { Toolbar } from "@netrics/ui/components/toolbar";
import Link from "next/link";

import { tabFromParam } from "@/components/page/tab-param";
import { getT } from "@/lib/i18n/server";

import { GalleryGroup, GallerySection } from "../section";
import type { GalleryQuery } from "./wizard";

const TABS = ["overview", "history", "settings", "advanced"] as const;

/** The link tabs' tabs; the first is the default (no parameter). */
const LINK_TABS = ["overview", "history", "settings"] as const;

/** The link tabs' tab in the URL: ?galleryTab=, overview without one. */
function galleryTab(query: GalleryQuery) {
  return tabFromParam(query.galleryTab, LINK_TABS, "overview");
}

/**
 * The gallery's URL with the link tabs on `tab`: every other parameter
 * kept (?theme, ?locale, ?wizardStep), none for the default tab, as
 * tabHref does for `?tab=` on a detail page.
 */
function galleryTabHref(query: GalleryQuery, tab: string): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (key === "galleryTab" || value === undefined) continue;
    for (const one of Array.isArray(value) ? value : [value])
      params.append(key, one);
  }
  if (tab !== LINK_TABS[0]) params.set("galleryTab", tab);
  const search = params.toString();
  return search ? `/gallery?${search}` : "/gallery";
}

/**
 * Tabs in the page: the first selected, the second drawn focused (it
 * stays in view on a phone) with a count, the third with an error mark
 * and the last disabled. On a phone the list
 * scrolls, with a fade on the side that has more tabs.
 *
 * Tabs that are links, as a detail page uses them (`?tab=`): here the
 * tab lives in `?galleryTab=` (overview without one; an unknown value
 * shows overview too), so a tab link, reload and Back behave as in the
 * app. The history tab carries a count. Journeys:
 * e2e/shell-link-tabs.spec.ts.
 *
 * A row that scrolls (ScrollRow, stage 5, Task 18): a Toolbar's filter
 * buttons kept on one line in a narrow box, so more than fit scroll
 * sideways with the same edge fade as the tabs.
 */
export async function TabsSection({ query }: { query: GalleryQuery }) {
  const t = await getT("gallery.tabs");
  const current = galleryTab(query);
  return (
    <GallerySection name="tabs" heading={t("heading")}>
      <GalleryGroup label={t("inPage")}>
        <Tabs defaultValue="overview">
          <TabsList aria-label={t("label")} data-testid="gallery-tabs-in-page">
            {TABS.map((tab) => (
              <TabsTrigger
                key={tab}
                value={tab}
                data-force-focus={tab === "history" || undefined}
                disabled={tab === "advanced"}
                // A count on one tab, an error mark on another.
                count={tab === "history" ? t("historyCount") : undefined}
                problem={tab === "settings" ? t("settingsProblem") : undefined}
              >
                {t(tab)}
              </TabsTrigger>
            ))}
          </TabsList>
          {TABS.map((tab) => (
            <TabsContent key={tab} value={tab} className="text-ink-muted">
              {t(`${tab}Text`)}
            </TabsContent>
          ))}
        </Tabs>
      </GalleryGroup>
      <GalleryGroup label={t("links")}>
        <div className="flex min-w-0 flex-col gap-4">
          <LinkTabs label={t("label")} data-testid="gallery-link-tabs">
            {LINK_TABS.map((tab) => (
              <LinkTab
                key={tab}
                render={
                  <Link href={galleryTabHref(query, tab)} scroll={false} />
                }
                current={tab === current}
                count={tab === "history" ? t("historyCount") : undefined}
              >
                {t(tab)}
              </LinkTab>
            ))}
          </LinkTabs>
          <p
            data-testid="gallery-link-tabs-page"
            className="m-0 text-sm text-ink-muted"
          >
            {t(`${current}Text`)}
          </p>
        </div>
      </GalleryGroup>
      <GalleryGroup label={t("scrollRow")}>
        <div className="max-w-sm min-w-0">
          <Toolbar
            label={t("scrollRowLabel")}
            filters={
              <ScrollRow>
                {(["region", "store", "channel", "plan"] as const).map(
                  (filter) => (
                    <Button
                      key={filter}
                      variant="secondary"
                      size="small"
                      className="shrink-0"
                    >
                      {t(`filter.${filter}`)}
                    </Button>
                  ),
                )}
              </ScrollRow>
            }
          />
        </div>
      </GalleryGroup>
    </GallerySection>
  );
}
