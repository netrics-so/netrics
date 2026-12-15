import { Button } from "@netrics/ui/components/button";
import { CardGrid } from "@netrics/ui/components/card-grid";
import { Page } from "@netrics/ui/components/page";
import { PageHeader } from "@netrics/ui/components/page-header";
import { Section } from "@netrics/ui/components/section";

import { getT } from "@/lib/i18n/server";

/**
 * The Themes page while it loads: its header, New theme in its place (so
 * nothing moves when the page arrives), and both sections as skeleton
 * cards in the same grids (spec "Whole-page states").
 */
export default async function ThemesLoading() {
  const [t, list] = await Promise.all([getT("themes"), getT("themes.list")]);
  return (
    <Page width="full">
      <PageHeader
        title={t("title")}
        description={list("description")}
        primaryAction={
          <Button icon="plus" disabled>
            {list("newTheme")}
          </Button>
        }
      />
      <Section title={list("custom")}>
        <CardGrid
          label={list("custom")}
          minColumnWidth="small"
          loading
          loadingCards={2}
        >
          {[]}
        </CardGrid>
      </Section>
      <Section title={list("builtin")}>
        <CardGrid
          label={list("builtin")}
          minColumnWidth="small"
          loading
          loadingCards={5}
        >
          {[]}
        </CardGrid>
      </Section>
    </Page>
  );
}
