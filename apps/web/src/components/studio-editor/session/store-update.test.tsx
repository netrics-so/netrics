import { describe, expect, it } from "vitest";
import { renderI18n } from "@/lib/i18n/test-render";
import { studioUpdateNote, studioViewOnlyPath } from "@/lib/store-updates";
import { StoreUpdateNote } from "../studio-status";

// Store-template updates in the Studio (11E; web UI redesign, stage 5,
// Task 3: from studio-status.test.tsx, unchanged). Rewritten with the
// session (Task 8).

describe("store-template updates in the Studio (11E)", () => {
  const REQUEST = "00000000-0000-4000-8000-0000000000f1";
  const href = `/workspaces/w/dashboards/stores/updates/${REQUEST}`;
  it.each([
    [
      "en",
      "The template has an update for this dashboard.",
      "Review the update",
    ],
    ["de", "Die Vorlage hat ein Update für dieses Dashboard.", "Update prüfen"],
  ] as const)(
    "says an update is available and links to it (%s)",
    (locale, text, link) => {
      const html = renderI18n(
        <StoreUpdateNote kind="available" href={href} />,
        locale,
      );
      expect(html).toContain(text);
      expect(html).toContain(`href="${href}">${link}</a>`);
    },
  );

  it("tells an archived copy from an archived original", () => {
    const install = {
      requestId: REQUEST,
      name: "App portfolio",
      templateVersion: 2,
      latestVersion: 2,
      newerVersion: true,
      updateAvailable: true,
      summary: null,
      error: null,
      dashboardIds: ["original"],
      modelIds: [],
      preparationIds: [],
      openUpdate: null,
      lastUpdate: {
        id: "00000000-0000-4000-8000-0000000000e1",
        requestId: REQUEST,
        fromVersion: 1,
        toVersion: 2,
        createdAt: "2026-11-14T10:00:00.000Z",
        drafts: [],
        dashboards: [
          {
            key: "dashboard:portfolio",
            originalId: "original",
            copyId: "copy",
            swappedAt: "2026-11-14T11:00:00.000Z",
            swappedBackAt: "2026-11-14T12:00:00.000Z",
            ready: false,
          },
        ],
      },
    };
    const archivedAt = "2026-11-14T12:00:00.000Z";
    expect(studioUpdateNote([install], { id: "copy", archivedAt })).toEqual({
      kind: "archivedCopy",
      requestId: REQUEST,
    });
    expect(studioUpdateNote([install], { id: "original", archivedAt })).toEqual(
      { kind: "archived", requestId: REQUEST },
    );
    const copy = renderI18n(
      <StoreUpdateNote kind="archivedCopy" href={href} />,
    );
    expect(copy).toContain(
      "This updated copy is archived because you switched back. Swap it in again from the update page.",
    );
    expect(
      renderI18n(<StoreUpdateNote kind="archivedCopy" href={href} />, "de"),
    ).toContain("Diese aktualisierte Kopie ist archiviert");
  });

  it("keeps an archived original out of the Studio: it opens read-only", () => {
    const dashboard = { id: "d1", archivedAt: null };
    expect(studioViewOnlyPath("w", dashboard)).toBeNull();
    expect(
      studioViewOnlyPath("w", {
        ...dashboard,
        archivedAt: "2026-11-14T10:00:00.000Z",
      }),
    ).toBe("/workspaces/w/dashboards/d1");
  });

  it("marks the updated copy and an archived original", () => {
    expect(renderI18n(<StoreUpdateNote kind="copy" href={href} />)).toContain(
      "This is the updated copy.",
    );
    const archived = renderI18n(
      <StoreUpdateNote kind="archived" href={href} />,
    );
    expect(archived).toContain("Archived while its updated copy");
    expect(archived).toContain(">Open the update</a>");
  });
});
