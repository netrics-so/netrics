import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { LOCALE_NAMES, can } from "@netrics/domain";
import { Page } from "@netrics/ui/components/page";

import { HashFocus } from "@/components/page/hash-focus";
import { HashRedirect } from "@/components/page/hash-redirect";
import { projectsHref, teamHref } from "@/lib/admin-links";
import { getCurrencyConversion, getWorkspace } from "@/lib/api";
import { instanceDefaultLocale } from "@/lib/i18n/locale";
import { getT } from "@/lib/i18n/server";
import { requireMembership } from "@/lib/membership";

import { DELETE_CARD_ID } from "./settings-draft";
import { SettingsForm } from "./settings-form";
import { SettingsView } from "./settings-view";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("workspaceSettings");
  return { title: t("metaTitle") };
}

interface SettingsPageProps {
  params: Promise<{ workspaceId: string }>;
}

/**
 * The workspace's Settings (spec "Settings"): owners and admins
 * (`workspace:rename`) edit the four settings in one form with one Save
 * (SettingsForm); every other member sees them as values with the line
 * that says who changes them (SettingsView), and nothing to send. Owners
 * (`workspace:delete`) also get the danger zone. The server decides again
 * on every request.
 *
 * The old link cards to Projects, Themes and Team are gone (the menu has
 * all three); their anchors still lead there (`#projects`, `#members`:
 * HashRedirect), and `#delete-workspace` puts the focus on the danger
 * card's heading (HashFocus).
 */
export default async function SettingsPage({ params }: SettingsPageProps) {
  const { workspaceId } = await params;
  const { forwarded, user, workspaces, membership } =
    await requireMembership(workspaceId);
  const role = membership.role;
  const canEdit = can(role, "workspace:rename");
  const conversionRead = getCurrencyConversion(forwarded, workspaceId);
  const [found, conversion, roles] = await Promise.all([
    getWorkspace(forwarded, workspaceId),
    // Every role: the read-only view says what dashboards do with amounts.
    // The form needs it to offer the currencies; the view, which only
    // reads, does without it (null) when it cannot be read.
    canEdit ? conversionRead : conversionRead.catch(() => null),
    // A role as a name of its own, as in Team's header line.
    getT("workspace.team.roleNames"),
  ]);
  if (!found) notFound();
  const { workspace } = found;
  const automaticLanguage = LOCALE_NAMES[instanceDefaultLocale() ?? "en"];

  return (
    <Page>
      <HashRedirect
        map={{
          "#projects": projectsHref(workspaceId),
          "#members": teamHref(workspaceId),
        }}
      />
      <HashFocus ids={[DELETE_CARD_ID]} />
      {canEdit && conversion ? (
        <SettingsForm
          workspace={workspace}
          roleName={roles(role)}
          automaticLanguage={automaticLanguage}
          conversion={conversion}
          deletion={
            can(role, "workspace:delete")
              ? { onlyWorkspace: workspaces.length < 2, userId: user.id }
              : null
          }
        />
      ) : (
        <SettingsView
          workspace={workspace}
          roleName={roles(role)}
          automaticLanguage={automaticLanguage}
          ratesEnabled={conversion?.enabled ?? null}
        />
      )}
    </Page>
  );
}
