import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs";

describe("Tabs", () => {
  it("renders a tab list with the default tab selected and its panel", () => {
    const html = renderToStaticMarkup(
      <Tabs defaultValue="overview">
        <TabsList aria-label="Source">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="history">Sync history</TabsTrigger>
        </TabsList>
        <TabsContent value="overview">Overview panel</TabsContent>
        <TabsContent value="history">History panel</TabsContent>
      </Tabs>,
    );
    expect(html).toContain('role="tablist"');
    expect(html).toMatch(
      /<button[^>]*role="tab"[^>]*aria-selected="true"[^>]*>Overview</,
    );
    expect(html).toMatch(
      /<button[^>]*aria-selected="false"[^>]*>Sync history</,
    );
    expect(html).toContain('role="tabpanel"');
    expect(html).toContain("Overview panel");
    expect(html).not.toContain("History panel");
  });
});
