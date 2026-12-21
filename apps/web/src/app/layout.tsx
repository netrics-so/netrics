import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import type { ReactNode } from "react";

import { DeployWatcher } from "@/components/deploy-watcher";
import { OutsideShellNotices } from "@/components/shell/outside-shell-notices";
import { SessionNotices } from "@/components/shell/session-notices";
import { fontVariables } from "@/fonts/fonts";
import { forcedTheme } from "@/lib/gallery-request";
import { WEB_CATALOGS } from "@/lib/i18n/catalogs";
import { I18nProvider } from "@/lib/i18n/client";
import { getLocale, getT } from "@/lib/i18n/server";
import { NotifyProvider } from "@/lib/notify/notify-provider";
import { parseTheme, THEME_COOKIE } from "@/lib/preferences";
import { RequestTimeProvider } from "@/lib/request-time";

import "./admin.css";
import "./globals.css";
import "./tv.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("appMeta");
  return { title: "netrics", description: t("description") };
}

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  const [locale, cookieStore, requestHeaders] = await Promise.all([
    getLocale(),
    cookies(),
    headers(),
  ]);
  // The theme is rendered on the server, so the first paint has it without
  // an inline script (ADR 0033 section 5); tokens.css reads the attribute.
  // The gallery's ?theme wins (lib/gallery-request, /gallery only).
  const theme =
    forcedTheme(requestHeaders) ??
    parseTheme(cookieStore.get(THEME_COOKIE)?.value);
  // Relative times say their words from this instant on the server and
  // through hydration (lib/request-time, #1140).
  const now = Date.now();
  return (
    <html lang={locale} className={fontVariables} data-theme={theme}>
      <body>
        <I18nProvider locale={locale} messages={WEB_CATALOGS[locale]}>
          <RequestTimeProvider now={now}>
            {/* The one notice provider: every route can say a result. It
                draws nothing; the shell's views or OutsideShellNotices do
                (lib/notify/notify-provider). */}
            <NotifyProvider>
              {children}
              <SessionNotices />
              <OutsideShellNotices />
              <DeployWatcher />
            </NotifyProvider>
          </RequestTimeProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
