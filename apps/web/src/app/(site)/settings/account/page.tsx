import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";

import { Card } from "@netrics/ui/components/card";
import { KeyValueList } from "@netrics/ui/components/key-value-list";
import { Page } from "@netrics/ui/components/page";
import { PageHeader } from "@netrics/ui/components/page-header";
import { PageState } from "@netrics/ui/components/page-state";
import { StatusChip } from "@netrics/ui/components/status-chip";
import { TextLink } from "@netrics/ui/components/text-link";
import { Verbatim } from "@netrics/ui/components/verbatim";

import { getSetupStatus } from "@/lib/api";
import { getCurrentSession } from "@/lib/current-user";
import { homeHref } from "@/lib/entry-links";
import { instanceDefaultLocale, requestLocale } from "@/lib/i18n/locale";
import { getT } from "@/lib/i18n/server";
import { redirectToSignIn } from "@/lib/session";

import { CardBannerScope } from "./card-banner";
import { LanguageCard } from "./language-card";
import { PasswordCard } from "./password-card";
import { SessionCard } from "./session-card";
import { WorkspacesCard } from "./workspaces-card";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("account");
  return { title: t("pageTitle") };
}

/**
 * Whether this installation asks for a confirmed address (the setup
 * status). Read only for an unconfirmed account; a status that cannot be
 * read shows no chip rather than failing the page.
 */
async function confirmationRequired(): Promise<boolean> {
  try {
    return (await getSetupStatus()).emailConfirmation === "required";
  } catch {
    return false;
  }
}

/**
 * The Account page (spec "Account"), in the site frame ((site)/layout.tsx):
 * the person's own things, whatever workspace they are in. A `Page` of
 * default width with the cards in a column of at most 720 px: Profile
 * (read-only; an unconfirmed address on an installation that asks for
 * confirmation carries "Not confirmed" and "Confirm", which leads to the
 * confirm step on `/`), Language (saves on change), Password (its own
 * button), Workspaces, Session. Nothing on the page offers to change the
 * name or the address: the address can change only before it is
 * confirmed, on the confirm step.
 *
 * Signed out: sign-in, and back here afterwards (`next`, #1500). The API
 * not reachable: the error state.
 */
export default async function AccountPage() {
  const session = await getCurrentSession();
  if (session.state === "signed-out") return redirectToSignIn();
  const t = await getT("account");
  if (session.state === "unknown")
    return (
      <Page>
        <PageState
          kind="error"
          title={t("loadFailedTitle")}
          description={t("loadFailedText")}
        />
      </Page>
    );

  const { user, memberships } = session.me;
  const [requestHeaders, unconfirmed] = await Promise.all([
    headers(),
    user.emailConfirmed ? false : confirmationRequired(),
  ]);
  // What "Automatic" means here: the instance default, else the browser.
  const automatic = requestLocale({
    userLocale: null,
    instanceDefault: instanceDefaultLocale(),
    acceptLanguage: requestHeaders.get("accept-language"),
  });

  return (
    <Page>
      <PageHeader
        title={t("title")}
        description={<Verbatim>{user.email}</Verbatim>}
      />
      <CardBannerScope>
        {/* Page sizes its children; the 720 px column is the one inside. */}
        <div>
          <div className="flex min-w-0 max-w-180 flex-col gap-6">
            <Card title={t("profile")}>
              <KeyValueList
                items={[
                  { id: "name", term: t("name"), value: user.displayName },
                  {
                    id: "email",
                    term: t("email"),
                    value: unconfirmed ? (
                      <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                        <Verbatim>{user.email}</Verbatim>
                        <StatusChip tone="neutral">
                          {t("notConfirmed")}
                        </StatusChip>
                        <TextLink size="small" asChild>
                          <Link href={homeHref()}>{t("confirm")}</Link>
                        </TextLink>
                      </span>
                    ) : (
                      <Verbatim>{user.email}</Verbatim>
                    ),
                  },
                ]}
              />
            </Card>
            <LanguageCard current={user.locale} automatic={automatic} />
            <PasswordCard />
            <WorkspacesCard memberships={memberships} />
            <SessionCard />
          </div>
        </div>
      </CardBannerScope>
    </Page>
  );
}
