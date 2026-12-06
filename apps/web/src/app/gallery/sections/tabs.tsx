import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@netrics/ui/components/tabs";

import { getT } from "@/lib/i18n/server";

import { GallerySection } from "../section";

const TABS = ["overview", "history", "settings"] as const;

/** Tabs with the first selected and the second drawn focused (it stays in view on a phone). */
export async function TabsSection() {
  const t = await getT("gallery.tabs");
  return (
    <GallerySection name="tabs" heading={t("heading")}>
      <Tabs defaultValue="overview">
        <TabsList aria-label={t("label")}>
          {TABS.map((tab) => (
            <TabsTrigger
              key={tab}
              value={tab}
              data-force-focus={tab === "history" || undefined}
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
    </GallerySection>
  );
}
