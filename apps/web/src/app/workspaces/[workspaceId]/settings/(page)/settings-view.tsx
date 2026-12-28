"use client";

import type { Workspace } from "@netrics/contracts";
import { LOCALE_NAMES, type WorkspaceRole } from "@netrics/domain";
import { Card } from "@netrics/ui/components/card";
import { KeyValueList } from "@netrics/ui/components/key-value-list";
import { PageHeader } from "@netrics/ui/components/page-header";

import { useHeaderLine } from "@/components/page/header-line";
import { useT } from "@/lib/i18n/client";

/*
 * Settings for a role that may not change them (editors and viewers,
 * spec "Settings"): the same two cards as values, and the line that says
 * who changes them. No control, no Save, nothing that sends: the page
 * only reads.
 */
export function SettingsView({
  workspace,
  role,
  automaticLanguage,
  ratesEnabled,
}: {
  workspace: Workspace;
  /** The reader's role (the header line names it). */
  role: WorkspaceRole;
  /** The installation's default language's name: what "Automatic" means. */
  automaticLanguage: string;
  /**
   * Whether the installation fetches exchange rates: without them the
   * stored currency is not used, and amounts show per currency. Null when
   * that could not be read: the stored choice, without the "off" line.
   */
  ratesEnabled: boolean | null;
}) {
  const t = useT("workspaceSettings");
  const headerLine = useHeaderLine(workspace.name, role);
  return (
    <>
      <PageHeader title={t("title")} description={headerLine} />
      {/* Page caps its children at its own width; the column is narrower. */}
      <div className="min-w-0">
        <div className="flex max-w-180 min-w-0 flex-col gap-6">
          <p className="m-0 text-sm leading-5 text-ink-muted">
            {t("readOnly")}
          </p>
          <Card title={t("general.title")} headingLevel={2}>
            <KeyValueList
              items={[
                { id: "name", term: t("general.name"), value: workspace.name },
                {
                  id: "time-zone",
                  term: t("general.timeZone"),
                  value: workspace.timeZone,
                  description: t("general.timeZoneDescription"),
                },
                {
                  id: "screen-language",
                  term: t("general.screenLanguage"),
                  value: workspace.screenLocale
                    ? LOCALE_NAMES[workspace.screenLocale]
                    : t("general.automatic", { language: automaticLanguage }),
                },
              ]}
            />
          </Card>
          <Card title={t("currency.title")} headingLevel={2}>
            <KeyValueList
              items={[
                {
                  id: "currency",
                  term: t("currency.label"),
                  ...(ratesEnabled !== false
                    ? {
                        value: workspace.displayCurrency
                          ? t("currency.convertedTo", {
                              currency: workspace.displayCurrency,
                            })
                          : t("currency.perCurrency"),
                      }
                    : {
                        // What dashboards do, in the form's words.
                        value: t("currency.perCurrency"),
                        description: t("currency.off"),
                      }),
                },
              ]}
            />
          </Card>
        </div>
      </div>
    </>
  );
}
